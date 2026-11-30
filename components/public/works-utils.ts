// Shared types and pure helpers for /works views (carousel + grid).

import { formatAnnee } from '@/lib/dated'
import type { ThemeWork, WorksLayout } from '@/lib/portfolio-config-types'
import type { CollectionHeadingSource } from '@/lib/collection-display'
export {
  collectionDisplayHeading,
  collectionHasVisibleText,
  collectionIntroPlain,
  collectionTextEnabled,
  collectionDescriptionHtml,
  type CollectionHeadingSource,
} from '@/lib/collection-display'

export interface Work {
  OeuvreID: number
  Titre: string | null
  Annee: string | null
  /** 'decade' = « années 1990 »; « c. » = a guessed year — shown as typed (CircaAndProvenance.md §6.4). */
  AnneePrecision?: string | null
  AnneeCirca?: boolean
  Hauteur: string | null
  Largeur: string | null
  txtImageNameLink: string | null
  themes: string[]
  isRound: boolean
  /** `Oeuvres.Support` id + its Atelier label — caption medium via `publicWorkMedium`. */
  supportId?: number | null
  supportLabel?: string | null
  /** An edition (multiple): its run size and whether the studio has none left (read with the service role on the page). */
  edition?: { kind: 'limited' | 'open'; size: number | null; ea: number | null; soldOut: boolean } | null
}

export interface Collection {
  id: string
  title_fr: string
  title_en: string
  intro_fr?: string
  intro_en?: string
  description_fr: string
  description_en: string
  theme?: string | null
  is_active: boolean
  heading_source?: CollectionHeadingSource
  show_text?: boolean
  manual_work_order?: number[]
}

export interface WorksMode {
  id: string
  label_fr: string
  label_en: string
  layout: WorksLayout
  collections: Collection[]
  outro_fr: string
  outro_en: string
  bevel_px?: number
  bevel_profile?: 'smooth' | 'hard'
  light_temp_k?: number
  light_direction_deg?: number
  light_intensity_pct?: number
  light_circadian?: boolean
  cast_shadow_enabled?: boolean
  cast_shadow_distance_px?: number
  cast_shadow_blur_px?: number
  /** Mobile layout override. `'auto'` = table-driven; explicit value pins. Default `'auto'`. */
  mobile_fallback?: WorksLayout | 'auto'
  /** R2 key for the map background image (flat backdrop behind placed works). */
  forest_panorama_r2_key?: string
  /** Default width for newly placed works, as % of scene width. Default 16. */
  forest_panorama_pin_size?: number
  /** R2 key for the looping interior video (motion_interior layout). */
  motion_interior_r2_key?: string
}

/**
 * Manual placement of a work on the map layout. x/y are percentages (0–100)
 * of the scene box from top-left. Flat composition — no cylinder projection.
 */
export type ForestPin = {
  work_id: number
  x: number        // lng — horizontal % (0–100)
  y: number        // lat — vertical % (0–100)
  z: number        // stacking order (higher paints in front)
  size: number     // work width as % of the 16:9 stage width; height follows natural aspect ratio
  rotation: number // Y-axis rotation in degrees (−180…180)
  label: string | null
}

/** Named entities the RichEditor / pasted text produce (anything else is left as-is). */
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  laquo: '«', raquo: '»', hellip: '…', ndash: '–', mdash: '—',
  eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', acirc: 'â',
  ccedil: 'ç', ocirc: 'ô', ucirc: 'û', ugrave: 'ù', icirc: 'î',
  iuml: 'ï', euml: 'ë', oelig: 'œ', Eacute: 'É', Agrave: 'À',
}

/** Decode HTML entities in already-tag-stripped text (no DOM; runs on the server too). */
export function decodeHtmlEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X'
        ? parseInt(body.slice(2), 16)
        : parseInt(body.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
    }
    return NAMED_ENTITIES[body] ?? match
  })
}

/** Strip RichEditor HTML for plain-text labels (grid intro, carousel chapter line), entities decoded. */
export function richTextToPlain(html: string): string {
  if (!html) return ''
  return decodeHtmlEntities(html.replace(/<[^>]*>/gi, ' ')).replace(/\s+/g, ' ').trim()
}

// ── Theme matching ───────────────────────────────────────────────────────

export function normalizeTheme(s: string | null | undefined): string {
  if (!s) return ''
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

/** Case- and accent-insensitive exact theme name match (atelier stores catalogue theme names). */
export function workMatchesCollectionTheme(
  workThemes: string[],
  collectionTheme: string | null | undefined,
): boolean {
  if (!collectionTheme?.trim()) return true
  const sMatch = normalizeTheme(collectionTheme)
  return workThemes.some((th) => normalizeTheme(th) === sMatch)
}

export type ThemeNameRecord = { id: number; name: string }

/**
 * Resolve a portfolio collection's theme label to one catalogue theme row.
 * Uses the same normalization as public /works matching; prefers an exact name match when ambiguous.
 */
export function resolveThemeByName(
  themes: ReadonlyArray<ThemeNameRecord>,
  label: string | null | undefined,
): ThemeNameRecord | null {
  if (!label?.trim()) return null
  const want = normalizeTheme(label)
  const matches = themes.filter((t) => normalizeTheme(t.name) === want)
  if (matches.length === 0) return null
  const exact = matches.find((t) => t.name === label)
  if (exact) return exact
  return matches.slice().sort((a, b) => a.id - b.id)[0]!
}

export type CollectionThemeSource = {
  theme?: string | null
  title_fr?: string | null
  title_en?: string | null
}

/**
 * Map portfolio collection theme label → catalogue `theme.name`.
 * Falls back to collection title when JSON still has a stale selection label.
 */
export function canonicalCollectionTheme(
  col: CollectionThemeSource,
  catalogueThemes: ReadonlyArray<ThemeNameRecord>,
): string | null {
  const fromAssigned = col.theme?.trim() || null
  const resolvedAssigned = resolveThemeByName(catalogueThemes, fromAssigned)
  if (resolvedAssigned) return resolvedAssigned.name
  const fromTitle = col.title_fr?.trim() || col.title_en?.trim() || null
  const resolvedTitle = resolveThemeByName(catalogueThemes, fromTitle)
  if (resolvedTitle) return resolvedTitle.name
  return fromAssigned
}

/**
 * Œuvres linked in oeuvre_theme for the resolved theme id (atelier Site / Portfolio editors).
 * Does not use fuzzy multi-theme matching — only junction membership for that theme id.
 */
export function themeWorksForCollectionLabel(
  label: string | null | undefined,
  themes: ReadonlyArray<ThemeNameRecord>,
  themePrivateWorks: Readonly<Record<number, number[]>>,
  oeuvreById: ReadonlyMap<number, ThemeWork>,
): ThemeWork[] {
  const theme = resolveThemeByName(themes, label)
  if (!theme) return []
  const ids = themePrivateWorks[theme.id] ?? []
  const out: ThemeWork[] = []
  for (const id of ids) {
    const w = oeuvreById.get(id)
    if (w) out.push(w)
  }
  return out
}

// ── Work ordering ────────────────────────────────────────────────────────

/** Manual order first, then theme-matched residuals. Only works with images. */
export function worksForCollection(col: Collection, works: Work[]): Work[] {
  const seenHere = new Set<number>()
  const orderIds = col.manual_work_order ?? []
  const byId = new Map(works.map(w => [w.OeuvreID, w]))

  if (orderIds.length > 0) {
    const out: Work[] = []
    for (const id of orderIds) {
      const w = byId.get(id)
      if (!w?.txtImageNameLink) continue
      if (!workMatchesCollectionTheme(w.themes, col.theme)) continue
      if (seenHere.has(w.OeuvreID)) continue
      seenHere.add(w.OeuvreID)
      out.push(w)
    }
    for (const w of works) {
      if (!w.txtImageNameLink) continue
      if (seenHere.has(w.OeuvreID)) continue
      if (!workMatchesCollectionTheme(w.themes, col.theme)) continue
      seenHere.add(w.OeuvreID)
      out.push(w)
    }
    return out
  }
  return works.filter(w => {
    if (!w.txtImageNameLink) return false
    if (!workMatchesCollectionTheme(w.themes, col.theme)) return false
    if (seenHere.has(w.OeuvreID)) return false
    seenHere.add(w.OeuvreID)
    return true
  })
}

/** The year a visitor reads: « 1999 », « c. 1999 », « années 1990 » / « 1990s » — the shared formatter (lib/dated.ts). */
export function publicYear(w: Pick<Work, 'Annee' | 'AnneePrecision' | 'AnneeCirca'>, lang: string): string {
  return formatAnnee(w.Annee, w.AnneePrecision, w.AnneeCirca, lang === 'en' ? 'en-GB' : 'fr-FR')
}
