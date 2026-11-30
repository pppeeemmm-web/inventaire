// Overview catalogue counts (TODO 18 « pipeline pulse on the server », 2026-11-16). One function used on
// both sides: the server read (`app/atelier/overview-stats-actions.ts`) counts the whole catalogue so the
// Overview is right from first paint; the Overview counts its loaded rows once the full catalogue is in
// (live after edits). The « Santé des données » gaps are not here: they are counted by the database
// (`lib/atelier/health-gaps.ts`, `getOverviewHealthCounts`, principle 7). Plain module: no 'use server' / 'use client'.

import { workAnchorYear } from '@/lib/dated'

/** The Oeuvres columns the counts read (subset of the catalogue row). */
export type OverviewCountRow = {
  OeuvreID: number
  Technique: number | null
  Année: string | null
  /** The year's decade / « c. » and the finish date: « made this year » counts the year a work is dated by. */
  annee_precision?: string | null
  annee_circa?: boolean | null
  production_completed_on?: string | null
  production_completed_precision?: string | null
  Prix: number | null
  statusId: number | null
  Exposable?: boolean | null
  Catalogué: boolean | null
  NeedsPhotograph?: boolean | null
}

export const OVERVIEW_COUNT_SELECT =
  'OeuvreID, Technique, "Année", annee_precision, annee_circa, production_completed_on, production_completed_precision, Prix, statusId, Exposable, "Catalogué", NeedsPhotograph'

export type OverviewCounts = {
  total: number
  byYear: number
  withPrice: number
  available: number
  exposable: number
  catalogued: number
  notCatalogued: number
  /** Photo shot but not yet validated — `addWorkImage` never clears NeedsPhotograph. */
  needsPhotoValidation: number
  totalValue: number
  /** Works per technique id (null = no technique), as [id, n] pairs. */
  byTechnique: [number | null, number][]
}

/** Same rules as the Overview always used. `year` = the calendar year counted as « made this year ». */
export function computeOverviewCounts(rows: readonly OverviewCountRow[], year: number): OverviewCounts {
  const c: OverviewCounts = {
    total: rows.length, byYear: 0, withPrice: 0, available: 0, exposable: 0, catalogued: 0, notCatalogued: 0,
    needsPhotoValidation: 0, totalValue: 0, byTechnique: [],
  }
  const tech = new Map<number | null, number>()
  for (const o of rows) {
    // One rule (Pem 2026-11-30, lib/dated.ts): « c. 2026 » counts in 2026; a decade counts in its finish year, else its
    // last year.
    if (workAnchorYear(o) === year) c.byYear++
    if (o.Prix && o.Prix > 0) { c.withPrice++; c.totalValue += o.Prix }
    if (o.statusId === 2) {
      c.available++
      if (o.Exposable) c.exposable++
    }
    if (o.NeedsPhotograph) c.needsPhotoValidation++
    if (o.Catalogué) c.catalogued++
    else c.notCatalogued++
    tech.set(o.Technique ?? null, (tech.get(o.Technique ?? null) ?? 0) + 1)
  }
  c.byTechnique = [...tech.entries()]
  return c
}
