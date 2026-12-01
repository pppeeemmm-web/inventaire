'use server'

// Active studios (docs/archive/design/2026-11-29/ActiveStudios.md). Admin only (Pem 2026-11-28 « only I can decide »): every
// export checks the signed-in user and is_admin() first (principle 4); the rule itself is held by the database
// (`make_studio` / `set_place_active` / trigger `trg_place_studio_admin`, supabase/sql/active_studios.sql).
// Phone and desk call the same doors (principle 10).
import type { SupabaseClient } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter'

// The doors and the date columns are not in the generated types until `gen:types` runs after the SQL is live.
type Loose = SupabaseClient<any, any, any>

export type StudioErr =
  | 'auth' | 'forbidden' | 'db' | 'not_address' | 'already_studio' | 'bad_name' | 'bad_code' | 'code_taken'
  | 'bad_range' | 'period_needs_start' | 'bad_period_name' | 'not_found' | 'not_studio'
type Err = { error: StudioErr; detail?: string }

export type StudioRow = { id: number; name: string; kind: string; parent_id: number | null; code: string | null; valid_from: string | null; valid_to: string | null }
export type StudioPeriod = { id: number; name: string; start_on: string; end_on: string | null; default_place_id: number }

const REFUSALS = new Set<StudioErr>(['forbidden', 'not_address', 'already_studio', 'bad_name', 'bad_code', 'code_taken', 'bad_range', 'period_needs_start', 'bad_period_name', 'not_found', 'not_studio'])
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

async function guardAdmin(): Promise<{ sb: Loose } | Err> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (!isAdmin) return { error: 'forbidden' }
  return { sb: supabase as unknown as Loose }
}

function day(v: unknown): string | null | 'bad' {
  if (v == null || v === '') return null
  if (typeof v !== 'string' || !ISO_DAY.test(v)) return 'bad'
  const d = new Date(`${v}T12:00:00Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? 'bad' : v
}

function refusal(r: Record<string, unknown>): Err | null {
  const code = r?.refused
  if (typeof code !== 'string') return null
  return { error: REFUSALS.has(code as StudioErr) ? (code as StudioErr) : 'db', detail: typeof r.studio_name === 'string' ? r.studio_name : undefined }
}

/** The live studio inside an address (the address card shows « Atelier : … » instead of the button). Admin only. */
export async function studioOfAddress(addressId: number): Promise<{ studio: { id: number; name: string } | null } | Err> {
  const g = await guardAdmin()
  if ('error' in g) return g
  if (!(Number.isInteger(addressId) && addressId > 0)) return { error: 'not_address' }
  const { data, error } = await g.sb.from('place').select('id, name').eq('parent_id', addressId).eq('kind', 'studio')
    .is('archived_at', null).order('id').limit(1).maybeSingle()
  if (error) { void logError('studios: studioOfAddress', error); return { error: 'db' } }
  return { studio: (data as { id: number; name: string } | null) ?? null }
}

/** « En faire un atelier »: a studio inside the address, its dates, and (if named) a period pointing at it — all or nothing. */
export async function makeStudio(input: {
  addressId: number; name: string; code?: string | null; from?: string | null; until?: string | null; periodName?: string | null
}): Promise<{ ok: true; studio: StudioRow; period: StudioPeriod | null } | Err> {
  const g = await guardAdmin()
  if ('error' in g) return g
  const from = day(input.from)
  const until = day(input.until)
  if (from === 'bad' || until === 'bad') return { error: 'bad_range' }
  const { data, error } = await g.sb.rpc('make_studio', {
    p_address_id: input.addressId,
    p_name: typeof input.name === 'string' ? input.name : '',
    p_code: input.code?.trim() || null,
    p_from: from,
    p_until: until,
    p_period_name: input.periodName?.trim() || null,
  })
  if (error) { void logError('studios: make_studio', error, { source: 'studios.makeStudio', metadata: { addressId: input.addressId } }); return { error: 'db' } }
  const r = (data ?? {}) as Record<string, unknown>
  const refused = refusal(r)
  if (refused) return refused
  if (!r.studio) return { error: 'db' }
  return { ok: true, studio: r.studio as StudioRow, period: (r.period as StudioPeriod | null) ?? null }
}

/** A studio's in-use dates (null = open-ended). « unchanged » when they were already these. */
export async function setPlaceActive(id: number, fromRaw: string | null, untilRaw: string | null): Promise<{ ok: true; place: StudioRow } | { unchanged: true } | Err> {
  const g = await guardAdmin()
  if ('error' in g) return g
  const from = day(fromRaw)
  const until = day(untilRaw)
  if (from === 'bad' || until === 'bad') return { error: 'bad_range' }
  const { data, error } = await g.sb.rpc('set_place_active', { p_id: id, p_from: from, p_until: until })
  if (error) { void logError('studios: set_place_active', error, { source: 'studios.setPlaceActive', metadata: { id } }); return { error: 'db' } }
  const r = (data ?? {}) as Record<string, unknown>
  const refused = refusal(r)
  if (refused) return refused
  if (r.unchanged === true) return { unchanged: true }
  if (!r.place) return { error: 'db' }
  return { ok: true, place: r.place as StudioRow }
}
