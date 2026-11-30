'use server'

// « n dates c. à préciser » (CircaAndProvenance.md §3.4, §6.5): the dates marked « c. » or held to a decade, in every
// home, read from the view `date_guesses` (supabase/sql/circa_dates.sql). The count is asked of the database
// (principle 7); the list comes in pages (principle 5). Read only; team guard; each table's RLS applies (the view is
// security_invoker). The 641 works with no year are not here: they are the « Année » gap of the same card.

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'

export type DateGuessHome = 'work' | 'creation_step' | 'condition' | 'person' | 'moment' | 'journal' | 'stock' | 'paper'

export type DateGuess = {
  home: DateGuessHome
  recordId: string
  workId: number | null
  field: string
  on: string
  precision: string
  circa: boolean
  label: string | null
  /** A moment held to more than a day is not on a Journal day page (day moments only): it opens on the page of its
   *  first person (the person timeline shows every precision), else its first work's card. */
  personId?: number | null
}

const PAGE = 50

async function team() {
  const supabase = await createClient()
  const { data: isTeam } = await supabase.rpc('is_team')
  return isTeam ? supabase : null
}

/** How many dates are still to firm up. null = not answered (the line shows « … »). */
export async function getDateGuessCount(): Promise<number | null> {
  const supabase = await team()
  if (!supabase) return null
  const { count, error } = await supabase.from('date_guesses').select('record_id', { count: 'exact', head: true })
  if (error) {
    await logError('getDateGuessCount failed', error, { source: 'getDateGuessCount' })
    return null
  }
  return count ?? 0
}

/** One page of the list, grouped by home then oldest date first. `offset` = rows already shown. */
export async function listDateGuesses(offset = 0): Promise<{ ok: true; rows: DateGuess[]; more: boolean } | { error: string }> {
  const supabase = await team()
  if (!supabase) return { error: 'forbidden' }
  const from = Math.max(0, Math.floor(Number(offset) || 0))
  const { data, error } = await supabase
    .from('date_guesses')
    .select('home, record_id, work_id, field, on_date, precision, circa, label')
    .order('home', { ascending: true })
    .order('on_date', { ascending: true })
    .order('record_id', { ascending: true })
    .range(from, from + PAGE)
  if (error) {
    await logError('listDateGuesses failed', error, { source: 'listDateGuesses' })
    return { error: error.message }
  }
  const rows = (data ?? []).map((r) => ({
    home: r.home as DateGuessHome,
    recordId: String(r.record_id),
    workId: r.work_id ?? null,
    field: String(r.field ?? ''),
    on: String(r.on_date ?? ''),
    precision: String(r.precision ?? 'day'),
    circa: !!r.circa,
    label: r.label ?? null,
  }))
  const page: DateGuess[] = rows.slice(0, PAGE)
  // A provenance step (provenance_step.sql) is a moment about one work, corrected on that work's card: give it its
  // work, and its work's title when the step has no note.
  const steps = new Set<string>()
  const momentIds = page.filter((r) => r.home === 'moment').map((r) => Number(r.recordId)).filter((n) => Number.isFinite(n))
  if (momentIds.length) {
    const loose = supabase as unknown as { from: (t: string) => LooseQuery }
    const { data: stepRows, error: stepErr } = await loose
      .from('moment')
      .select('id, kind, moment_work(*, Oeuvres(Titre))')
      .in('id', momentIds)
      .like('kind', 'provenance\\_%')
    if (stepErr) {
      await logError('listDateGuesses steps failed', stepErr, { source: 'listDateGuesses' })
      return { error: stepErr.message }
    }
    for (const s of (stepRows ?? []) as { id: number; moment_work: { oeuvre_id: number; role?: string | null; Oeuvres: { Titre: string | null } | null }[] }[]) {
      const w = (s.moment_work ?? []).find((x) => !x.role) // the step's own work, not one named in its note
      if (!w) continue
      const r = page.find((x) => x.home === 'moment' && x.recordId === String(s.id))
      if (!r) continue
      steps.add(r.recordId)
      r.workId = w.oeuvre_id
      r.personId = null
      if (!r.label) r.label = w.Oeuvres?.Titre?.trim() || `#${w.oeuvre_id}`
    }
  }
  // Other moments held to less than a day: their person (else their work) is where they are corrected.
  const loose = page.filter((r) => r.home === 'moment' && r.precision !== 'day' && !steps.has(r.recordId)).map((r) => Number(r.recordId))
  if (loose.length) {
    const [mp, mw] = await Promise.all([
      supabase.from('moment_person').select('moment_id, contact_id').in('moment_id', loose).order('contact_id'),
      supabase.from('moment_work').select('moment_id, oeuvre_id').in('moment_id', loose).order('oeuvre_id'),
    ])
    if (mp.error || mw.error) await logError('listDateGuesses moment links failed', mp.error ?? mw.error, { source: 'listDateGuesses' })
    for (const r of page) {
      if (r.home !== 'moment' || r.precision === 'day' || steps.has(r.recordId)) continue
      const id = Number(r.recordId)
      r.personId = (mp.data ?? []).find((x) => x.moment_id === id)?.contact_id ?? null
      if (r.workId == null) r.workId = (mw.data ?? []).find((x) => x.moment_id === id)?.oeuvre_id ?? null
    }
  }
  return { ok: true, rows: page, more: rows.length > PAGE }
}

type LooseQuery = any
