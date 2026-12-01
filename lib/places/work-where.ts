/**
 * « Where is this work » — one rule for every screen that shows a work's place (docs/archive/design/2026-11-28/WorksInBoxes.md §2).
 *
 * A work points at a place (`Oeuvres.place_id`). Usually that is one of its holder's addresses (`contact_place_lines`).
 * A work stored in a studio box points at a zone / furniture / box of the studio tree, which is never an address:
 *   1. the holder's own line for the place (or for its building) → that line, no path;
 *   2. else walk up the studio tree until a place the holder has a line for → that line + the path walked
 *      (« Coin broyage › MRS-1-3 », a place's code shown when it has one);
 *   3. else (a studio not linked to the holder) → the studio's own name / town / coordinates + the path below it.
 * `home_place_id` set → `outOf` = the box it was taken out of (« sorti de … », work card only — Pem 2026-11-28).
 */
/** The few columns of a holder's address line (`contact_place_lines`) this rule reads. */
export type WhereLine = {
  contact_id: number
  place_id?: number | null
  building_id?: number | null
  label?: string | null
  complement?: string | null
  ville?: string | null
  pays?: string | null
}

/** A place of the studio tree (studio, zone, furniture, container), loaded once with the shell's post-paint bundle. */
export type StudioPlace = {
  id: number
  parent_id: number | null
  name: string
  code: string | null
  kind: string
  town: string | null
  country: string | null
  latitude: number | null
  longitude: number | null
  archived_at?: string | null
}

export type WhereWork = {
  LocalisationID?: number | null
  place_id?: number | null
  home_place_id?: number | null
}

export type WherePlace = { id: number; name: string; code: string | null }

export type WorkWhere = {
  /** The holder's address line the place is in (rules 1–2); absent for rule 3 or no place. */
  line?: WhereLine
  /** Rule 3: the studio standing in for an address. */
  studio?: StudioPlace
  /** Places inside the line / studio, top first (empty when the place is the line itself). */
  path: WherePlace[]
  town: string | null
  country: string | null
  latitude: number | null
  longitude: number | null
  /** The box the work was taken out of (home_place_id). */
  outOf: WherePlace | null
}

export type WhereIndex = {
  /** `holder:place_id` and `holder:building_id` → line (place match wins). */
  lines: Map<string, WhereLine>
  places: Map<number, StudioPlace>
}

export function buildWhereIndex(addresses: readonly WhereLine[], studioPlaces: readonly StudioPlace[]): WhereIndex {
  const lines = new Map<string, WhereLine>()
  for (const a of addresses) {
    if (a.place_id != null && !lines.has(`${a.contact_id}:${a.place_id}`)) lines.set(`${a.contact_id}:${a.place_id}`, a)
  }
  for (const a of addresses) {
    if (a.building_id != null && !lines.has(`${a.contact_id}:${a.building_id}`)) lines.set(`${a.contact_id}:${a.building_id}`, a)
  }
  return { lines, places: new Map(studioPlaces.map((p) => [p.id, p])) }
}

const asPlace = (p: StudioPlace): WherePlace => ({ id: p.id, name: p.name, code: p.code })

export function whereOf(work: WhereWork, idx: WhereIndex): WorkWhere {
  const holder = work.LocalisationID
  const placeId = work.place_id
  const home = work.home_place_id != null ? idx.places.get(work.home_place_id) : undefined
  const outOf = home ? asPlace(home) : null
  const none: WorkWhere = { path: [], town: null, country: null, latitude: null, longitude: null, outOf }
  if (placeId == null) return none

  const lineFor = (id: number) => (holder != null ? idx.lines.get(`${holder}:${id}`) : undefined)
  const fromLine = (line: WhereLine, path: WherePlace[], studio?: StudioPlace): WorkWhere => ({
    line,
    path,
    town: line.ville ?? studio?.town ?? null,
    country: line.pays ?? studio?.country ?? null,
    latitude: studio?.latitude ?? null,
    longitude: studio?.longitude ?? null,
    outOf,
  })

  // 1. The holder's own line.
  const own = lineFor(placeId)
  if (own) return fromLine(own, [], idx.places.get(placeId))

  // 2–3. Walk up the studio tree.
  const path: WherePlace[] = []
  let studio: StudioPlace | undefined
  let cur = idx.places.get(placeId)
  if (!cur) return none
  for (let depth = 0; cur && depth < 20; depth++) {
    const line = lineFor(cur.id)
    if (line) return fromLine(line, path, studio ?? (cur.kind === 'studio' ? cur : undefined))
    if (cur.kind === 'studio') {
      studio = cur
      // The studio's own building may be one of the holder's addresses (Marseille Atelier sits in « Principal »).
      const up = cur.parent_id != null ? lineFor(cur.parent_id) : undefined
      if (up) return fromLine(up, [asPlace(cur), ...path], cur)
      break
    }
    path.unshift(asPlace(cur))
    cur = cur.parent_id != null ? idx.places.get(cur.parent_id) : undefined
  }
  if (!studio) return none
  return {
    studio,
    path,
    town: studio.town,
    country: studio.country,
    latitude: studio.latitude,
    longitude: studio.longitude,
    outOf,
  }
}

/** A place inside a line: its code when it has one, else its name. */
export const wherePlaceName = (p: WherePlace): string => p.code || p.name

/** « Atelier › Coin broyage › MRS-1-3 » — the head is the line's own text (each screen has its own), else the studio's name. */
export function whereText(w: WorkWhere, lineText: (line: WhereLine) => string): string {
  const head = w.line ? lineText(w.line) : w.studio ? w.studio.name : ''
  // Places on the way by name, the last one (the label stuck on it) by its code: « Coin broyage › MRS-1-3 ».
  const path = w.path.map((p, i) => (i === w.path.length - 1 ? wherePlaceName(p) : p.name))
  return [head, ...path].filter(Boolean).join(' › ')
}

/** Columns of `place` read for the studio tree. */
export const STUDIO_PLACE_COLS = 'id, parent_id, name, code, kind, town, country, latitude, longitude, archived_at'
export const STUDIO_PLACE_KINDS = ['studio', 'zone', 'furniture', 'container'] as const
