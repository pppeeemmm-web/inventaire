'use server'

// « Bureau IA », phase 1 (Pem « go for ai build », 2026-11-18; design docs/archive/design/2026-11-18/AiDesk.notes.md):
// which AI engines this server can use, what is waiting for the PC's local jobs, and the command that runs each
// queue. « Tout lancer » queues `ai_job` rows (queueAllPending); phase 3 lists the business cards the PC agent read and records
// the admin's decision (decideAiJob) — a card's fields reach the contact only through the contact editor's Save.
// Admin only.

import { createClient } from '@/lib/supabase/server'
import { countEmbeddingBacklog, countVoiceTranscriptBacklog } from '@/app/atelier/embedding-status-actions'
import { resolveCardVisionMode } from '@/lib/contact-card-vision'
import { resolveLlmMode, resolveOllamaClientUrl } from '@/lib/contact-url-enrich'
import { cardChanges, type CardBefore, type CardChange, type CardSuggestion } from '@/lib/ai-card-suggestion'
import { webResultOf, type WebContact, type WebPerson, type WebResult, type WebSocial, type WebSource } from '@/lib/ai-web-suggestion'

/** The models the PC's jobs use (reference/ai-engines.md). */
const OLLAMA_MODELS = ['nomic-embed-text', 'llama3.2:1b', 'gemma3:4b'] as const
/** Must match scripts/transcribe/describe_batch.py (engine = `ollama ${MODEL}`, PROMPT_NAME). */
const DESCRIBE_ENGINE = 'ollama gemma3:4b'
const DESCRIBE_PROMPT = 'labelled+echoes-v1'
const PAGE = 1000

/** A person card's web look (T-175): findings answered on the card itself; `open` = findings not yet answered. */
export type CardLook = { jobId: number; contactId: number; name: string; open: number }

export type AiDeskData = {
  /** Where this server runs: the live site (Vercel) or the app started on a PC. */
  server: 'live' | 'pc'
  openaiKey: boolean
  cardPhoto: 'openai' | 'none'
  cardText: 'openai' | 'ollama' | 'none'
  /** Ollama as this server sees it: null = not reachable; else which of the expected models are present. */
  ollama: { model: string; present: boolean }[] | null
  queues: {
    voice: number | null
    index: number | null
    describe: number | null
    /** Business cards kept with their photo (Vault « carte » documents) — technical details only. */
    cardPhotos: { count: number; latest: string | null } | null
    /** Phase 3: card jobs waiting for the PC agent, and its readings waiting for a decision. */
    cards: { waiting: number; review: CardReview[] } | null
    /** Document scans waiting for the PC to read them (Tesseract, 2026-11-29); read by any pass of the agent. */
    scans: number | null
    /** `@name` lookups and contacts' sites re-read (kind 'web', ai_job_web.sql): waiting, and the names read to decide.
     *  A site re-read to decide shows in `cards.review` (same list: changes to an existing contact). */
    web: { waiting: number; names: NameReview[]; cardLooks: CardLook[] } | null
  }
  /** The PC agent (`npm run ai:agent`): last check-in and the models it found; null = never seen. */
  agent: { id: string; seenAt: string; models: { name: string; present: boolean }[] } | null
  /** The 10 latest jobs, newest first, with the tail of the PC's output (live while running). */
  jobs: { id: number; kind: string; status: string; createdAt: string; doneAt: string | null; error: string | null; log: string | null }[]
}

export type AiRunKind = 'voice' | 'embed' | 'describe'

/** One card read by the PC agent, not yet accepted or rejected: what it would add to the contact. */
export type CardReview = {
  jobId: number
  contactId: number
  name: string
  /** The card's text as the model read it (the evidence beside each change). */
  text: string | null
  changes: CardChange[]
  doneAt: string | null
  /** 'web': the contact's own site re-read by the PC (Relire son site), with the pages it opened. */
  from?: 'card' | 'web'
  sources?: WebSource[]
  /** A site re-read: the social accounts and people in charge its pages show (not in `changes`). */
  socials?: WebSocial[]
  /** A site re-read: accounts its pages only cite, never proposed (Kaizen #50). */
  cited?: WebSocial[]
  people?: WebPerson[]
  /**
   * A site re-read: why the PC read it (Kaizen #46, Pem 2026-11-30 « what triggered this? »). `first` = never read
   * before (the daily pass reads every contact with a site once), `yearly` = a year since the last reading,
   * `follow-up` = a contact of an open Pipeline entry (every 30 days), `asked` = « Relire son site » by hand.
   */
  why?: 'first' | 'yearly' | 'follow-up' | 'asked'
}

/** One `@name` the PC looked up, not yet decided: the card it proposes (or why none), with its sources. */
export type NameReview = {
  jobId: number
  /** The Journal entry the name was written in (name mode). */
  entryId: number | null
  name: string
  /** The words around the name in the record. */
  context: string | null
  failed: boolean
  error: string | null
  web: WebResult | null
  doneAt: string | null
  /** A contact's site re-read that found nothing to propose (or failed): only to close. `name` = the contact id. */
  site?: boolean
  /** The record that carried the name, or the re-read contact, was deleted since: only to close. */
  gone?: boolean
  /**
   * Cards that already carry this name (or the name the PC found), private and archived included — the picker hides
   * those from the team, so `@Dupont` can be looked up while a private « Dupont » exists (lead's flow review
   * 2026-11-30). Bureau IA then offers « C'est une fiche existante » first, never a silent new card.
   */
  existing?: ExistingCard[]
  /** The check against existing cards failed: Bureau IA still asks before « Accepter » creates a card. */
  existingUnknown?: true
}

const REVIEW_MAX = 50

async function ollamaModels(): Promise<AiDeskData['ollama']> {
  try {
    const res = await fetch(`${resolveOllamaClientUrl()}/api/tags`, { signal: AbortSignal.timeout(1500), cache: 'no-store' })
    if (!res.ok) return null
    const body = (await res.json()) as { models?: { name?: string }[] }
    const names = (body.models ?? []).map((m) => m.name ?? '')
    return OLLAMA_MODELS.map((model) => ({
      model,
      present: names.some((n) => n === model || n === `${model}:latest`),
    }))
  // eslint-disable-next-line pem-i18n/no-silent-catch -- unreachable Ollama is an expected answer (always so on the live site)
  } catch {
    return null
  }
}

/** Works with a cover image not yet described for that cover by the batch's engine + prompt. */
async function describeBacklog(supabase: Awaited<ReturnType<typeof createClient>>): Promise<number | null> {
  const covers = new Map<number, string>()
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('Oeuvres')
      .select('OeuvreID, txtImageNameLink')
      .is('deleted_at', null)
      .not('txtImageNameLink', 'is', null)
      .order('OeuvreID')
      .range(from, from + PAGE - 1)
    if (error) {
      console.error('[ai-desk] covers', error.message)
      return null
    }
    for (const r of data ?? []) covers.set(Number(r.OeuvreID), String(r.txtImageNameLink))
    if (!data || data.length < PAGE) break
  }
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('work_description')
      .select('oeuvre_id, image_key')
      .eq('engine', DESCRIBE_ENGINE)
      .eq('prompt', DESCRIBE_PROMPT)
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) {
      console.error('[ai-desk] descriptions', error.message)
      return null
    }
    for (const r of data ?? []) {
      if (covers.get(Number(r.oeuvre_id)) === r.image_key) covers.delete(Number(r.oeuvre_id))
    }
    if (!data || data.length < PAGE) break
  }
  return covers.size
}

async function cardPhotos(supabase: Awaited<ReturnType<typeof createClient>>): Promise<AiDeskData['queues']['cardPhotos']> {
  const [count, latest] = await Promise.all([
    supabase.from('document').select('id', { count: 'exact', head: true }).eq('kind', 'carte'),
    supabase.from('document').select('doc_date').eq('kind', 'carte').order('doc_date', { ascending: false, nullsFirst: false }).limit(1).maybeSingle(),
  ])
  if (count.error || latest.error) {
    console.error('[ai-desk] cards', count.error?.message ?? latest.error?.message)
    return null
  }
  return { count: count.count ?? 0, latest: latest.data?.doc_date ?? null }
}

type Sb = Awaited<ReturnType<typeof createClient>>
type ContactBeforeRow = {
  ContactID: number
  Prénom: string | null
  Nom: string | null
  NomInstitution: string | null
  Email: string | null
  Téléphone1: string | null
  Téléphone2: string | null
  Adresse: string | null
  CodePostal: string | null
  Ville: string | null
  Pays: string | null
}

/** What each contact has now (columns + its email / phone / website / address rows), for cardChanges. */
async function contactsBefore(supabase: Sb, ids: number[]): Promise<Map<number, CardBefore & { name: string }>> {
  const out = new Map<number, CardBefore & { name: string }>()
  if (ids.length === 0) return out
  const [c, e, p, w, a] = await Promise.all([
    supabase.from('Contact').select('ContactID, "Prénom", Nom, NomInstitution, Email, "Téléphone1", "Téléphone2", Adresse, CodePostal, Ville, Pays').in('ContactID', ids),
    supabase.from('contact_emails').select('contact_id, email').in('contact_id', ids),
    supabase.from('contact_phones').select('contact_id, phone').in('contact_id', ids),
    supabase.from('contact_websites').select('contact_id, url').in('contact_id', ids),
    supabase.from('contact_place_lines').select('contact_id, adresse, code_postal, ville, pays').in('contact_id', ids),
  ])
  const err = c.error ?? e.error ?? p.error ?? w.error ?? a.error
  if (err) throw new Error(err.message)
  for (const r of (c.data ?? []) as ContactBeforeRow[]) {
    out.set(r.ContactID, {
      name: [r.Prénom, r.Nom].filter(Boolean).join(' ') || r.NomInstitution || `#${r.ContactID}`,
      prenom: r.Prénom,
      nom: r.Nom,
      institution: r.NomInstitution,
      emails: r.Email ? [r.Email] : [],
      phones: [r.Téléphone1, r.Téléphone2].filter((x): x is string => !!x),
      websites: [], // contact_websites rows only (the Website column is no longer read, 2026-11-19)
      addresses: r.Adresse || r.CodePostal || r.Ville ? [{ adresse: r.Adresse, code_postal: r.CodePostal, ville: r.Ville, pays: r.Pays }] : [],
    })
  }
  for (const r of e.data ?? []) out.get(r.contact_id)?.emails.push(r.email)
  for (const r of p.data ?? []) out.get(r.contact_id)?.phones.push(r.phone)
  for (const r of w.data ?? []) out.get(r.contact_id)?.websites.push(r.url)
  for (const r of a.data ?? []) out.get(r.contact_id)?.addresses.push(r)
  return out
}

function suggestionOf(result: unknown): { contact: CardSuggestion; text: string | null } | null {
  const r = result as { contact?: CardSuggestion; text?: unknown } | null
  if (!r?.contact || !Array.isArray(r.contact.emails)) return null
  return { contact: r.contact, text: typeof r.text === 'string' ? r.text : null }
}

/** Card jobs waiting for the agent + its readings not yet decided (a reading that adds nothing still shows, to close). */
async function cardQueue(supabase: Sb): Promise<AiDeskData['queues']['cards']> {
  const [waiting, done] = await Promise.all([
    supabase.from('ai_job').select('id', { count: 'exact', head: true }).eq('kind', 'card').in('status', ['waiting', 'running']),
    supabase
      .from('ai_job')
      .select('id, target_id, result, done_at')
      .eq('kind', 'card')
      .eq('status', 'done')
      .is('decision', null)
      .order('done_at', { ascending: true })
      .limit(REVIEW_MAX),
  ])
  if (waiting.error || done.error) {
    console.error('[ai-desk] card jobs', waiting.error?.message ?? done.error?.message)
    return null
  }
  const rows = (done.data ?? []).filter((j) => Number(j.target_id) > 0)
  let before: Awaited<ReturnType<typeof contactsBefore>>
  try {
    before = await contactsBefore(supabase, [...new Set(rows.map((j) => Number(j.target_id)))])
  } catch (e) {
    console.error('[ai-desk] card contacts', e instanceof Error ? e.message : e)
    return null
  }
  const review: CardReview[] = []
  for (const j of rows) {
    const s = suggestionOf(j.result)
    const b = before.get(Number(j.target_id))
    if (!s || !b) continue // contact deleted, or a reading without fields: only the job list shows it
    review.push({ jobId: j.id, contactId: Number(j.target_id), name: b.name, text: s.text, changes: cardChanges(b, s.contact), doneAt: j.done_at })
  }
  return { waiting: waiting.count ?? 0, review }
}

/** Web jobs waiting + names read not yet decided (failed ones too: Pem closes them) + sites read, as card reviews. */
async function webQueue(supabase: Sb): Promise<{ web: AiDeskData['queues']['web']; sites: CardReview[] }> {
  const [waiting, read] = await Promise.all([
    supabase.from('ai_job').select('id', { count: 'exact', head: true }).eq('kind', 'web').in('status', ['waiting', 'running']),
    supabase
      .from('ai_job')
      .select('id, target_id, payload, result, status, error, done_at, decisions' as unknown as 'id, target_id, payload, result, status, error, done_at')
      .eq('kind', 'web')
      .in('status', ['done', 'failed'])
      .is('decision', null)
      .order('done_at', { ascending: true })
      .limit(REVIEW_MAX),
  ])
  if (waiting.error || read.error) {
    console.error('[ai-desk] web jobs', waiting.error?.message ?? read.error?.message)
    return { web: null, sites: [] }
  }
  const names: NameReview[] = []
  const cardLooks: CardLook[] = []
  const siteRows: Array<{ id: number; contactId: number; web: WebResult; doneAt: string | null; why: CardReview['why'] }> = []
  for (const j0 of read.data ?? []) {
    const j = j0 as typeof j0 & { decisions?: unknown }
    const pl = (j.payload ?? {}) as { mode?: unknown; name?: unknown; context?: unknown; why?: unknown; contact_id?: unknown }
    const web = webResultOf(j.result)
    // A person card's look (T-175, mode 'card'): findings answered on the card itself, listed apart.
    if (pl.mode === 'card' && j.status === 'done') {
      const cid = Number(pl.contact_id)
      const proposals = Array.isArray((j.result as { proposals?: unknown } | null)?.proposals) ? ((j.result as { proposals: Array<{ key?: unknown }> }).proposals) : []
      const answered = new Set(j.decisions && typeof j.decisions === 'object' ? Object.keys(j.decisions as Record<string, unknown>) : [])
      const open = proposals.filter((p) => typeof p?.key === 'string' && !answered.has(p.key)).length
      if (cid > 0 && open > 0) cardLooks.push({ jobId: j.id, contactId: cid, name: typeof pl.name === 'string' ? pl.name : `#${cid}`, open })
      continue
    }
    // A site re-read: « Ouvrir et vérifier » on that card. A failed card look stays in the names (Pem closes it).
    if (pl.mode === 'site' || pl.mode === 'card') {
      const cid = pl.mode === 'card' ? Number(pl.contact_id) : Number(j.target_id)
      if (j.status === 'done' && web?.contact && cid > 0) siteRows.push({ id: j.id, contactId: cid, web, doneAt: j.done_at, why: pl.mode === 'card' ? 'asked' : pl.why === 'follow-up' ? 'follow-up' : pl.why === 'first' ? 'first' : pl.why === 'yearly' ? 'yearly' : 'asked' })
      else names.push({ jobId: j.id, entryId: null, name: pl.mode === 'card' && typeof pl.name === 'string' ? pl.name : `#${cid}`, context: null, failed: j.status === 'failed', error: j.error, web, doneAt: j.done_at, site: true })
      continue
    }
    if (typeof pl.name !== 'string') continue
    names.push({
      jobId: j.id,
      entryId: Number((pl as { entry_id?: unknown }).entry_id) || null,
      name: pl.name,
      context: typeof pl.context === 'string' ? pl.context : null,
      failed: j.status === 'failed',
      error: j.error,
      web,
      doneAt: j.done_at,
    })
  }
  // A record deleted since (the Test purge deletes entries): listed to close only, never « Accepter » (the contact
  // would be created and its link refused — flow review 2026-11-30).
  const entryIds = [...new Set(names.map((n) => n.entryId).filter((x): x is number => x != null))]
  if (entryIds.length) {
    const { data: still, error } = await supabase.from('journal_entry').select('id').in('id', entryIds)
    if (error) console.error('[ai-desk] web entries', error.message)
    else {
      const here = new Set((still ?? []).map((r) => Number(r.id)))
      // Gone for this reader: deleted, or (Kaizen #43) a line its author made private — its words are not shown.
      for (const n of names)
        if (n.entryId != null && !here.has(n.entryId)) {
          n.gone = true
          n.context = null
        }
    }
  }
  // Cards that already carry the name: the typed one, and the one the PC found (« Thyssen » → « Museo … Thyssen »).
  // Every name on the list (at most REVIEW_MAX), each distinct word asked once.
  const asked = new Map<string, Promise<ExistingCard[] | null>>()
  const named = (term: string) => {
    const k = term.trim().toLowerCase()
    if (!asked.has(k)) asked.set(k, contactsNamed(supabase, term, 5))
    return asked.get(k) as Promise<ExistingCard[] | null>
  }
  await Promise.all(
    names
      .filter((n) => !n.gone && !n.site)
      .map(async (n) => {
        const c = n.web?.contact
        const found = c ? c.institution || [c.prenom, c.nom].filter(Boolean).join(' ') : ''
        const lists = await Promise.all([named(n.name), found && found.toLowerCase() !== n.name.toLowerCase() ? named(found) : Promise.resolve([])])
        if (lists.some((l) => l === null)) n.existingUnknown = true
        const all = [...(lists[0] ?? []), ...(lists[1] ?? [])].filter((x, i, l) => l.findIndex((y) => y.id === x.id) === i).slice(0, 5)
        if (all.length) n.existing = all
      }),
  )
  let sites: CardReview[] = []
  if (siteRows.length) {
    // Jobs queued before 30/11 say « yearly » also for a contact never read: no earlier site job = its first reading.
    const yearly = siteRows.filter((r) => r.why === 'yearly')
    if (yearly.length) {
      const { data: earlier, error } = await supabase
        .from('ai_job')
        .select('id, target_id')
        .eq('kind', 'web')
        .eq('payload->>mode', 'site')
        .in('target_id', [...new Set(yearly.map((r) => String(r.contactId)))])
      if (error) console.error('[ai-desk] site history', error.message)
      else for (const r of yearly) if (!(earlier ?? []).some((e) => Number(e.target_id) === r.contactId && e.id < r.id)) r.why = 'first'
    }
    try {
      const before = await contactsBefore(supabase, [...new Set(siteRows.map((r) => r.contactId))])
      sites = siteRows.flatMap((r) => {
        const b = before.get(r.contactId)
        // A contact merged away or deleted since: listed to close (else it would only swell the badge).
        if (!b) {
          names.push({ jobId: r.id, entryId: null, name: `#${r.contactId}`, context: null, failed: false, error: null, web: r.web, doneAt: r.doneAt, site: true, gone: true })
          return []
        }
        if (!r.web.contact) return []
        return [{ jobId: r.id, contactId: r.contactId, name: b.name, text: r.web.summary, changes: cardChanges(b, r.web.contact), doneAt: r.doneAt, from: 'web' as const, sources: r.web.sources, socials: r.web.contact.socials, cited: r.web.contact.cited, people: r.web.contact.people, why: r.why }]
      })
    // eslint-disable-next-line pem-i18n/no-silent-catch -- logged; the desk still shows the names and the cards
    } catch (e) {
      console.error('[ai-desk] site contacts', e instanceof Error ? e.message : e)
    }
  }
  return { web: { waiting: waiting.count ?? 0, names, cardLooks }, sites }
}

async function adminClient() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null
  const { data: isAdmin } = await supabase.rpc('is_admin')
  return isAdmin ? supabase : null
}

async function agentAndJobs(supabase: Awaited<ReturnType<typeof createClient>>): Promise<Pick<AiDeskData, 'agent' | 'jobs'>> {
  const [agent, jobs] = await Promise.all([
    supabase.from('ai_agent').select('id, seen_at, models').order('seen_at', { ascending: false }).limit(1).maybeSingle(),
    // The PC's colour guesses (kind 'stream', up to 20 a pass) have their own list (StreamGuesses): kept out of the last ten.
    supabase.from('ai_job').select('id, kind, status, created_at, done_at, error, result').neq('kind', 'stream').order('created_at', { ascending: false }).limit(10),
  ])
  if (agent.error) console.error('[ai-desk] agent', agent.error.message)
  if (jobs.error) console.error('[ai-desk] jobs', jobs.error.message)
  const a = agent.data
  return {
    agent: a ? { id: a.id, seenAt: a.seen_at, models: Array.isArray(a.models) ? (a.models as { name: string; present: boolean }[]) : [] } : null,
    jobs: (jobs.data ?? []).map((j) => {
      const r = j.result as { log?: unknown } | null
      return {
        id: j.id,
        kind: j.kind,
        status: j.status,
        createdAt: j.created_at,
        doneAt: j.done_at,
        error: j.error,
        log: typeof r?.log === 'string' ? r.log.slice(-3000) : null,
      }
    }),
  }
}

/**
 * Queue one run for the PC agent (Run button). One open job per kind (unique index `ai_job_one_open`): a second
 * click while one waits or runs answers 'already'.
 */
export async function queueAiJob(kind: AiRunKind): Promise<{ ok: true } | { error: 'auth' | 'already' | 'insert' }> {
  if (kind !== 'voice' && kind !== 'embed' && kind !== 'describe') return { error: 'insert' }
  const supabase = await adminClient()
  if (!supabase) return { error: 'auth' }
  const { error } = await supabase.from('ai_job').insert({ kind })
  if (error) {
    if (error.code === '23505') return { error: 'already' }
    console.error('[ai-desk] queue', error.message)
    return { error: 'insert' }
  }
  return { ok: true }
}

/**
 * « Tout lancer » (Pem 2026-11-30: « if I push launch, it means it launches everything that needs to be done »):
 * one job for each task that has work waiting — voice notes, the search index, image descriptions. Cards, scans,
 * names and site re-reads queue themselves; the PC's pass then runs everything waiting, one after the other.
 * Answers what it queued, what was already queued, and what could not be queued (never « ok » for nothing).
 */
export async function queueAllPending(): Promise<
  { ok: true; queued: AiRunKind[]; already: AiRunKind[]; failed: AiRunKind[] } | { error: 'auth' }
> {
  const supabase = await adminClient()
  if (!supabase) return { error: 'auth' }
  const [voice, index, describe] = await Promise.all([countVoiceTranscriptBacklog(), countEmbeddingBacklog(), describeBacklog(supabase)])
  // A count that could not be read (null) is queued anyway: the PC finds nothing and stops — never « nothing waiting »
  // on a read that failed.
  const due: AiRunKind[] = []
  if (voice == null || voice > 0) due.push('voice')
  if (index == null || index > 0) due.push('embed')
  if (describe == null || describe > 0) due.push('describe')
  const queued: AiRunKind[] = []
  const already: AiRunKind[] = []
  const failed: AiRunKind[] = []
  for (const kind of due) {
    const { error } = await supabase.from('ai_job').insert({ kind })
    if (!error) queued.push(kind)
    else if (error.code === '23505') already.push(kind)
    else {
      console.error('[ai-desk] queue all', kind, error.message)
      failed.push(kind)
    }
  }
  return { ok: true, queued, already, failed }
}

export async function loadAiDesk(): Promise<AiDeskData | { error: 'auth' }> {
  const supabase = await adminClient()
  if (!supabase) return { error: 'auth' }

  const [voice, index, describe, cardPhotoCount, cardsRead, ollama, aj, scans, webRead] = await Promise.all([
    countVoiceTranscriptBacklog(),
    countEmbeddingBacklog(),
    describeBacklog(supabase),
    cardPhotos(supabase),
    cardQueue(supabase),
    ollamaModels(),
    agentAndJobs(supabase),
    supabase
      .from('ai_job')
      .select('id', { count: 'exact', head: true })
      .eq('kind', 'scan')
      .in('status', ['waiting', 'running'])
      .then((r) => (r.error ? null : (r.count ?? 0))),
    webQueue(supabase),
  ])
  // A contact's site re-read is a change to an existing contact: the same list as the cards read.
  const cards = cardsRead ? { ...cardsRead, review: [...cardsRead.review, ...webRead.sites] } : cardsRead
  return {
    server: process.env.VERCEL ? 'live' : 'pc',
    openaiKey: Boolean(process.env.OPENAI_API_KEY),
    cardPhoto: resolveCardVisionMode(),
    cardText: resolveLlmMode(),
    ollama,
    queues: { voice, index, describe, cardPhotos: cardPhotoCount, cards, scans, web: webRead.web },
    ...aj,
  }
}

/**
 * The suggestion of one job, for the contact editor (« Ouvrir et vérifier » / « Accepter »): only a read job not yet
 * decided. A card or a site re-read names its contact (the editor fills what is empty and adds what is missing,
 * lib/ai-card-suggestion.ts); a name lookup has no contact yet (`contactId: null`): the editor opens a NEW card
 * pre-filled. The admin saves; the job is decided only then.
 */
export async function getCardSuggestion(
  jobId: number,
): Promise<
  | { ok: true; contactId: number | null; contact: CardSuggestion | WebContact; from: 'card' | 'web'; summary?: string | null }
  | { error: 'auth' | 'gone' }
> {
  const supabase = await adminClient()
  if (!supabase) return { error: 'auth' }
  const { data, error } = await supabase
    .from('ai_job')
    .select('kind, target_id, payload, result')
    .eq('id', jobId)
    .in('kind', ['card', 'web'])
    .eq('status', 'done')
    .is('decision', null)
    .maybeSingle()
  if (error) console.error('[ai-desk] card suggestion', error.message)
  if (!data) return { error: 'gone' }
  if (data.kind === 'web') {
    const web = webResultOf(data.result)
    if (!web?.contact) return { error: 'gone' }
    // The one-line description (French or English, web.mjs) goes into the card's empty Notes (Kaizen #56c).
    if (web.mode === 'site') return Number(data.target_id) > 0 ? { ok: true, contactId: Number(data.target_id), contact: web.contact, from: 'web', summary: web.summary } : { error: 'gone' }
    // A person card's look (T-175) is answered on the card, finding by finding: no pre-fill.
    if (web.mode === 'card') return { error: 'gone' }
    // Its record deleted since: no new card (its link would be refused, the card left behind).
    const entryId = Number((data.payload as { entry_id?: unknown } | null)?.entry_id)
    const { data: entry } = await supabase.from('journal_entry').select('id').eq('id', entryId).maybeSingle()
    if (!entry) return { error: 'gone' }
    return { ok: true, contactId: null, contact: web.contact, from: 'web', summary: web.summary }
  }
  const s = suggestionOf(data.result)
  if (!s || !(Number(data.target_id) > 0)) return { error: 'gone' }
  return { ok: true, contactId: Number(data.target_id), contact: s.contact, from: 'card' }
}

/**
 * Accept (the contact editor, after its Save went through) or reject (Bureau IA) one card reading or web proposal.
 * Only an undecided, read job: a second click or a second tab answers 'gone'. Never touches the contact itself.
 * A web job goes through its door (decide_web_job, ai_job_web.sql): an accepted name lookup also writes the real
 * `@` link of its record to `contactId` (the card just saved), in the same transaction.
 */
export async function decideAiJob(
  jobId: number,
  decision: 'accepted' | 'rejected',
  contactId?: number | null,
): Promise<{ ok: true; linked?: boolean } | { error: 'auth' | 'gone' | 'update' | 'contact' | 'entry_gone' }> {
  if (decision !== 'accepted' && decision !== 'rejected') return { error: 'update' }
  const supabase = await adminClient()
  if (!supabase) return { error: 'auth' }
  const { data: job } = await supabase.from('ai_job').select('kind').eq('id', jobId).maybeSingle()
  if (job?.kind === 'web') {
    // decide_web_job is called loosely: it is not in this checkout's generated types (`npm run gen:types` adds it).
    const loose = supabase as unknown as { rpc: (fn: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> }
    const { data, error } = await loose.rpc('decide_web_job', { p_id: jobId, p_decision: decision, p_contact: contactId ?? null })
    if (error) {
      console.error('[ai-desk] decide web', error.message)
      return { error: 'update' }
    }
    const r = (data ?? {}) as { ok?: boolean; linked?: boolean; refused?: string }
    if (r.ok) return { ok: true, linked: r.linked === true }
    if (r.refused === 'gone') return { error: 'gone' }
    if (r.refused === 'contact') return { error: 'contact' }
    if (r.refused === 'entry_gone') return { error: 'entry_gone' }
    if (r.refused === 'forbidden') return { error: 'auth' }
    return { error: 'update' }
  }
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data, error } = await supabase
    .from('ai_job')
    .update({ decision, decided_by: user?.id ?? null, decided_at: new Date().toISOString() })
    .eq('id', jobId)
    .eq('kind', 'card')
    .eq('status', 'done')
    .is('decision', null)
    .select('id')
  if (error) {
    console.error('[ai-desk] decide', error.message)
    return { error: 'update' }
  }
  return data && data.length > 0 ? { ok: true } : { error: 'gone' }
}

/**
 * Sidebar badge on « Bureau IA » (admin; Pem 2026-11-19 « something on the sidebar that the AI needs to be run »):
 * voice notes to transcribe + items to index + jobs queued for the PC + cards read and web proposals not yet decided.
 * Image descriptions are left out (counting them reads the whole catalogue); Bureau IA shows them.
 * 0 when not admin or on any read error (a badge never blocks the menu).
 */
export async function aiDeskBadgeCount(): Promise<number> {
  const supabase = await adminClient()
  if (!supabase) return 0
  const [voice, index, queued, review] = await Promise.all([
    countVoiceTranscriptBacklog(),
    countEmbeddingBacklog(),
    supabase.from('ai_job').select('id', { count: 'exact', head: true }).eq('status', 'waiting').neq('kind', 'stream'),
    supabase.from('ai_job').select('id', { count: 'exact', head: true }).in('kind', ['card', 'web']).eq('status', 'done').is('decision', null),
  ])
  if (queued.error || review.error) console.error('[ai-desk] badge', queued.error?.message ?? review.error?.message)
  return (voice ?? 0) + (index ?? 0) + (queued.count ?? 0) + (review.count ?? 0)
}

/**
 * « Relire son site » (Bureau IA, admin, on demand — Pem decides later which contacts and how often): one web job in
 * site mode for one contact that has a web address. One open job per contact (ai_job_one_open): 'already'.
 */
export async function queueSiteReread(contactId: number): Promise<{ ok: true } | { error: 'auth' | 'already' | 'no_site' | 'insert' }> {
  if (!Number.isInteger(contactId) || contactId <= 0) return { error: 'insert' }
  const supabase = await adminClient()
  if (!supabase) return { error: 'auth' }
  const { count, error: siteErr } = await supabase.from('contact_websites').select('id', { count: 'exact', head: true }).eq('contact_id', contactId)
  if (siteErr) {
    console.error('[ai-desk] site check', siteErr.message)
    return { error: 'insert' }
  }
  if (!count) return { error: 'no_site' }
  const { error } = await supabase.from('ai_job').insert({ kind: 'web', target_id: String(contactId), payload: { mode: 'site', contact_id: contactId } })
  if (error) {
    if (error.code === '23505') return { error: 'already' }
    console.error('[ai-desk] queue site', error.message)
    return { error: 'insert' }
  }
  return { ok: true }
}

/** Contacts whose name matches and that have a web address (« Relire son site » picker, admin, at most 8). */
export async function searchContactsWithSite(q: string): Promise<Array<{ id: number; name: string; url: string }>> {
  const term = String(q ?? '').replace(/[%_,()\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
  if (term.length < 2) return []
  const supabase = await adminClient()
  if (!supabase) return []
  const { data: people, error } = await supabase
    .from('Contact')
    .select('ContactID, "Prénom", Nom, NomInstitution')
    .or(`"Prénom".ilike.%${term}%,Nom.ilike.%${term}%,NomInstitution.ilike.%${term}%`)
    .is('archived_at', null)
    .limit(40)
  if (error || !people?.length) return []
  const { data: sites } = await supabase.from('contact_websites').select('contact_id, url').in('contact_id', people.map((p) => p.ContactID))
  const firstSite = new Map<number, string>()
  for (const w of sites ?? []) if (!firstSite.has(w.contact_id)) firstSite.set(w.contact_id, w.url)
  return people
    .filter((p) => firstSite.has(p.ContactID))
    .map((p) => ({ id: p.ContactID, name: [p.Prénom, p.Nom].filter(Boolean).join(' ') || p.NomInstitution || `#${p.ContactID}`, url: firstSite.get(p.ContactID) as string }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
    .slice(0, 8)
}

/**
 * « C'est une fiche existante » on a name the PC looked up (Pem 2026-11-30 « you should let him pick it »): contacts
 * whose name or institution matches, private ones included (admin only), with their city — at most 8.
 */
export async function searchContactsToLink(q: string): Promise<ExistingCard[]> {
  const supabase = await adminClient()
  if (!supabase) return []
  return (await contactsNamed(supabase, q)) ?? []
}

/** A card that already carries a name (Bureau IA « une fiche porte déjà ce nom »): private and archived included. */
export type ExistingCard = { id: number; name: string; city: string | null; isPrivate: boolean; archived: boolean }

/** Every card whose first name, name or institution holds each word of `q` (admin read; private and archived too).
 *  null = the read failed (never « no card »). */
async function contactsNamed(supabase: Sb, q: string, max = 8): Promise<ExistingCard[] | null> {
  const term = String(q ?? '').replace(/[%_,()\\*]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
  if (term.length < 2) return []
  const words = term.split(' ').filter((w) => w.length > 1).slice(0, 3)
  let query = supabase.from('Contact').select('ContactID, "Prénom", Nom, NomInstitution, Ville, is_private, archived_at')
  for (const w of words) query = query.or(`"Prénom".ilike.%${w}%,Nom.ilike.%${w}%,NomInstitution.ilike.%${w}%`)
  const { data, error } = await query.limit(max)
  if (error) {
    console.error('[ai-desk] contacts named', error.message)
    return null
  }
  return (data ?? [])
    .map((p) => ({
      id: p.ContactID,
      name: [[p.Prénom, p.Nom].filter(Boolean).join(' '), p.NomInstitution].filter(Boolean).join(' · ') || `#${p.ContactID}`,
      city: p.Ville ?? null,
      isPrivate: p.is_private === true,
      archived: p.archived_at != null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
}
