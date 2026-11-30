'use server'

// Periods + source per work (owner 2026-11-02). Team reads and writes (RLS, like themes). A work's
// period is automatic from its day / year unless `work_period_override` has a row for it.
// A3 (2026-11-14): periods carry dates (`start_on` / `end_on`), and each work may have the place it
// was made (`work_place` → `place`). Pem 2026-11-14: a period's place is every work's place unless the
// work has its own (read, never written — `effectivePlace`); places carry an address (`place.address`).
// Pem 2026-11-14: the single place became the « Création » history — dated lines, each with a place
// (`work_creation_step`, supabase/sql/work_creation_steps.sql); `work_place` is no longer read.

import { createClient } from '@/lib/supabase/server'
import { PEM_CONTACT_ID } from '@/lib/data'
import { lookupGeocode } from '@/lib/geocode-nominatim'
import { logError } from '@/lib/error-reporter/server'
import { CREATION_KINDS, placeFitsDate, sortSteps, type CreationKind, type CreationStep, type DatePrecision, type PeriodChoice, type PeriodSourceData, type Place, type WorkPeriod, type WorkSource } from '@/lib/work-periods'

type Err = { error: string }
type Supa = Awaited<ReturnType<typeof createClient>>

const PAGE = 1000
const MAX_NAME = 120
const MIN_YEAR = 1900
const MAX_YEAR = 2200
const PERIOD_COLS = 'id, name, start_year, end_year, start_on, end_on, default_place_id'
const PLACE_COLS = 'id, name, address, town, country, latitude, longitude'
const STEP_COLS = 'id, oeuvre_id, on_date, date_precision, date_circa, kind, place_id, note, work_session_id'
const MAX_STEP_NOTE = 500

type PlaceValidity = { id: number; valid_from: string | null; valid_to: string | null }

/**
 * Place from / to dates (R3 « place vs date », active studios; `supabase/sql/active_studios.sql`, live 2026-11-29).
 * A failed read no-ops the rule (null). Not in the generated types yet, hence the cast.
 */
async function placeValidity(supabase: Supa, id?: number): Promise<PlaceValidity[] | null> {
  let q = supabase.from('place').select('id, valid_from, valid_to' as 'id')
  if (id != null) q = q.eq('id', id)
  const { data, error } = await q
  if (error) return null
  return (data ?? []) as unknown as PlaceValidity[]
}

async function signedIn(supabase: Supa): Promise<boolean> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return !!user
}

export async function loadPeriodSourceData(): Promise<PeriodSourceData | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  const [pRes, sRes, oRes, plRes, validity] = await Promise.all([
    supabase.from('work_period').select(PERIOD_COLS).order('start_on'),
    supabase.from('work_source').select('id, name').order('name'),
    supabase.from('work_period_override').select('oeuvre_id, period_id').limit(20_000),
    // Creation places only (Places phase B: every address is a place now): not archived, not a room / box.
    supabase.from('place').select(`${PLACE_COLS}, kind`).is('archived_at', null).not('kind', 'in', '(zone,furniture,container)').order('name'),
    placeValidity(supabase),
  ])
  if (pRes.error) return { error: pRes.error.message }
  if (plRes.error) return { error: plRes.error.message }
  // …and not a person's address: an `address` place ever linked to someone (Pem's Principal included), or any place
  // someone other than Pem is linked to now. Creation places (studio, motif, the towns Pem worked in) stay.
  const { data: links, error: linkErr } = await supabase.from('contact_place').select('place_id, contact_id, until')
  if (linkErr) return { error: linkErr.message }
  const linkedEver = new Set((links ?? []).map((l) => l.place_id))
  const othersPlaces = new Set((links ?? []).filter((l) => l.contact_id !== PEM_CONTACT_ID && l.until == null).map((l) => l.place_id))
  const isPersonAddress = (p: { id: number; kind: string | null }) =>
    othersPlaces.has(p.id) || (p.kind === 'address' && linkedEver.has(p.id))
  if (sRes.error) return { error: sRes.error.message }
  if (oRes.error) return { error: oRes.error.message }
  const overrides: Record<number, number | null> = {}
  for (const r of oRes.data ?? []) overrides[r.oeuvre_id] = r.period_id
  const sourcesByWork: Record<number, number[]> = {}
  const sourceNotes: Record<number, Record<number, string>> = {}
  // Links can pass PostgREST's 1000-row page: read them page by page.
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('work_source_link')
      .select('oeuvre_id, source_id, note')
      .order('oeuvre_id')
      .order('source_id')
      .range(from, from + PAGE - 1)
    if (error) return { error: error.message }
    for (const r of data ?? []) {
      ;(sourcesByWork[r.oeuvre_id] ??= []).push(r.source_id)
      if (r.note?.trim()) (sourceNotes[r.oeuvre_id] ??= {})[r.source_id] = r.note
    }
    if (!data || data.length < PAGE) break
  }
  const creation: Record<number, CreationStep[]> = {}
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('work_creation_step')
      .select(STEP_COLS)
      .order('id')
      .range(from, from + PAGE - 1)
    if (error) return { error: error.message }
    for (const r of (data ?? []) as CreationStep[]) (creation[r.oeuvre_id] ??= []).push(r)
    if (!data || data.length < PAGE) break
  }
  for (const k of Object.keys(creation)) creation[Number(k)] = sortSteps(creation[Number(k)])
  return {
    periods: (pRes.data ?? []) as WorkPeriod[],
    sources: (sRes.data ?? []) as WorkSource[],
    overrides,
    sourcesByWork,
    sourceNotes,
    // `kind` kept: the pickers list studios in use first (sortPlaces, ActiveStudios.md).
    places: ((plRes.data ?? []) as (Place & { kind: string | null })[]).filter((p) => !isPersonAddress(p)).map((p) => {
      const v = validity?.find((x) => x.id === p.id)
      return v ? { ...p, valid_from: v.valid_from, valid_to: v.valid_to } : p
    }),
    creation,
  }
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

function cleanDay(v: unknown): string | null {
  if (typeof v !== 'string' || !ISO_DAY.test(v)) return null
  const y = Number(v.slice(0, 4))
  if (y < MIN_YEAR || y > MAX_YEAR) return null
  const d = new Date(`${v}T12:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v
}

export type PeriodInput = { id?: number; name: string; start_on: string; end_on: string | null; default_place_id: number | null }

export async function savePeriod(input: PeriodInput): Promise<{ ok: true; period: WorkPeriod } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  const name = (input.name ?? '').trim().slice(0, MAX_NAME)
  if (!name) return { error: 'name' }
  const start = cleanDay(input.start_on)
  if (start == null) return { error: 'start_year' }
  const end = input.end_on == null || input.end_on === '' ? null : cleanDay(input.end_on)
  if (input.end_on && end == null) return { error: 'end_year' }
  if (end != null && end < start) return { error: 'end_before_start' }
  const place = input.default_place_id
  if (place != null && !(Number.isInteger(place) && place > 0)) return { error: 'bad_place' }
  // The years follow the dates (DB trigger); they are sent too so the row type stays complete.
  const values = {
    name,
    start_on: start,
    end_on: end,
    start_year: Number(start.slice(0, 4)),
    end_year: end ? Number(end.slice(0, 4)) : null,
    default_place_id: place,
  }
  const q =
    input.id != null
      ? supabase.from('work_period').update(values).eq('id', input.id)
      : supabase.from('work_period').insert(values)
  const { data, error } = await q.select(PERIOD_COLS).single()
  if (error || !data) return { error: error?.message ?? 'save' }
  return { ok: true, period: data as WorkPeriod }
}

/** Deleting a period also drops overrides pointing at it (cascade): those works go back to automatic. */
export async function deletePeriod(id: number): Promise<{ ok: true } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  const { error } = await supabase.from('work_period').delete().eq('id', id)
  if (error) return { error: error.message }
  return { ok: true }
}

export async function saveSource(input: { id?: number; name: string }): Promise<{ ok: true; source: WorkSource } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  const name = (input.name ?? '').trim().slice(0, MAX_NAME)
  if (!name) return { error: 'name' }
  const q =
    input.id != null
      ? supabase.from('work_source').update({ name }).eq('id', input.id)
      : supabase.from('work_source').insert({ name })
  const { data, error } = await q.select('id, name').single()
  if (error || !data) return { error: error?.code === '23505' ? 'duplicate' : (error?.message ?? 'save') }
  return { ok: true, source: data as WorkSource }
}

/** Deleting a source value removes it from every work (cascade). */
export async function deleteSource(id: number): Promise<{ ok: true } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  const { error } = await supabase.from('work_source').delete().eq('id', id)
  if (error) return { error: error.message }
  return { ok: true }
}

export async function setWorkPeriod(oeuvreId: number, choice: PeriodChoice): Promise<{ ok: true } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  if (!Number.isInteger(oeuvreId) || oeuvreId <= 0) return { error: 'bad_work' }
  if (choice === 'auto') {
    const { error } = await supabase.from('work_period_override').delete().eq('oeuvre_id', oeuvreId)
    if (error) return { error: error.message }
    return { ok: true }
  }
  const period_id = choice === 'none' ? null : choice
  if (period_id != null && !Number.isInteger(period_id)) return { error: 'bad_period' }
  const { error } = await supabase
    .from('work_period_override')
    .upsert({ oeuvre_id: oeuvreId, period_id, set_at: new Date().toISOString() }, { onConflict: 'oeuvre_id' })
  if (error) return { error: error.message }
  return { ok: true }
}

/** Replace a work's sources with `sourceIds`. */
export async function setWorkSources(oeuvreId: number, sourceIds: number[]): Promise<{ ok: true } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  if (!Number.isInteger(oeuvreId) || oeuvreId <= 0) return { error: 'bad_work' }
  const ids = [...new Set(sourceIds.filter((x) => Number.isInteger(x) && x > 0))]
  const { error: delErr } = await supabase
    .from('work_source_link')
    .delete()
    .eq('oeuvre_id', oeuvreId)
    .not('source_id', 'in', `(${ids.length ? ids.join(',') : '0'})`)
  if (delErr) return { error: delErr.message }
  if (ids.length) {
    const { error } = await supabase
      .from('work_source_link')
      .upsert(ids.map((source_id) => ({ oeuvre_id: oeuvreId, source_id })), { onConflict: 'oeuvre_id,source_id', ignoreDuplicates: true })
    if (error) {
      await logError('setWorkSources insert failed', error, { source: 'periods.setWorkSources', metadata: { oeuvreId } })
      return { error: error.message }
    }
  }
  return { ok: true }
}

const MAX_NOTE = 300

/** The short line for one source on one work (the link must exist: the source is ticked). */
export async function setWorkSourceNote(
  oeuvreId: number,
  sourceId: number,
  note: string,
): Promise<{ ok: true; note: string | null } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  if (!Number.isInteger(oeuvreId) || oeuvreId <= 0 || !Number.isInteger(sourceId) || sourceId <= 0) return { error: 'bad_work' }
  const value = (note ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE) || null
  const { data, error } = await supabase
    .from('work_source_link')
    .update({ note: value })
    .eq('oeuvre_id', oeuvreId)
    .eq('source_id', sourceId)
    .select('oeuvre_id')
  if (error) {
    await logError('setWorkSourceNote failed', error, { source: 'periods.setWorkSourceNote', metadata: { oeuvreId, sourceId } })
    return { error: error.message }
  }
  if (!data?.length) return { error: 'not_linked' }
  return { ok: true, note: value }
}

/** Inventory bulk action: give one source to every selected work (existing links and notes kept). */
export async function addSourceToWorks(sourceId: number, oeuvreIds: number[]): Promise<{ ok: true; added: number[] } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  if (!Number.isInteger(sourceId) || sourceId <= 0) return { error: 'bad_source' }
  const ids = [...new Set(oeuvreIds.filter((x) => Number.isInteger(x) && x > 0))]
  if (!ids.length) return { ok: true, added: [] }
  for (let i = 0; i < ids.length; i += PAGE) {
    const chunk = ids.slice(i, i + PAGE)
    const { error } = await supabase
      .from('work_source_link')
      .upsert(chunk.map((oeuvre_id) => ({ oeuvre_id, source_id: sourceId })), { onConflict: 'oeuvre_id,source_id', ignoreDuplicates: true })
    if (error) {
      await logError('addSourceToWorks failed', error, { source: 'periods.addSourceToWorks', metadata: { sourceId, n: ids.length } })
      return { error: error.message }
    }
  }
  return { ok: true, added: ids }
}

// ── Places (A3) ──────────────────────────────────────────────────────────────

export type PlaceInput = {
  id?: number
  name: string
  address?: string | null
  town?: string | null
  country?: string | null
  latitude?: number | null
  longitude?: number | null
}

const short = (v: string | null | undefined) => (v ?? '').trim().slice(0, MAX_NAME) || null

/** A person's address (kind `address` linked to someone): edited from their card, never from the creation places. */
async function isLinkedAddress(supabase: Supa, id: number): Promise<boolean | Err> {
  const { data, error } = await supabase.from('place').select('kind').eq('id', id).maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'not_found' }
  if (data.kind !== 'address') return false
  const { count, error: cErr } = await supabase.from('contact_place').select('id', { count: 'exact', head: true }).eq('place_id', id)
  if (cErr) return { error: cErr.message }
  return (count ?? 0) > 0
}

export async function savePlace(input: PlaceInput): Promise<{ ok: true; place: Place } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  if (input.id != null) {
    const linked = await isLinkedAddress(supabase, input.id)
    if (linked !== false) return linked === true ? { error: 'place_is_an_address' } : linked
  }
  const name = short(input.name)
  if (!name) return { error: 'name' }
  const lat = input.latitude ?? null
  const lon = input.longitude ?? null
  if ((lat == null) !== (lon == null)) return { error: 'coords' }
  if (lat != null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) return { error: 'coords' }
  if (lon != null && (!Number.isFinite(lon) || lon < -180 || lon > 180)) return { error: 'coords' }
  const values = { name, address: (input.address ?? '').trim().slice(0, 300) || null, town: short(input.town), country: short(input.country), latitude: lat, longitude: lon }
  const q =
    input.id != null
      ? supabase.from('place').update(values).eq('id', input.id)
      : supabase.from('place').insert(values)
  // kind + dates too: callers swap this row into the shared store, which sorts studios first and runs R3 on the dates.
  const { data, error } = await q.select(`${PLACE_COLS}, kind, valid_from, valid_to` as typeof PLACE_COLS).single()
  if (error || !data) return { error: error?.code === '23505' ? 'duplicate' : (error?.message ?? 'save') }
  return { ok: true, place: data as Place }
}

/**
 * Coordinates for a place from its address / town / country (OpenStreetMap Nominatim, the lookup the
 * Atelier map already uses). Only when someone asks — the address leaves the app for that search.
 */
export async function findPlaceCoords(input: { address?: string | null; town?: string | null; country?: string | null }): Promise<{ ok: true; latitude: number; longitude: number } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  const where = [input.address, input.town].map((v) => (v ?? '').trim()).filter(Boolean).join(', ')
  const country = (input.country ?? '').trim()
  if (!where && !country) return { error: 'empty' }
  const hit = await lookupGeocode(where, country)
  if (!hit) return { error: 'not_found' }
  return { ok: true, latitude: Math.round(hit.lat * 1e5) / 1e5, longitude: Math.round(hit.lng * 1e5) / 1e5 }
}

/**
 * « Supprimer » a creation place: a place is never deleted (Places.md §4 rule 5). It is archived (gone from the lists)
 * and taken off the creation steps and the periods that suggested it — what the old delete did through its foreign
 * keys. The database refuses while works or other places are inside it.
 */
export async function deletePlace(id: number): Promise<{ ok: true } | Err> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const linked = await isLinkedAddress(supabase, id)
  if (linked !== false) return linked === true ? { error: 'place_is_an_address' } : linked
  // A place someone is linked to (Pem's Atelier included) is not archived from the creation places.
  const { count: live, error: liveErr } = await supabase.from('contact_place').select('id', { count: 'exact', head: true })
    .eq('place_id', id).is('until', null)
  if (liveErr) return { error: liveErr.message }
  if ((live ?? 0) > 0) return { error: 'place_is_an_address' }
  const { data: archived, error } = await supabase.from('place')
    .update({ archived_at: new Date().toISOString(), archived_by: user.id })
    .eq('id', id).is('archived_at', null).select('id')
  if (error) return { error: error.message }
  if (!archived?.length) return { error: 'not_found' }
  const [steps, periods] = await Promise.all([
    supabase.from('work_creation_step').update({ place_id: null }).eq('place_id', id),
    supabase.from('work_period').update({ default_place_id: null }).eq('default_place_id', id),
  ])
  const stepErr = steps.error ?? periods.error
  if (stepErr) return { error: stepErr.message }
  return { ok: true }
}

export type SessionLocation = { sessionId: string; day: string | null; latitude: number; longitude: number }

/**
 * Where the phone was when a field session held this work (`work_session.payload.field_context`,
 * captured since 3.1.6), earliest session first — the one closest to when the work was made. Read
 * only; the card turns it into a place suggestion (`nearestPlace`), never a write.
 */
export async function fetchWorkSessionLocations(
  oeuvreId: number,
): Promise<{ ok: true; locations: SessionLocation[] } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  if (!(Number.isInteger(oeuvreId) && oeuvreId > 0)) return { error: 'bad_work' }
  const { data, error } = await supabase
    .from('work_session')
    .select('id, created_at, day:payload->>session_day, lat:payload->field_context->latitude, lon:payload->field_context->longitude')
    .contains('payload', { items: [{ oeuvre_id: oeuvreId }] })
    .order('created_at')
    .limit(50)
  if (error) return { error: error.message }
  const locations: SessionLocation[] = []
  for (const r of (data ?? []) as { id: string; created_at: string; day: string | null; lat: unknown; lon: unknown }[]) {
    if (typeof r.lat !== 'number' || typeof r.lon !== 'number') continue
    locations.push({ sessionId: r.id, day: r.day ?? r.created_at.slice(0, 10), latitude: r.lat, longitude: r.lon })
  }
  return { ok: true, locations }
}

export type CreationStepInput = {
  id?: number
  oeuvre_id: number
  on_date: string | null
  date_precision: DatePrecision | null
  /** « c. » on the line's date (lib/dated.ts). */
  date_circa?: boolean
  kind: CreationKind
  place_id: number | null
  note: string | null
  work_session_id?: string | null
}

const PRECISIONS: DatePrecision[] = ['decade', 'year', 'month', 'day']

/** Add or edit one line of a work's « Création » history. */
export async function saveCreationStep(input: CreationStepInput): Promise<{ ok: true; step: CreationStep } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  if (!(Number.isInteger(input.oeuvre_id) && input.oeuvre_id > 0)) return { error: 'bad_work' }
  if (!CREATION_KINDS.includes(input.kind)) return { error: 'bad_kind' }
  const on = input.on_date == null || input.on_date === '' ? null : cleanDay(input.on_date)
  if (input.on_date && on == null) return { error: 'bad_date' }
  const precision = on == null ? null : input.date_precision
  if (on != null && (precision == null || !PRECISIONS.includes(precision))) return { error: 'bad_date' }
  if (precision === 'year' && !on!.endsWith('-01-01')) return { error: 'bad_date' }
  if (precision === 'month' && !on!.endsWith('-01')) return { error: 'bad_date' }
  if (precision === 'decade' && !(on!.endsWith('-01-01') && Number(on!.slice(0, 4)) % 10 === 0)) return { error: 'bad_date' }
  const place = input.place_id
  if (place != null && !(Number.isInteger(place) && place > 0)) return { error: 'bad_place' }
  const note = (input.note ?? '').trim().slice(0, MAX_STEP_NOTE) || null
  if (on == null && place == null && note == null) return { error: 'empty' }
  if (place != null && on != null) {
    const v = (await placeValidity(supabase, place))?.[0]
    if (v && !placeFitsDate(v, on, precision)) return { error: 'place_date' }
  }
  const values = { on_date: on, date_precision: precision, date_circa: on != null && !!input.date_circa, kind: input.kind, place_id: place, note }
  const q =
    input.id != null
      ? supabase.from('work_creation_step').update(values).eq('id', input.id).eq('oeuvre_id', input.oeuvre_id)
      : supabase
          .from('work_creation_step')
          .insert({ ...values, oeuvre_id: input.oeuvre_id, work_session_id: input.work_session_id ?? null })
  const { data, error } = await q.select(STEP_COLS).single()
  if (error) {
    await logError('saveCreationStep failed', error, { source: 'periods.saveCreationStep', metadata: { oeuvreId: input.oeuvre_id } })
    return { error: error.message }
  }
  return { ok: true, step: data as CreationStep }
}

export async function deleteCreationStep(id: number): Promise<{ ok: true } | Err> {
  const supabase = await createClient()
  if (!(await signedIn(supabase))) return { error: 'auth' }
  if (!(Number.isInteger(id) && id > 0)) return { error: 'bad_step' }
  const { error } = await supabase.from('work_creation_step').delete().eq('id', id)
  if (error) {
    await logError('deleteCreationStep failed', error, { source: 'periods.deleteCreationStep', metadata: { id } })
    return { error: error.message }
  }
  return { ok: true }
}
