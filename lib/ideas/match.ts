// Finding an idea by typing (Kaizen #81, Pem 2026-12-01: « search with typing in the search bar, fuzzy »): ONE matcher for
// the `#` picker (searchLinkTargets) and the idea choice of « Relier » / the entry form (IdeaCombobox). Pure (a node test
// beside it). Accent- and case-insensitive; every typed word must be found, anywhere in the title.

export const IDEA_QUERY_MAX = 60

/** Accents off, lower case, curly quote = straight quote, one space between words. */
export function foldIdeaText(s: string | null | undefined): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The words typed (folded, apostrophes split words: « l'oblique » finds « oblique »), capped. */
export function ideaQueryWords(query: string | null | undefined): string[] {
  return foldIdeaText(String(query ?? '').slice(0, IDEA_QUERY_MAX))
    .split(/[\s'’-]+/)
    .filter(Boolean)
}

/** Every typed word is somewhere in the title. An empty query matches everything. */
export function matchIdeaTitle(title: string | null | undefined, query: string | null | undefined): boolean {
  const words = ideaQueryWords(query)
  if (!words.length) return true
  const hay = foldIdeaText(title)
  return words.every((w) => hay.includes(w))
}

/** Matches first, those whose title starts with the first typed word before the others, then A → Z (French, numbers by value). */
export function rankIdeas<T extends { titre?: string | null; title?: string | null; label?: string | null }>(items: T[], query: string | null | undefined): T[] {
  const words = ideaQueryWords(query)
  const titleOf = (x: T) => x.titre ?? x.title ?? x.label ?? ''
  const hit = items.filter((x) => matchIdeaTitle(titleOf(x), query))
  const starts = (x: T) => (words.length > 0 && foldIdeaText(titleOf(x)).startsWith(words[0]) ? 0 : 1)
  return hit.sort((a, b) => starts(a) - starts(b) || titleOf(a).localeCompare(titleOf(b), 'fr', { sensitivity: 'base', numeric: true }))
}
