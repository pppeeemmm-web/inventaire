'use server'

// People: spheres, links between people (People.md §1, §4b, §4c). Reads and the two doors
// (`set_contact_spheres`, `save_person_link`). The SQL lives in supabase/sql/people_spheres_dates_links.sql.
// Team only; RLS stays the backstop. The new functions / tables are not in the generated types yet: loose casts.

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { contactPersonProseName } from '@/lib/contacts/contact-display'

export type Sphere = { key: string; fr: string; en: string }
export type SpheresResult = { ok: true; all: Sphere[]; mine: string[] } | { error: string }
export type SaveResult =
  | { ok: true; spheres?: string[] }
  | { unchanged: true; spheres?: string[] }
  | { refused: string; detail?: string }
export type PersonLinkKind = 'introduced' | 'spouse' | 'works_at' | 'advises' | 'works_with' | 'interested_in'
export type PersonLink = {
  kind: PersonLinkKind
  outgoing: boolean
  otherContactId: number | null
  otherName: string | null
  workId: number | null
  workTitle: string | null
  workImage: string | null
  sourceKind: string | null
  sourceRef: string | null
  createdAt: string
}
export type LinkInput = {
  op: 'add' | 'remove'
  from: number
  kind: PersonLinkKind
  toContact?: number | null
  toWork?: number | null
  sourceKind?: string | null
  sourceRef?: string | null
}

type Loose = {
  rpc: (fn: string, args: unknown) => Promise<{ data: unknown; error: { message: string } | null }>
  from: (table: string) => {
    select: (cols: string, opts?: { count?: 'exact'; head?: boolean }) => LooseQuery
  }
}
type LooseQuery = PromiseLike<{ data: unknown; error: { message: string } | null; count?: number | null }> & {
  eq: (col: string, v: unknown) => LooseQuery
  in: (col: string, v: unknown[]) => LooseQuery
  order: (col: string, o?: { ascending: boolean }) => LooseQuery
  or: (filter: string, opts?: { referencedTable?: string }) => LooseQuery
}

async function teamClient() {
  const supabase = await createClient()
  const { data: isTeam } = await supabase.rpc('is_team')
  return isTeam ? supabase : null
}

// Team check + admin flag (once per call). RLS lets the team read private cards; the app hides them from non-admins.
async function teamCtx() {
  const supabase = await createClient()
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return null
  const { data: isAdmin } = await supabase.rpc('is_admin')
  return { supabase, isAdmin: isAdmin === true }
}

const NOT_PRIVATE = 'is_private.is.null,is_private.eq.false'

async function isPrivateCard(db: Loose, contactId: number): Promise<{ priv: boolean; error?: string }> {
  const { data, error } = await db.from('Contact').select('is_private').eq('ContactID', contactId)
  if (error) return { priv: false, error: error.message }
  return { priv: ((data ?? []) as { is_private: boolean | null }[])[0]?.is_private === true }
}

function loose(s: unknown): Loose {
  return s as Loose
}

function validId(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n > 0
}

function mapSave(data: unknown): SaveResult {
  const d = (data ?? {}) as { ok?: boolean; unchanged?: boolean; refused?: string; detail?: string; spheres?: string[] }
  if (d.refused) return { refused: d.refused, ...(d.detail ? { detail: d.detail } : {}) }
  if (d.ok) return d.spheres ? { ok: true, spheres: d.spheres } : { ok: true }
  if (d.unchanged) return d.spheres ? { unchanged: true, spheres: d.spheres } : { unchanged: true }
  return { refused: 'error', detail: 'unexpected answer' }
}

export async function readContactSpheres(contactId: number): Promise<SpheresResult> {
  if (!validId(contactId)) return { error: 'not_found' }
  const ctx = await teamCtx()
  if (!ctx) return { error: 'auth' }
  const db = loose(ctx.supabase)
  if (!ctx.isAdmin) {
    const p = await isPrivateCard(db, contactId)
    if (p.error) return { error: p.error }
    if (p.priv) return { error: 'not_found' }
  }
  const [all, tags] = await Promise.all([
    db.from('contact_sphere').select('id, key, label_fr, label_en, position').order('position', { ascending: true }),
    db.from('contact_tag').select('sphere_id').eq('contact_id', contactId),
  ])
  if (all.error) return { error: all.error.message }
  if (tags.error) return { error: tags.error.message }
  const spheres = (all.data ?? []) as { id: number; key: string; label_fr: string; label_en: string }[]
  const mineIds = new Set(((tags.data ?? []) as { sphere_id: number }[]).map((t) => t.sphere_id))
  return {
    ok: true,
    all: spheres.map((s) => ({ key: s.key, fr: s.label_fr, en: s.label_en })),
    mine: spheres.filter((s) => mineIds.has(s.id)).map((s) => s.key),
  }
}

export async function setContactSpheres(contactId: number, keys: string[]): Promise<SaveResult> {
  if (!validId(contactId) || !Array.isArray(keys) || keys.some((k) => typeof k !== 'string')) {
    return { refused: 'bad_field' }
  }
  const supabase = await teamClient()
  if (!supabase) return { refused: 'forbidden' }
  const { data, error } = await loose(supabase).rpc('set_contact_spheres', { p_contact: contactId, p_keys: keys })
  if (error) return { refused: 'error', detail: error.message }
  return mapSave(data)
}

export async function archiveContact(
  contactId: number,
  archive: boolean,
): Promise<{ ok: true; archived: boolean } | { unchanged: true } | { refused: string; detail?: string }> {
  if (!validId(contactId) || typeof archive !== 'boolean') return { refused: 'bad_field' }
  const supabase = await teamClient()
  if (!supabase) return { refused: 'forbidden' }
  const { data, error } = await loose(supabase).rpc('archive_contact', { p_contact: contactId, p_archive: archive })
  if (error) return { refused: 'error', detail: error.message }
  const d = (data ?? {}) as { ok?: boolean; archived?: boolean; unchanged?: boolean; refused?: string; detail?: string }
  if (d.refused) return { refused: d.refused, ...(d.detail ? { detail: d.detail } : {}) }
  if (d.ok) return { ok: true, archived: d.archived === true }
  if (d.unchanged) return { unchanged: true }
  return { refused: 'error', detail: 'unexpected answer' }
}

export async function readPersonLinks(contactId: number): Promise<{ ok: true; items: PersonLink[] } | { error: string }> {
  if (!validId(contactId)) return { error: 'not_found' }
  const ctx = await teamCtx()
  if (!ctx) return { error: 'auth' }
  const { supabase, isAdmin } = ctx
  if (!isAdmin) {
    const p = await isPrivateCard(loose(supabase), contactId)
    if (p.error) return { error: p.error }
    if (p.priv) return { error: 'not_found' }
  }
  const { data, error } = await loose(supabase).rpc('person_links', { p_contact: contactId })
  if (error) return { error: error.message }
  const rows = (data ?? []) as {
    kind: PersonLinkKind
    outgoing: boolean
    other_contact_id: number | null
    other_work_id: number | null
    source_kind: string | null
    source_ref: string | null
    created_at: string
  }[]
  const contactIds = [...new Set(rows.map((r) => r.other_contact_id).filter((n): n is number => n != null))]
  const workIds = [...new Set(rows.map((r) => r.other_work_id).filter((n): n is number => n != null))]

  const names = new Map<number, string | null>()
  if (contactIds.length) {
    const { data: cs, error: ce } = await supabase
      .from('Contact')
      .select('ContactID, Nom, "Prénom", NomInstitution, is_private')
      .in('ContactID', contactIds)
    if (ce) return { error: ce.message }
    for (const c of cs ?? []) {
      if (!isAdmin && (c as { is_private?: boolean | null }).is_private === true) continue // private card: same as invisible
      const person = contactPersonProseName(c)
      names.set(c.ContactID, person || c.NomInstitution || null)
    }
  }
  const works = new Map<number, { title: string | null; image: string | null }>()
  if (workIds.length) {
    const { data: ws, error: we } = await supabase
      .from('Oeuvres')
      .select('OeuvreID, Titre, txtImageNameLink')
      .in('OeuvreID', workIds)
    if (we) return { error: we.message }
    for (const w of ws ?? []) works.set(w.OeuvreID, { title: w.Titre, image: w.txtImageNameLink })
  }

  const items: PersonLink[] = []
  for (const r of rows) {
    if (r.other_contact_id != null && !names.has(r.other_contact_id)) continue // card not visible to the caller
    const work = r.other_work_id != null ? works.get(r.other_work_id) : undefined
    items.push({
      kind: r.kind,
      outgoing: r.outgoing,
      otherContactId: r.other_contact_id,
      otherName: r.other_contact_id != null ? (names.get(r.other_contact_id) ?? null) : null,
      workId: r.other_work_id,
      workTitle: work?.title ?? null,
      workImage: work?.image ?? null,
      sourceKind: r.source_kind,
      sourceRef: r.source_ref,
      createdAt: r.created_at,
    })
  }
  return { ok: true, items }
}

export async function savePersonLink(input: LinkInput): Promise<SaveResult> {
  if (!input || !validId(input.from) || (input.op !== 'add' && input.op !== 'remove')) {
    return { refused: 'bad_field' }
  }
  if (input.toContact != null && !validId(input.toContact)) return { refused: 'bad_field', detail: 'to_contact' }
  if (input.toWork != null && !validId(input.toWork)) return { refused: 'bad_field', detail: 'to_work' }
  const supabase = await teamClient()
  if (!supabase) return { refused: 'forbidden' }
  const { data, error } = await loose(supabase).rpc('save_person_link', {
    p: {
      op: input.op,
      from: input.from,
      kind: input.kind,
      to_contact: input.toContact ?? null,
      to_work: input.toWork ?? null,
      source_kind: input.sourceKind ?? null,
      source_ref: input.sourceRef ?? null,
    },
  })
  if (error) return { refused: 'error', detail: error.message }
  return mapSave(data)
}

export async function readSpheres(): Promise<{ ok: true; all: Sphere[] } | { error: string }> {
  const supabase = await teamClient()
  if (!supabase) return { error: 'auth' }
  const { data, error } = await loose(supabase)
    .from('contact_sphere')
    .select('key, label_fr, label_en')
    .order('position', { ascending: true })
  if (error) return { error: error.message }
  const rows = (data ?? []) as { key: string; label_fr: string; label_en: string }[]
  return { ok: true, all: rows.map((s) => ({ key: s.key, fr: s.label_fr, en: s.label_en })) }
}

export async function readSphereCounts(): Promise<{ ok: true; counts: Record<string, number> } | { error: string }> {
  const ctx = await teamCtx()
  if (!ctx) return { error: 'auth' }
  const db = loose(ctx.supabase)
  const { data, error } = await db.from('contact_sphere').select('id, key')
  if (error) return { error: error.message }
  const spheres = (data ?? []) as { id: number; key: string }[]
  const results = await Promise.all(
    spheres.map((s) =>
      ctx.isAdmin
        ? db.from('contact_tag').select('contact_id', { count: 'exact', head: true }).eq('sphere_id', s.id)
        : db
            .from('contact_tag')
            .select('contact_id, Contact!inner(is_private)', { count: 'exact', head: true })
            .eq('sphere_id', s.id)
            .or(NOT_PRIVATE, { referencedTable: 'Contact' }),
    ),
  )
  const counts: Record<string, number> = {}
  for (let i = 0; i < spheres.length; i++) {
    if (results[i].error) return { error: results[i].error!.message }
    counts[spheres[i].key] = results[i].count ?? 0
  }
  return { ok: true, counts }
}

export async function readContactIdsWithSphere(key: string): Promise<{ ok: true; ids: number[] } | { error: string }> {
  if (typeof key !== 'string' || !key) return { error: 'not_found' }
  const ctx = await teamCtx()
  if (!ctx) return { error: 'auth' }
  const db = loose(ctx.supabase)
  const sp = await db.from('contact_sphere').select('id').eq('key', key)
  if (sp.error) return { error: sp.error.message }
  const sphere = ((sp.data ?? []) as { id: number }[])[0]
  if (!sphere) return { error: 'not_found' }
  const q = ctx.isAdmin
    ? db.from('contact_tag').select('contact_id').eq('sphere_id', sphere.id)
    : db
        .from('contact_tag')
        .select('contact_id, Contact!inner(is_private)')
        .eq('sphere_id', sphere.id)
        .or(NOT_PRIVATE, { referencedTable: 'Contact' })
  const { data, error } = await q
  if (error) return { error: error.message }
  return { ok: true, ids: ((data ?? []) as { contact_id: number }[]).map((r) => r.contact_id) }
}


/**
 * « + Personne » / « + Référence » in the `@` picker (Kaizen #92 a, Pem « Both a and b », 2026-12-01): the NEW card is
 * looked up by the studio PC — a `web` job in mode `card` (door `queue_card_lookup`, supabase/sql/journal_name_links.sql).
 * Its result is offered on Bureau IA as « Ouvrir et vérifier » on that card. The truth: { ok, already } | { refused }
 * ('has_site': the site re-read covers it; 'not_live': the SQL is not live yet — the card is made all the same).
 */
export async function queueCardLookup(contactId: number, context: string | null): Promise<{ ok: true; already: boolean } | { refused: string }> {
  if (!validId(contactId)) return { refused: 'bad_field' }
  const supabase = await teamClient()
  if (!supabase) return { refused: 'forbidden' }
  const { data, error } = await loose(supabase).rpc('queue_card_lookup', { p_contact: contactId, p_context: (context ?? '').slice(0, 300) })
  if (error) {
    if ((error as { code?: string }).code === 'PGRST202') return { refused: 'not_live' }
    await logError('contacts: queue_card_lookup failed', error, { source: 'contacts.queueCardLookup', metadata: { contactId } })
    return { refused: 'error' }
  }
  const r = (data ?? {}) as { ok?: boolean; already?: boolean; refused?: string }
  return r.ok ? { ok: true, already: !!r.already } : { refused: String(r.refused ?? 'unknown') }
}

/**
 * The PC's first look at a card (T-175, supabase/sql/card_first_look.sql): the findings of the latest card look, and
 * the door that takes (✓) or refuses (✕) one. Admin only; nothing here writes except through `card_look_take`.
 */
export type CardFinding = {
  key: string
  value: unknown
  was: string | null
  source: string | null
  spelled: boolean
  taken: boolean | null
}
export type CardFindings = {
  jobId: number
  status: string
  doneAt: string | null
  decision: string | null
  nothing: boolean
  findings: CardFinding[]
}
export type CardContactNow = {
  Prénom: string | null
  Nom: string | null
  Notes: string | null
  other_names: string[] | null
  born_on: string | null
  born_precision: string | null
  born_circa: boolean | null
  died_on: string | null
  died_precision: string | null
  died_circa: boolean | null
}
export type CardRows = {
  emails?: { id: number; contact_id: number; email: string; label: string; is_primary: boolean }[]
  phones?: { id: number; contact_id: number; country_code: string | null; phone: string; label: string; is_primary: boolean }[]
  websites?: { id: number; contact_id: number; url: string; label: string }[]
}
export type TakeFindingResult =
  | { ok: true; key: string; taken: boolean; decided: boolean; contact: CardContactNow | null; rows: CardRows }
  | { refused: string }

const FINDING_VALUE_MAX = 400

function cleanFindingValue(v: unknown): unknown {
  if (typeof v === 'string') return v.slice(0, FINDING_VALUE_MAX)
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const o = v as Record<string, unknown>
    const out: Record<string, unknown> = {}
    for (const k of ['prenom', 'nom', 'date', 'precision']) if (typeof o[k] === 'string') out[k] = (o[k] as string).slice(0, FINDING_VALUE_MAX)
    if (typeof o.circa === 'boolean') out.circa = o.circa
    return out
  }
  return null
}

export async function readCardFindings(contactId: number): Promise<CardFindings | null> {
  if (!validId(contactId)) return null
  const ctx = await teamCtx()
  if (!ctx || !ctx.isAdmin) return null
  const { data, error } = await loose(ctx.supabase)
    .from('ai_job')
    .select('id, status, done_at, decision, result, decisions')
    .eq('kind', 'web')
    .eq('target_id', `card:${contactId}`)
    .order('id', { ascending: false })
  if (error) {
    await logError('contacts: read card findings failed', error, { source: 'contacts.readCardFindings', metadata: { contactId } })
    return null
  }
  const job = ((data ?? []) as {
    id: number
    status: string
    done_at: string | null
    decision: string | null
    result: { proposals?: unknown } | null
    decisions: Record<string, { taken?: unknown }> | null
  }[])[0]
  if (!job) return null
  const raw = Array.isArray(job.result?.proposals) ? (job.result!.proposals as Record<string, unknown>[]) : []
  const decisions = job.decisions && typeof job.decisions === 'object' ? job.decisions : {}
  const findings: CardFinding[] = []
  for (const p of raw) {
    if (!p || typeof p.key !== 'string' || !p.key) continue
    const value = cleanFindingValue(p.value)
    if (value == null) continue
    const src = typeof p.source === 'string' && /^https?:\/\/\S+$/i.test(p.source) ? p.source.slice(0, 600) : null
    const d = decisions[p.key]
    findings.push({
      key: p.key.slice(0, 40),
      value,
      was: typeof p.was === 'string' ? p.was.slice(0, FINDING_VALUE_MAX) : null,
      source: src,
      spelled: p.spelled === true,
      taken: d && typeof d.taken === 'boolean' ? d.taken : null,
    })
  }
  return {
    jobId: job.id,
    status: job.status,
    doneAt: job.done_at,
    decision: job.decision,
    nothing: job.status === 'done' && findings.length === 0,
    findings,
  }
}

export async function takeCardFinding(jobId: number, key: string, take: boolean): Promise<TakeFindingResult> {
  if (!validId(jobId) || typeof key !== 'string' || !key || key.length > 40 || typeof take !== 'boolean') return { refused: 'key' }
  const supabase = await teamClient()
  if (!supabase) return { refused: 'admin_only' }
  const db = loose(supabase)
  const { data, error } = await db.rpc('card_look_take', { p_job: jobId, p_key: key, p_take: take })
  if (error) {
    if ((error as { code?: string }).code === 'PGRST202') return { refused: 'not_live' }
    await logError('contacts: card_look_take failed', error, { source: 'contacts.takeCardFinding', metadata: { jobId, key } })
    return { refused: 'error' }
  }
  const r = (data ?? {}) as { ok?: boolean; key?: string; taken?: boolean; decided?: boolean; refused?: string; contact?: CardContactNow | null }
  if (!r.ok) return { refused: String(r.refused ?? 'error') }
  // A taken e-mail / phone / site is a new row with an id: handed back so the open card can show it and still save.
  const rows: CardRows = {}
  if (take) {
    const { data: job } = await db.from('ai_job').select('payload').eq('id', jobId)
    const cid = Number(((job ?? []) as { payload?: { contact_id?: unknown } }[])[0]?.payload?.contact_id)
    const fam = key.split(':')[0]
    if (validId(cid)) {
      if (fam === 'email') {
        const q = await db.from('contact_emails').select('id, contact_id, email, label, is_primary').eq('contact_id', cid)
        if (!q.error) rows.emails = (q.data ?? []) as NonNullable<CardRows['emails']>
      } else if (fam === 'phone') {
        const q = await db.from('contact_phones').select('id, contact_id, country_code, phone, label, is_primary').eq('contact_id', cid)
        if (!q.error) rows.phones = (q.data ?? []) as NonNullable<CardRows['phones']>
      } else if (fam === 'website') {
        const q = await db.from('contact_websites').select('id, contact_id, url, label').eq('contact_id', cid)
        if (!q.error) rows.websites = (q.data ?? []) as NonNullable<CardRows['websites']>
      }
    }
  }
  return { ok: true, key, taken: r.taken === true, decided: r.decided === true, contact: r.contact ?? null, rows }
}
