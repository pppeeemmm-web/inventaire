// « Santé des données » — what each gap means, written once as a database filter (principle 7: counts are asked of
// the database). Read by the Overview's health counts (`getOverviewHealthCounts`) and by the « Compléter » pass
// (`/atelier/complete`), so the number on the card and the works the pass brings are the same set.
// Rules unchanged from the Overview's loaded-list count (checked against SQL 2026-11-28: dims 356, year 554,
// title 877, technique 64, support 72, photo 1, address 2, place 0): an empty text counts as missing, « 0 » does not.
// Plain module: no 'use server' / 'use client'.

export type HealthGap = 'photo' | 'dims' | 'loc' | 'address' | 'tech' | 'support' | 'year' | 'title'

export const HEALTH_GAPS: readonly HealthGap[] = ['photo', 'dims', 'loc', 'address', 'tech', 'support', 'year', 'title']

/** The gaps typed in the « Compléter » pass. A photo is taken, a place is chosen on its own screen: those keep theirs. */
export type CompleteField = Extract<HealthGap, 'dims' | 'tech' | 'support' | 'year' | 'title'>
export const COMPLETE_FIELDS: readonly CompleteField[] = ['year', 'dims', 'tech', 'support', 'title']
export const isCompleteField = (v: unknown): v is CompleteField => typeof v === 'string' && (COMPLETE_FIELDS as readonly string[]).includes(v)

/** The PostgREST filter methods the gaps use (any `Oeuvres` select builder has them). Kept loose on purpose: the
 *  builder's own generic type is too deep to thread through (TS2589); the caller's builder type comes back as is. */
type Filterable = {
  is(column: string, value: null): Filterable
  or(filters: string): Filterable
  not(column: string, operator: string, value: unknown): Filterable
  neq(column: string, value: unknown): Filterable
}

/** Narrow an `Oeuvres` query to the works missing `gap` (the caller adds `deleted_at is null`). */
export function whereGap<Q>(query: Q, gap: HealthGap): Q {
  const q = query as unknown as Filterable
  const out = ((): Filterable => {
    switch (gap) {
      case 'photo': return q.or('txtImageNameLink.is.null,txtImageNameLink.eq.""')
      case 'dims': return q.or('Hauteur.is.null,Hauteur.eq."",Largeur.is.null,Largeur.eq.""')
      case 'loc': return q.or('LocalisationID.is.null,LocalisationID.eq.0')
      case 'address': return q.not('LocalisationID', 'is', null).neq('LocalisationID', 0).is('place_id', null)
      case 'tech': return q.is('Technique', null)
      case 'support': return q.is('Support', null)
      case 'year': return q.is('Année', null)
      case 'title': return q.or('Titre.is.null,Titre.match."^[[:space:]]*$"')
    }
  })()
  return out as unknown as Q
}
