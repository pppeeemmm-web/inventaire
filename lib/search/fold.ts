// Search matching shared by the Atelier ⌘K bar and the phone menu search (Pem 02/12: « traqua » must find the
// person and the work). Plain letters, no AI: accents and case ignored, every word typed must appear (any order,
// partial words), and — only when nothing matches — a one-letter spelling slip is forgiven.

/** Lowercase, accents and ligatures folded, anything but letters/digits turned into one space. */
export function foldSearch(s: string | null | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** The words of a typed query, folded. */
export function searchTokens(query: string): string[] {
  const f = foldSearch(query)
  return f ? f.split(' ') : []
}

/** Every typed word is a part of the text, in any order (« gerard tra » finds « Traquandi Gérard »). */
export function matchesAllTokens(text: string | null | undefined, tokens: string[]): boolean {
  if (!tokens.length) return false
  const f = foldSearch(text)
  return tokens.every((t) => f.includes(t))
}

function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]
}

/**
 * Spelling tolerance, a fallback for when nothing matched exactly: each typed word (4+ letters) is, or begins,
 * a word of the text up to one slip (« tracandi » → « Traquandi »; two slips from 8 letters).
 */
export function fuzzyMatchesAllTokens(text: string | null | undefined, tokens: string[]): boolean {
  if (!tokens.length) return false
  const words = foldSearch(text).split(' ').filter(Boolean)
  return tokens.every((t) => {
    if (words.some((w) => w.includes(t))) return true
    if (t.length < 4) return false
    const tol = t.length >= 8 ? 2 : 1
    return words.some((w) => distance(t, w, tol) <= tol || distance(t, w.slice(0, t.length), tol) <= tol)
  })
}

/**
 * A database ILIKE pattern for one folded word that still finds accented letters: each vowel (and c, n, y) becomes
 * `_`, so « gerard » → `%g_r_rd%` matches « Gérard ». It is wider than the word — the rows are then checked with
 * `matchesAllTokens`. `%`, `_`, `\` can't appear: foldSearch keeps letters and digits only.
 */
export function accentTolerantPattern(token: string): string | null {
  // Not narrowed by the database (the exact check still applies): short words (they match everything), ligature
  // folds (« oe » is one letter in « Œuvre »), and letters that are not plain a–z / digits (š, ø, ß …).
  if (token.length < 3 || /oe|ae/.test(token) || /[^a-z0-9]/.test(token)) return null
  return `%${token.replace(/[aeiouycn]/g, '_')}%`
}
