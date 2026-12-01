/** Bibliothèque: other people's books are Vault papers (`document`) with a reading status. No table of their own
 *  (docs/archive/design/2026-11-30/ReadingList.md). Shared by the screens, the doors and the Vault guards — no 'server-only'. */

export const READING_STATUSES = ['a_trouver', 'a_lire', 'en_cours', 'lu', 'laisse'] as const
export type ReadingStatus = (typeof READING_STATUSES)[number]

/** `document.kind` values a reading may carry (SQL check `document_reading_kind_ck`). */
export const READING_KINDS = ['livre', 'magazine', 'article', 'pdf', 'site', 'audio'] as const
export type ReadingKind = (typeof READING_KINDS)[number]

export const ACQUISITIONS = ['neuf', 'occasion', 'emprunt'] as const
export type Acquisition = (typeof ACQUISITIONS)[number]

/** The Vault folder every book lives in (locked there: renamed / moved / emptied only through the book door). */
export const BOOK_FOLDER = 'Bibliothèque'

export const isReadingKind = (k: string | null | undefined): k is ReadingKind => !!k && (READING_KINDS as readonly string[]).includes(k)
export const isReadingStatus = (s: string | null | undefined): s is ReadingStatus => !!s && (READING_STATUSES as readonly string[]).includes(s)
export const isAcquisition = (s: string | null | undefined): s is Acquisition => !!s && (ACQUISITIONS as readonly string[]).includes(s)

/** Columns every book read asks for. */
export const BOOK_COLUMNS =
  'id, name, kind, reading_status, read_on, read_on_precision, read_on_circa, acquisition, local_location, external_url, notes, contact_id, concept_id, oeuvre_id, oeuvre_ids, expense_id, cover_key, created_at' as const

/** A book as the screens read it (author resolved to a name). */
export type Book = {
  id: string
  title: string
  kind: ReadingKind
  status: ReadingStatus
  readOn: string | null
  readOnPrecision: string | null
  readOnCirca: boolean
  acquisition: Acquisition | null
  place: string | null
  url: string | null
  notes: string | null
  authorId: number | null
  authorName: string | null
  conceptId: string | null
  workIds: number[]
  expenseId: string | null
  /** The cover photo kept on the book (`document.cover_key`, always `covers/<uuid>.avif`); null = none. */
  coverKey: string | null
  /** A short-lived link to it, signed by the read that returned the book (never hand-built); null when none or not signed. */
  coverUrl: string | null
  createdAt: string | null
}

/** What `save_reading` takes (a key left out keeps the stored value on an edit). */
export type BookInput = {
  name?: string
  kind?: ReadingKind
  reading_status?: ReadingStatus
  read_on?: string | null
  read_on_precision?: string | null
  read_on_circa?: boolean
  acquisition?: Acquisition | null
  local_location?: string | null
  external_url?: string | null
  notes?: string | null
  contact_id?: number | null
  author_name?: string
  concept_id?: string | null
  /** A cover made by `sendBookCover` (the database refuses any other key); null clears it; left out keeps it. */
  cover_key?: string | null
}
