'use server'

// Editions — the work card's « Édition » block and the order form's copy picker
// (docs/archive/design/2026-11-28/Editions.md). The database holds every rule (supabase/sql/editions.sql):
// these doors only read, write one row, and hand a refusal back as its code.

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { contactListLabel } from '@/lib/contacts/contact-display'
import { COPY_SETS, editionErrorKey, editionOf, type CopySet, type EditionInfo, type EditionKind } from '@/lib/editions'

type Supa = Awaited<ReturnType<typeof createClient>>
type Err = { error: string }

export interface EditionStockRow {
  copy_set: CopySet
  announced: number | null
  printed: number
  sold: number
  given: number
  reserved: number
  out_n: number
  studio: number
}

export interface EditionRunView {
  id: number
  run_no: number
  made_on: string | null
  prints: number
  ea: number
  hc: number
  pp: number
  bat: number
  printer_id: number | null
  printer_name: string | null
  process_id: string | null
  process_name: string | null
  note: string | null
}

export interface EditionCopyLine {
  line_id: string
  order_id: string
  order_ref: string | null
  order_kind: string
  order_status: string
  party_name: string
  /** The reseller's consignment this sale came out of. */
  parent_ref: string | null
  copy_set: CopySet
  copy_n: number | null
  copies: number
  line_status: string
}

export interface WorkEditionView {
  edition: EditionInfo | null
  /** The work is on an order already: it cannot become an edition (edition_has_orders). */
  on_orders: boolean
  stock: EditionStockRow[]
  runs: EditionRunView[]
  copies: EditionCopyLine[]
  /** « Lancement d'édition » events a run can point to. */
  events: { id: string; name: string }[]
}

async function guardTeam(): Promise<{ supabase: Supa; isAdmin: boolean } | Err> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'forbidden' }
  const { data: isAdmin } = await supabase.rpc('is_admin')
  return { supabase, isAdmin: !!isAdmin }
}

function refusal(message: string): string {
  return editionErrorKey(message) ?? message
}

function okId(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n !== 0
}

/** Everything the « Édition » block shows, asked of the database (counts from the view `edition_stock`). */
export async function fetchWorkEdition(oeuvreId: number): Promise<WorkEditionView | Err> {
  if (!okId(oeuvreId)) return { error: 'bad_field' }
  const g = await guardTeam()
  if ('error' in g) return g
  const { supabase } = g
  const { data: w, error } = await supabase.from('Oeuvres')
    .select('edition_kind, edition_size, edition_ea, edition_hc, edition_pp, edition_bat').eq('OeuvreID', oeuvreId).maybeSingle()
  if (error) return { error: error.message }
  if (!w) return { error: 'not_found' }
  const edition = editionOf(w)
  if (!edition) {
    const { count } = await supabase.from('work_order_work').select('id', { count: 'exact', head: true })
      .eq('oeuvre_id', oeuvreId).neq('line_status', 'removed')
    return { edition: null, on_orders: (count ?? 0) > 0, stock: [], runs: [], copies: [], events: [] }
  }

  const [stockRes, runRes, lineRes, eventRes] = await Promise.all([
    supabase.from('edition_stock').select('copy_set, announced, printed, sold, given, reserved, out_n, studio').eq('oeuvre_id', oeuvreId),
    supabase.from('edition_run').select('id, run_no, made_on, prints, ea, hc, pp, bat, printer_id, process_id, note').eq('oeuvre_id', oeuvreId).order('run_no'),
    supabase.from('work_order_work')
      .select('id, order_id, copy_set, copy_n, copies, line_status, work_order!work_order_work_order_id_fkey(ref, kind, status, party_id, parent_order_id)')
      .eq('oeuvre_id', oeuvreId).not('copy_set', 'is', null).neq('line_status', 'removed'),
    supabase.from('suivi_process').select('id, nom').eq('type', 'edition').order('created_at', { ascending: false }).limit(50),
  ])
  if (stockRes.error || runRes.error || lineRes.error) return { error: (stockRes.error ?? runRes.error ?? lineRes.error)!.message }

  type OrderJoin = { ref: string | null; kind: string; status: string; party_id: number; parent_order_id: string | null }
  const lines = (lineRes.data ?? []).map((l) => ({ ...l, o: l.work_order as unknown as OrderJoin | null }))
  const runs = runRes.data ?? []
  const contactIds = [...new Set([...lines.map((l) => l.o?.party_id), ...runs.map((r) => r.printer_id)].filter((n): n is number => n != null))]
  const parentIds = [...new Set(lines.map((l) => l.o?.parent_order_id).filter((s): s is string => !!s))]
  const processIds = [...new Set(runs.map((r) => r.process_id).filter((s): s is string => !!s))]
  const [contactsRes, parentsRes, processRes] = await Promise.all([
    contactIds.length ? supabase.from('Contact').select('ContactID, NomInstitution, Nom, "Prénom"').in('ContactID', contactIds) : Promise.resolve({ data: [] }),
    parentIds.length ? supabase.from('work_order').select('id, ref').in('id', parentIds) : Promise.resolve({ data: [] }),
    processIds.length ? supabase.from('suivi_process').select('id, nom').in('id', processIds) : Promise.resolve({ data: [] }),
  ])
  const nameOf = new Map((contactsRes.data ?? []).map((c) => [c.ContactID, contactListLabel(c, { fallback: `#${c.ContactID}` })]))
  const refOf = new Map((parentsRes.data ?? []).map((p) => [p.id, p.ref]))
  const processOf = new Map(((processRes.data ?? []) as { id: string; nom: string | null }[]).map((p) => [p.id, p.nom]))

  return {
    edition,
    on_orders: true,
    stock: (stockRes.data ?? []).map((r) => ({
      copy_set: r.copy_set as CopySet, announced: r.announced, printed: r.printed ?? 0, sold: r.sold ?? 0, given: r.given ?? 0,
      reserved: r.reserved ?? 0, out_n: r.out_n ?? 0, studio: r.studio ?? 0,
    })).sort((a, b) => COPY_SETS.indexOf(a.copy_set as CopySet) - COPY_SETS.indexOf(b.copy_set as CopySet)),
    runs: runs.map((r) => ({
      ...r, printer_name: r.printer_id != null ? nameOf.get(r.printer_id) ?? null : null,
      process_name: r.process_id ? processOf.get(r.process_id) ?? null : null,
    })),
    copies: lines.filter((l) => l.o).map((l) => ({
      line_id: l.id, order_id: l.order_id, order_ref: l.o!.ref, order_kind: l.o!.kind, order_status: l.o!.status,
      party_name: nameOf.get(l.o!.party_id) ?? `#${l.o!.party_id}`,
      parent_ref: l.o!.parent_order_id ? refOf.get(l.o!.parent_order_id) ?? null : null,
      copy_set: l.copy_set as CopySet, copy_n: l.copy_n, copies: l.copies, line_status: l.line_status,
    })).sort((a, b) => (a.order_status === 'cancelled' ? 1 : 0) - (b.order_status === 'cancelled' ? 1 : 0)
      || COPY_SETS.indexOf(a.copy_set as CopySet) - COPY_SETS.indexOf(b.copy_set as CopySet)
      || (a.copy_n ?? 1e9) - (b.copy_n ?? 1e9)),
    events: (eventRes.data ?? []).map((e) => ({ id: e.id, name: e.nom })),
  }
}

/**
 * Mark a work as an edition (or change what is announced, or undo it). Admin, like other direct edits of an
 * existing work. The database refuses a work already on an order, a size under what is printed, and undoing
 * an edition with runs or copies.
 */
export async function setWorkEdition(
  oeuvreId: number,
  input: { kind: EditionKind | null; size: number | null; ea: number | null; hc: number | null; pp?: number | null; bat?: number | null },
): Promise<{ ok: true; view: WorkEditionView } | Err> {
  if (!okId(oeuvreId)) return { error: 'bad_field' }
  const g = await guardTeam()
  if ('error' in g) return g
  if (!g.isAdmin) return { error: 'admin_only' }
  const kind = input.kind === 'limited' || input.kind === 'open' ? input.kind : null
  const int = (n: number | null) => (n == null || !Number.isFinite(n) ? null : Math.trunc(n))
  const size = kind === 'limited' ? int(input.size) : null
  if (kind === 'limited' && !(size && size >= 1)) return { error: 'ed_err_size' }
  const ea = kind ? int(input.ea) : null
  const hc = kind ? int(input.hc) : null
  const pp = kind ? int(input.pp ?? null) : null
  const bat = kind ? int(input.bat ?? null) : null
  if ([ea, hc, pp, bat].some((n) => n != null && n < 0) || (bat != null && bat > 1)) return { error: 'bad_field' }
  const { data: { user } } = await g.supabase.auth.getUser()
  const { error } = await g.supabase.from('Oeuvres').update({
    edition_kind: kind, edition_size: size, edition_ea: ea || null, edition_hc: hc || null, edition_pp: pp || null, edition_bat: bat || null,
    edited_at: new Date().toISOString(), edited_by: user?.id ?? null,
  }).eq('OeuvreID', oeuvreId)
  if (error) {
    const code = refusal(error.message)
    if (code === error.message) await logError('Edition update failed', error, { source: 'editions.setWorkEdition', metadata: { oeuvreId } })
    return { error: code }
  }
  const view = await fetchWorkEdition(oeuvreId)
  return 'error' in view ? view : { ok: true, view }
}

/** Add or change one run (team). Number = next one when new. Stock caps are the database's (edition_run_*). */
export async function saveEditionRun(
  oeuvreId: number,
  input: { id?: number | null; made_on: string | null; prints: number; ea: number; hc: number; pp?: number; bat?: number; printer_id: number | null; process_id: string | null; note: string | null },
): Promise<{ ok: true; view: WorkEditionView } | Err> {
  if (!okId(oeuvreId)) return { error: 'bad_field' }
  const g = await guardTeam()
  if ('error' in g) return g
  const { supabase } = g
  const n = (v: number) => (Number.isInteger(v) && v >= 0 ? v : -1)
  const prints = n(input.prints), ea = n(input.ea), hc = n(input.hc), pp = n(input.pp ?? 0), bat = n(input.bat ?? 0)
  if ([prints, ea, hc, pp, bat].some((x) => x < 0) || prints + ea + hc + pp + bat === 0) return { error: 'ed_err_run_empty' }
  if (input.made_on && !/^\d{4}-\d{2}-\d{2}$/.test(input.made_on)) return { error: 'bad_field' }
  if (input.process_id && !/^[0-9a-f-]{36}$/i.test(input.process_id)) return { error: 'bad_field' }
  const note = input.note?.trim() ? input.note.trim().slice(0, 2000) : null
  const row = { made_on: input.made_on || null, prints, ea, hc, pp, bat, printer_id: input.printer_id || null, process_id: input.process_id || null, note }

  let error: { message: string } | null
  if (input.id) {
    const res = await supabase.from('edition_run').update(row).eq('id', input.id).eq('oeuvre_id', oeuvreId).select('id')
    error = res.error
    if (!error && !res.data?.length) return { error: 'not_found' }
  } else {
    const { data: last } = await supabase.from('edition_run').select('run_no').eq('oeuvre_id', oeuvreId)
      .order('run_no', { ascending: false }).limit(1).maybeSingle()
    const res = await supabase.from('edition_run').insert({ ...row, oeuvre_id: oeuvreId, run_no: (last?.run_no ?? 0) + 1 })
    error = res.error
  }
  if (error) {
    const code = refusal(error.message)
    if (code === error.message) await logError('Edition run save failed', error, { source: 'editions.saveEditionRun', metadata: { oeuvreId } })
    return { error: code }
  }
  const view = await fetchWorkEdition(oeuvreId)
  return 'error' in view ? view : { ok: true, view }
}

/** Remove a run typed by mistake (team). Refused when copies of it are sold or out (edition_run_below_out). */
export async function deleteEditionRun(oeuvreId: number, runId: number): Promise<{ ok: true; view: WorkEditionView } | Err> {
  if (!okId(oeuvreId) || !Number.isInteger(runId)) return { error: 'bad_field' }
  const g = await guardTeam()
  if ('error' in g) return g
  const { data, error } = await g.supabase.from('edition_run').delete().eq('id', runId).eq('oeuvre_id', oeuvreId).select('id')
  if (error) return { error: refusal(error.message) }
  if (!data?.length) return { error: 'not_found' }
  const view = await fetchWorkEdition(oeuvreId)
  return 'error' in view ? view : { ok: true, view }
}

export interface EditionSource {
  order_id: string
  ref: string | null
  party_name: string
  oeuvre_id: number
  copy_set: CopySet
  /** Copies the consignment still holds of this set (its lines minus what was sold out of it). */
  held: number
}

/** Open consignments (signed / out) holding copies of these editions: where a reseller's sale comes from. */
export async function fetchEditionSources(oeuvreIds: number[]): Promise<EditionSource[]> {
  const ids = [...new Set(oeuvreIds.filter(okId))]
  if (!ids.length) return []
  const g = await guardTeam()
  if ('error' in g) return []
  const { supabase } = g
  const { data: lines } = await supabase.from('work_order_work')
    .select('order_id, oeuvre_id, copy_set, copies, work_order!work_order_work_order_id_fkey(id, ref, kind, status, party_id)')
    .in('oeuvre_id', ids).not('copy_set', 'is', null).eq('line_status', 'active')
  type O = { id: string; ref: string | null; kind: string; status: string; party_id: number }
  const custody = (lines ?? []).map((l) => ({ ...l, o: l.work_order as unknown as O | null }))
    .filter((l) => l.o && l.o.kind === 'consignment' && (l.o.status === 'signed' || l.o.status === 'out'))
  if (!custody.length) return []
  const orderIds = [...new Set(custody.map((l) => l.order_id))]
  const [{ data: children }, { data: parties }] = await Promise.all([
    supabase.from('work_order').select('id, parent_order_id, status').in('parent_order_id', orderIds).neq('status', 'cancelled'),
    supabase.from('Contact').select('ContactID, NomInstitution, Nom, "Prénom"').in('ContactID', [...new Set(custody.map((l) => l.o!.party_id))]),
  ])
  const childIds = (children ?? []).map((c) => c.id)
  const { data: childLines } = childIds.length
    ? await supabase.from('work_order_work').select('order_id, oeuvre_id, copy_set, copies').in('order_id', childIds).in('line_status', ['active', 'sold', 'given'])
    : { data: [] as { order_id: string; oeuvre_id: number; copy_set: string | null; copies: number }[] }
  const parentOf = new Map((children ?? []).map((c) => [c.id, c.parent_order_id]))
  const nameOf = new Map((parties ?? []).map((c) => [c.ContactID, contactListLabel(c, { fallback: `#${c.ContactID}` })]))
  const key = (o: string, w: number, s: string | null) => `${o}|${w}|${s}`
  const held = new Map<string, { src: (typeof custody)[number]; n: number }>()
  for (const l of custody) {
    const k = key(l.order_id, l.oeuvre_id, l.copy_set)
    const cur = held.get(k)
    held.set(k, { src: l, n: (cur?.n ?? 0) + l.copies })
  }
  for (const c of childLines ?? []) {
    const k = key(parentOf.get(c.order_id) ?? '', c.oeuvre_id, c.copy_set)
    const cur = held.get(k)
    if (cur) cur.n -= c.copies
  }
  return [...held.values()].filter((h) => h.n > 0).map(({ src, n }) => ({
    order_id: src.order_id, ref: src.o!.ref, party_name: nameOf.get(src.o!.party_id) ?? `#${src.o!.party_id}`,
    oeuvre_id: src.oeuvre_id, copy_set: src.copy_set as CopySet, held: n,
  }))
}

/**
 * Copies in the studio per edition and set (view `edition_stock`), for the order form's hint, with the numbers
 * already taken across the whole edition (all runs): numbered copies sold, given or reserved on a sale / gift not
 * cancelled, or out on an open deposit / loan / Confié — the lines rule 1 counts (editions.sql, ord_err_copy_busy).
 * A hint only: the database still refuses a taken number.
 */
export async function fetchEditionStudio(oeuvreIds: number[]): Promise<{ oeuvre_id: number; copy_set: CopySet; studio: number; printed: number; taken: number[] }[]> {
  const ids = [...new Set(oeuvreIds.filter(okId))]
  if (!ids.length) return []
  const g = await guardTeam()
  if ('error' in g) return []
  const [{ data }, { data: numbered }] = await Promise.all([
    g.supabase.from('edition_stock').select('oeuvre_id, copy_set, studio, printed').in('oeuvre_id', ids),
    g.supabase.from('work_order_work')
      .select('oeuvre_id, copy_set, copy_n, line_status, work_order!work_order_work_order_id_fkey(kind, status)')
      .in('oeuvre_id', ids).not('copy_n', 'is', null).in('line_status', ['active', 'sold', 'given']),
  ])
  type O = { kind: string; status: string }
  const taken = new Map<string, number[]>()
  for (const l of numbered ?? []) {
    const o = l.work_order as unknown as O | null
    if (!o || l.copy_n == null) continue
    const busy = (o.kind === 'sale' || o.kind === 'gift') ? o.status !== 'cancelled'
      : l.line_status === 'active' && o.status !== 'closed' && o.status !== 'cancelled'
    if (!busy) continue
    const k = `${l.oeuvre_id}|${l.copy_set}`
    taken.set(k, [...(taken.get(k) ?? []), l.copy_n])
  }
  return (data ?? []).filter((r) => r.oeuvre_id != null).map((r) => ({
    oeuvre_id: r.oeuvre_id as number, copy_set: r.copy_set as CopySet, studio: r.studio ?? 0, printed: r.printed ?? 0,
    taken: [...new Set(taken.get(`${r.oeuvre_id}|${r.copy_set}`) ?? [])].sort((a, b) => a - b),
  }))
}

/** Which of these works are editions, and what each announces — for pickers whose works come without it (the Pipeline's new process). */
export async function fetchEditionsOf(oeuvreIds: number[]): Promise<{ oeuvre_id: number; edition: EditionInfo }[]> {
  const ids = [...new Set(oeuvreIds.filter(okId))]
  if (!ids.length) return []
  const g = await guardTeam()
  if ('error' in g) return []
  const { data } = await g.supabase.from('Oeuvres')
    .select('OeuvreID, edition_kind, edition_size, edition_ea, edition_hc, edition_pp, edition_bat')
    .in('OeuvreID', ids).not('edition_kind', 'is', null)
  return (data ?? []).flatMap((w) => { const ed = editionOf(w); return ed ? [{ oeuvre_id: w.OeuvreID, edition: ed }] : [] })
}
