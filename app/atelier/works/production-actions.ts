'use server'

// Production start / end set by hand (start: owner 2026-11-03; end + partial dates: TODO 3–4,
// 2026-11-14). A date is a year, a month or a day ("2021", "06/2024", "22/08/2026"), stored like
// "Année" with a precision column (supabase/sql/oeuvres_production_precision.sql). Becoming Prêt
// (catalogued + photo validated) writes the end as today (trigger, reference/work-rules rule 8). Admin only, like other direct edits to an existing work;
// the trigger refuses an end before the start.

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { asPrecision, type DatePrecision, type Dated } from '@/lib/dated'

/** `annee*`: the work's year after the save — the database fills an empty « Année » from the end (a decade end gives
 *  the decade and its « c. », oeuvre_production_span), so the card and the list row take it without a reload. */
type Result =
  | { ok: true; on: string | null; precision: DatePrecision | null; circa: boolean; annee: string | null; annee_precision: 'decade' | null; annee_circa: boolean }
  | { error: string }

/** The date comes from the shared box (components/shared/DatedInput.tsx): stored day + precision + « c. ». */
export async function setProductionDate(oeuvreId: number, which: 'start' | 'end', input: Dated): Promise<Result> {
  if (!Number.isInteger(oeuvreId) || oeuvreId <= 0) return { error: 'oeuvre_id' }
  if (which !== 'start' && which !== 'end') return { error: 'date' }
  const on = input?.on && /^\d{4}-\d{2}-\d{2}$/.test(input.on) ? input.on : null
  if (input?.on && !on) return { error: 'date' }
  const p = on ? asPrecision(input.precision) ?? 'day' : null
  // A full day keeps a null precision, like every date the trigger writes. The CHECKs hold the decade / year shape.
  const precision = p === 'day' ? null : p
  const circa = !!input?.circa && !!on

  const supabase = await createClient()
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (!isAdmin) return { error: 'admin_only' }

  const patch =
    which === 'start'
      ? { production_started_on: on, production_started_precision: precision, production_started_circa: circa }
      : { production_completed_on: on, production_completed_precision: precision, production_completed_circa: circa }
  const { data, error } = await supabase.from('Oeuvres').update(patch).eq('OeuvreID', oeuvreId).select('"Année", annee_precision, annee_circa')
  if (error) {
    if (error.message.includes('before production_started_on')) return { error: 'start_after_end' }
    await logError('Production date update failed', error, { source: 'production.setProductionDate', metadata: { oeuvreId, which } })
    return { error: error.message }
  }
  // Nothing updated (row gone, or refused by RLS): never « ok ».
  const row = (data ?? [])[0] as { Année: string | null; annee_precision: string | null; annee_circa: boolean | null } | undefined
  if (!row) return { error: 'not_found' }
  revalidatePath('/atelier')
  return {
    ok: true, on, precision: p, circa,
    annee: row.Année, annee_precision: row.annee_precision === 'decade' ? 'decade' : null, annee_circa: !!row.annee_circa,
  }
}

type OriginSaved = {
  production_origin: 'new' | 'found' | null
  production_started_on: string | null
  production_started_precision: DatePrecision | null
  production_started_circa: boolean
  Année: string | null
  /** null = year; 'decade' = « années 1990 » (the card's year box follows it). */
  annee_precision: 'decade' | 'year' | null
  annee_circa: boolean
  statusId: number | null
  LocalisationID: number | null
  place_id: number | null
  /** « sorti de … »: cleared by the database when the stage rule moves the work (works_in_boxes.sql rule B). */
  home_place_id: number | null
  Catalogué: boolean
  NeedsPhotograph: boolean
  production_completed_on: string | null
  production_completed_precision: DatePrecision | null
  production_completed_circa: boolean
  edited_at: string | null
}

/** « Ancienne — retrouvée » answers (FoundWorkFlow.md, Pem 2026-11-27): the year when known — a year or a decade,
 * « c. » allowed, from the shared date box (CircaAndProvenance.md §6) — « Terminée ? » required. */
export type FoundAnswers = { finished: boolean; year: Dated | null }

/** The found year as stored: a year (1 Jan) or a decade (YYY0-01-01), never after this year. A typed month or day
 * reads as its year. null = no year; 'bad' = refused. */
function foundYearOf(d: Dated | null | undefined, parisYear: number): { on: string; precision: 'year' | 'decade'; circa: boolean } | null | 'bad' {
  if (d == null || d.on == null) return null
  const m = /^(\d{4})-\d{2}-\d{2}$/.exec(d.on)
  const p = asPrecision(d.precision)
  if (!m || !p) return 'bad'
  const y = Number(m[1])
  if (p === 'decade') {
    const dec = Math.floor(y / 10) * 10
    return dec >= 1000 && dec <= parisYear ? { on: `${dec}-01-01`, precision: 'decade', circa: !!d.circa } : 'bad'
  }
  return y >= 1000 && y <= parisYear ? { on: `${y}-01-01`, precision: 'year', circa: !!d.circa } : 'bad'
}

// « Nouvelle / Ancienne — retrouvée » on an existing work (TODO: « Retrouvée » on a work). Admin only, like the
// dates. « Retrouvée » means the start is unknown, so the start that came with « Nouvelle » (set automatically at
// creation) is cleared; a start on a work that was not « Nouvelle » stays. Returns what was saved.
// With `found` (FoundWorkFlow.md): the year goes to « Année »; « Terminée ? Oui » ends production that year
// (precision year, never today) and catalogues the work when it has a photo (rule 2: no photo → it stays
// « En production », `needsPhoto` tells the screen to say « Ajoutez une photo pour la cataloguer »); « Non » leaves
// the stage as it is. The Historique line is written by the database (oeuvre_history, found_work_history_line.sql).
export async function setProductionOrigin(
  oeuvreId: number,
  origin: 'new' | 'found',
  found?: FoundAnswers,
): Promise<{ ok: true; saved: OriginSaved; needsPhoto?: true } | { error: string }> {
  if (!Number.isInteger(oeuvreId) || oeuvreId <= 0) return { error: 'oeuvre_id' }
  if (origin !== 'new' && origin !== 'found') return { error: 'origin' }
  const parisYear = Number(new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }).slice(0, 4))
  const fy = found ? foundYearOf(found.year, parisYear) : null
  if (found && (typeof found.finished !== 'boolean' || fy === 'bad')) return { error: 'year' }
  const foundYear = fy === 'bad' ? null : fy

  const supabase = await createClient()
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (!isAdmin) return { error: 'admin_only' }

  // The stage moves the status and Pem's place (database triggers): returned so the card and the list follow.
  const cols = 'production_origin, production_started_on, production_started_precision, production_started_circa, "Année", annee_precision, annee_circa, "Catalogué", "NeedsPhotograph", production_completed_on, production_completed_precision, production_completed_circa, edited_at, "statusId", "LocalisationID", place_id, home_place_id'
  const { data: cur, error: readErr } = await supabase.from('Oeuvres').select(cols).eq('OeuvreID', oeuvreId).is('deleted_at', null).maybeSingle()
  if (readErr) return { error: readErr.message }
  if (!cur) return { error: 'not_found' }

  const patch: Record<string, unknown> = { production_origin: origin }
  if (origin === 'found' && cur.production_origin === 'new') {
    patch.production_started_on = null
    patch.production_started_precision = null
    patch.production_started_circa = false
  }
  let needsPhoto = false
  if (origin === 'found' && found) {
    // A full date already there (1999-10-31) is kept when its year is the one given (its « c. » follows the answer);
    // an empty or other year, or a decade, is set.
    if (foundYear) {
      const curAnnee = String(cur['Année'] ?? '')
      const sameYear = foundYear.precision === 'year' && cur.annee_precision !== 'decade' && curAnnee.slice(0, 4) === foundYear.on.slice(0, 4)
      const sameDecade = foundYear.precision === 'decade' && cur.annee_precision === 'decade' && curAnnee.slice(0, 10) === foundYear.on
      if (!sameYear && !sameDecade) {
        patch['Année'] = foundYear.on
        patch.annee_precision = foundYear.precision === 'decade' ? 'decade' : null
        patch.annee_circa = foundYear.circa
      } else if (!!cur.annee_circa !== foundYear.circa) patch.annee_circa = foundYear.circa
    }
    if (found.finished) {
      if (foundYear) {
        patch.production_completed_on = foundYear.on
        patch.production_completed_precision = foundYear.precision
        patch.production_completed_circa = foundYear.circa
      }
      if (!cur['Catalogué']) {
        const { count, error: imgErr } = await supabase.from('tblImage').select('ImageID', { count: 'exact', head: true }).eq('OeuvreID', oeuvreId)
        if (imgErr) return { error: imgErr.message }
        if ((count ?? 0) > 0) {
          patch['Catalogué'] = true
          patch['NeedsPhotograph'] = true
        } else needsPhoto = true
      }
    }
  }
  const { data, error } = await supabase.from('Oeuvres').update(patch).eq('OeuvreID', oeuvreId).is('deleted_at', null).select(cols)
  if (error) {
    await logError('Production origin update failed', error, { source: 'production.setProductionOrigin', metadata: { oeuvreId, origin, found } })
    return { error: error.message }
  }
  // Nothing updated (row gone, or refused by RLS): never « ok ».
  if (!data?.length) return { error: 'not_found' }
  const row = data[0] as Omit<OriginSaved, 'Catalogué' | 'NeedsPhotograph' | 'annee_precision' | 'annee_circa'> & {
    Catalogué: boolean | null; NeedsPhotograph: boolean | null; annee_precision: string | null; annee_circa: boolean | null
  }
  const saved: OriginSaved = {
    ...row,
    annee_precision: row.annee_precision === 'decade' ? 'decade' : null,
    annee_circa: !!row.annee_circa,
    Catalogué: !!row.Catalogué,
    NeedsPhotograph: !!row.NeedsPhotograph,
  }
  return needsPhoto ? { ok: true, saved, needsPhoto: true } : { ok: true, saved }
}
