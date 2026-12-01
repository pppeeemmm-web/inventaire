'use server'

// The provenance box (docs/archive/design/2026-11-29/CircaAndProvenance.md §4 + §6): a work's past, one step per line.
// A step is a `moment` of kind `provenance_<quoi>` with its people (roles « de » / « à ») and the work, written only by
// the door `save_provenance_step` (supabase/sql/provenance_step.sql — admin, all or nothing). When the step is the
// latest, the door also sets today's owner / holder (and Don / Vendu, so public) through the work row's own triggers.
// Reads go through the signed-in client: RLS decides (moments: team; private cards hidden from non-admins).

import { createClient } from '@/lib/supabase/server'
import { contactListLabel } from '@/lib/contacts/contact-display'
import { asPrecision, type DatePrecision } from '@/lib/dated'
import { provenanceKindOf, type ProvenanceKind } from '@/lib/provenance'
import { closeProvenanceOrderReminders, scheduleProvenanceOrderReminders } from '@/app/atelier/(portal)/sales/orders-actions'

export type ProvenancePerson = { id: number; name: string | null }
export type ProvenanceStep = {
  id: number
  kind: ProvenanceKind
  on: string
  precision: DatePrecision
  circa: boolean
  summary: string
  /** The day it was written (« noté le »). */
  notedAt: string
  from: ProvenancePerson | null
  to: ProvenancePerson | null
  document: { id: string; name: string } | null
  /** People and works named in the note (`@` / `#`, role « cité »): the note's links, for a correction. */
  cited: { kind: 'contact' | 'oeuvre'; id: number; label: string }[]
}
export type ProvenancePaper = { id: string; name: string; date: string | null }

export type ProvenanceWorkPatch = {
  statusId: number | null
  ContactID: number | null
  LocalisationID: number | null
  AcheteurID: number | null
  is_public: boolean | null
  place_id: number | null
}
export type ProvenanceSaveResult =
  | { ok: true; id: number; state: 'changed' | 'unchanged'; reason: string | null; work: ProvenanceWorkPatch; orderRef: string | null }
  | { refused: string; detail?: string; currentName?: string }

// The door and the embedded reads are outside the generated types until gen:types: a loose builder, mapped by hand.
type Q = any
type Loose = { from: (t: string) => Q; rpc: (fn: string, args?: Record<string, unknown>) => Q }

/** The work's live steps, oldest first (a correction replaces its step). */
export async function listProvenanceSteps(oeuvreId: number): Promise<{ ok: true; steps: ProvenanceStep[]; isAdmin: boolean } | { error: string }> {
  if (!Number.isInteger(oeuvreId) || oeuvreId <= 0) return { error: 'not_found' }
  const supabase = await createClient()
  const db = supabase as unknown as Loose
  const [{ data: isTeam }, { data: isAdmin }] = await Promise.all([supabase.rpc('is_team'), supabase.rpc('is_admin')])
  if (!isTeam && !isAdmin) return { error: 'not_team' }
  // The steps of THIS work: its own link (role null), not a work named in another step's note (role « cité »).
  // `*`: the role column comes with provenance_step.sql.
  const links = await db.from('moment_work').select('*').eq('oeuvre_id', oeuvreId).limit(500)
  if (links.error) return { error: links.error.message }
  const ids = ((links.data ?? []) as { moment_id: number; role?: string | null }[]).filter((r) => !r.role).map((r) => r.moment_id)
  if (!ids.length) return { ok: true, steps: [], isAdmin: !!isAdmin }
  const res = await db
    .from('moment')
    .select('id, kind, happened_on, precision, circa, summary, created_at, document_id, moment_person(contact_id, role), moment_work(*, Oeuvres(Titre))')
    .in('id', ids)
    .like('kind', 'provenance\\_%')
    .is('replaced_by', null)
    .order('happened_on', { ascending: true })
    .order('id', { ascending: true })
  if (res.error) return { error: res.error.message }
  type Row = { id: number; kind: string; happened_on: string; precision: string | null; circa: boolean | null; summary: string | null; created_at: string; document_id: string | null; moment_person: { contact_id: number; role: string | null }[]; moment_work: { oeuvre_id: number; role?: string | null; Oeuvres: { Titre: string | null } | null }[] }
  const rows = (res.data ?? []) as Row[]
  const cIds = [...new Set(rows.flatMap((r) => r.moment_person.map((p) => p.contact_id)))]
  const dIds = [...new Set(rows.map((r) => r.document_id).filter((v): v is string => !!v))]
  const [cRes, dRes] = await Promise.all([
    cIds.length ? db.from('Contact').select('ContactID, Nom, Prénom, NomInstitution, is_private').in('ContactID', cIds) : Promise.resolve({ data: [], error: null }),
    dIds.length ? db.from('document').select('id, name').in('id', dIds) : Promise.resolve({ data: [], error: null }),
  ])
  if (cRes.error) return { error: cRes.error.message }
  if (dRes.error) return { error: dRes.error.message }
  const names = new Map<number, string | null>()
  for (const c of (cRes.data ?? []) as { ContactID: number; Nom: string | null; Prénom: string | null; NomInstitution: string | null; is_private: boolean | null }[]) {
    names.set(c.ContactID, c.is_private === true && !isAdmin ? null : contactListLabel(c))
  }
  const docs = new Map<string, string>()
  for (const d of (dRes.data ?? []) as { id: string; name: string }[]) docs.set(d.id, d.name)
  const person = (r: Row, role: string): ProvenancePerson | null => {
    const p = r.moment_person.find((x) => x.role === role)
    return p ? { id: p.contact_id, name: names.get(p.contact_id) ?? null } : null
  }
  const steps: ProvenanceStep[] = []
  for (const r of rows) {
    const kind = provenanceKindOf(r.kind)
    if (!kind) continue
    steps.push({
      id: r.id,
      kind,
      on: r.happened_on,
      precision: asPrecision(r.precision) ?? 'day',
      circa: !!r.circa,
      summary: r.summary ?? '',
      notedAt: r.created_at,
      from: person(r, 'de'),
      to: person(r, 'à'),
      document: r.document_id ? { id: r.document_id, name: docs.get(r.document_id) ?? '' } : null,
      cited: [
        ...r.moment_person.filter((p) => p.role === 'cité').map((p) => ({ kind: 'contact' as const, id: p.contact_id, label: names.get(p.contact_id) ?? `#${p.contact_id}` })),
        ...(r.moment_work ?? []).filter((w) => w.role === 'cité').map((w) => ({ kind: 'oeuvre' as const, id: w.oeuvre_id, label: w.Oeuvres?.Titre?.trim() || `#${w.oeuvre_id}` })),
      ],
    })
  }
  return { ok: true, steps, isAdmin: !!isAdmin }
}

/** Papers that can back a step: the work's own, and those of the people named (newest first, 50 at most). */
export async function listProvenancePapers(oeuvreId: number, contactIds: number[]): Promise<{ ok: true; papers: ProvenancePaper[] } | { error: string }> {
  if (!Number.isInteger(oeuvreId) || oeuvreId <= 0) return { error: 'not_found' }
  const supabase = await createClient()
  const db = supabase as unknown as Loose
  const people = contactIds.filter((n) => Number.isInteger(n) && n > 0).slice(0, 4)
  const or = [`oeuvre_id.eq.${oeuvreId}`, `oeuvre_ids.cs.{${oeuvreId}}`, ...people.map((c) => `contact_id.eq.${c}`)].join(',')
  const res = await db.from('document').select('id, name, doc_date').or(or).is('reading_status', null).order('doc_date', { ascending: false, nullsFirst: false }).limit(50)
  if (res.error) return { error: res.error.message }
  return { ok: true, papers: ((res.data ?? []) as { id: string; name: string; doc_date: string | null }[]).map((d) => ({ id: d.id, name: d.name, date: d.doc_date })) }
}

export type ProvenanceInput = {
  oeuvreId: number
  kind: ProvenanceKind
  happenedOn: string
  precision: DatePrecision
  circa: boolean
  fromId: number | null
  toId: number | null
  summary: string
  documentId: string | null
  /** The step this one replaces (a correction). */
  corrects?: number | null
  /** The note's links (principle 13): people typed with `@`, works with `#`. */
  citedPeople?: number[]
  citedWorks?: number[]
  /** A past sale from Pem: the price received, when known (never the catalogue price — Pem 2026-11-30). */
  price?: number | null
  /** Pem's own loan / deposit still running: its planned return (the « retour » reminder); null = no term. */
  until?: string | null
}

export async function saveProvenanceStep(input: ProvenanceInput): Promise<ProvenanceSaveResult> {
  const supabase = await createClient()
  const { data, error } = await (supabase as unknown as Loose).rpc('save_provenance_step', {
    p: {
      work: input.oeuvreId,
      kind: input.kind,
      happened_on: input.happenedOn,
      precision: input.precision,
      circa: !!input.circa,
      from: input.fromId,
      to: input.toId,
      summary: input.summary.trim().slice(0, 4000),
      document_id: input.documentId,
      corrects: input.corrects ?? null,
      cited_people: input.citedPeople ?? [],
      cited_works: input.citedWorks ?? [],
      price: input.price ?? null,
      until: input.until ?? null,
    },
  })
  if (error) return { refused: 'error', detail: error.message }
  const r = (data ?? {}) as { ok?: boolean; id?: number; state?: string; reason?: string | null; work?: ProvenanceWorkPatch; refused?: string; detail?: string; current?: number; order?: string | null; order_ref?: string | null }
  if (r.ok && typeof r.id === 'number' && r.work) {
    // The order the step opened gets the same reminders as any loan (a failure there is logged by that writer).
    if (r.order) await scheduleProvenanceOrderReminders(r.order)
    return { ok: true, id: r.id, state: r.state === 'changed' ? 'changed' : 'unchanged', reason: r.reason ?? null, work: r.work, orderRef: r.order_ref ?? null }
  }
  let currentName: string | undefined
  if (r.refused === 'chain_break' && typeof r.current === 'number') {
    // The name of today's owner / holder, for the refusal (« De » is not them).
    const c = await (supabase as unknown as Loose).from('Contact').select('ContactID, Nom, Prénom, NomInstitution').eq('ContactID', r.current).maybeSingle()
    currentName = c.data ? contactListLabel(c.data) : `#${r.current}`
  }
  return { refused: r.refused ?? 'error', detail: r.detail, currentName }
}

export type ProvenanceDeleteResult =
  | { ok: true; workBack: boolean; work: ProvenanceWorkPatch | null; ordersCancelled: string[] }
  | { refused: string; detail?: string }

/**
 * Removes a step entered by mistake (Pem 2026-11-30, « with prudence »): the door `delete_provenance_step` (admin, all
 * or nothing) takes the step and its corrections; if it moved the work, the work goes back as it was before it — only
 * when nothing changed on the work since (`work_changed_since` otherwise).
 */
export async function deleteProvenanceStep(stepId: number): Promise<ProvenanceDeleteResult> {
  if (!Number.isInteger(stepId) || stepId <= 0) return { refused: 'not_found' }
  const supabase = await createClient()
  const { data, error } = await (supabase as unknown as Loose).rpc('delete_provenance_step', { p_step: stepId })
  if (error) return { refused: 'error', detail: error.message }
  const r = (data ?? {}) as { ok?: boolean; work_back?: boolean; work?: ProvenanceWorkPatch | null; orders_cancelled?: string[]; refused?: string; detail?: string }
  if (r.ok) {
    const cancelled = (r.orders_cancelled ?? []).filter((x): x is string => typeof x === 'string')
    if (cancelled.length) await closeProvenanceOrderReminders(cancelled)
    return { ok: true, workBack: !!r.work_back, work: r.work ?? null, ordersCancelled: cancelled }
  }
  return { refused: r.refused ?? 'error', detail: r.detail }
}

/**
 * Works sold by a provenance step from Pem (« Vente », de Pem): Revenus counts them at the price typed in the step, never
 * at the catalogue price, and in the step's year (Pem 2026-11-30). Team; RLS decides.
 */
export async function listStepSales(): Promise<{ ok: true; sales: { oeuvreId: number; on: string }[] } | { error: string }> {
  const supabase = await createClient()
  const db = supabase as unknown as Loose
  const res = await db
    .from('moment')
    .select('happened_on, moment_work(*), moment_person!inner(contact_id, role)')
    .eq('kind', 'provenance_vente')
    .is('replaced_by', null)
    .eq('moment_person.contact_id', 13)
    .eq('moment_person.role', 'de')
    .limit(2000)
  if (res.error) return { error: res.error.message }
  const sales: { oeuvreId: number; on: string }[] = []
  for (const m of (res.data ?? []) as { happened_on: string; moment_work: { oeuvre_id: number; role?: string | null }[] }[]) {
    const own = (m.moment_work ?? []).find((w) => !w.role)
    if (own) sales.push({ oeuvreId: own.oeuvre_id, on: m.happened_on })
  }
  return { ok: true, sales }
}
