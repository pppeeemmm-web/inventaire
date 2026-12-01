/** Book cover reader — the reading the PC robot proposes for the book form (docs/archive/design/2026-12-01/BookCover.scope.md).
 *  Pure: shared by the server door (`readBookCover` reshapes what the job row holds, never trusting it) and the form.
 *  No 'server-only', no copy of any screen text. */

/** The only key a cover photo may have (`document_cover_key_ck`, ai_job_cover.sql, scripts/ai-agent/cover.mjs). */
export const COVER_KEY_RE = /^covers\/[0-9a-f-]{36}\.avif$/

export type CoverReading = {
  title: string | null
  subtitle: string | null
  authors: string[]
  publisher: string | null
  /** Four digits. */
  year: string | null
  /** 10 or 13 digits (the last of 10 may be X). */
  isbn: string | null
}

const clip = (v: unknown, n: number): string | null => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, n) : null)

/** A job's `result` → the reading, keeping only the known keys (`log`, `text`, `model` and anything else are dropped), strings trimmed and capped. */
export function shapeCoverReading(result: unknown): CoverReading {
  const o = result && typeof result === 'object' ? (result as Record<string, unknown>) : {}
  const authors = (Array.isArray(o.authors) ? o.authors : [])
    .map((a) => clip(a, 120))
    .filter((a): a is string => !!a)
    .slice(0, 4)
  const isbnRaw = String(o.isbn ?? '').replace(/[\s-]/g, '').toUpperCase()
  const year = /^\d{4}$/.test(String(o.year ?? '').trim()) ? String(o.year).trim() : null
  return {
    title: clip(o.title, 300),
    subtitle: clip(o.subtitle, 300),
    authors,
    publisher: clip(o.publisher, 160),
    year,
    isbn: /^(\d{13}|\d{9}[\dX])$/.test(isbnRaw) ? isbnRaw : null,
  }
}

/** Nothing readable: no title and no author (a year or a publisher alone does not make a book). */
export const isUnreadable = (r: CoverReading): boolean => !r.title && r.authors.length === 0

/** « Title — subtitle » for the Titre field. */
export const coverTitle = (r: CoverReading): string => [r.title, r.subtitle].filter(Boolean).join(' — ').slice(0, 300)

/**
 * The Notes lines: « Éditeur · année · ISBN » (what is printed, empty parts left out) and, when the cover names several authors,
 * the ones after the first on a second line (`otherAuthorsLabel`, e.g. « Autres auteurs »). Empty string when there is nothing to say.
 */
export function coverNotes(r: CoverReading, otherAuthorsLabel: string): string {
  const line1 = [r.publisher, r.year, r.isbn ? `ISBN ${r.isbn}` : null].filter(Boolean).join(' · ')
  const line2 = r.authors.length > 1 ? `${otherAuthorsLabel} : ${r.authors.slice(1).join(', ')}` : ''
  return [line1, line2].filter(Boolean).join('\n').slice(0, 2000)
}
