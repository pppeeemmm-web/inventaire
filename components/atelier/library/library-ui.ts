import type { DictKey } from '@/lib/i18n/dictionary'
import type { Acquisition, ReadingKind, ReadingStatus } from '@/lib/library/books'

type T = (key: DictKey) => string

export const statusLabel = (s: ReadingStatus, t: T) => t(`bk_st_${s}` as DictKey)
export const kindLabel = (k: ReadingKind | string, t: T) => t(`bk_kind_${k}` as DictKey)
export const acquisitionLabel = (a: Acquisition | null, t: T) => t(a ? (`bk_acq_${a}` as DictKey) : 'bk_acq_none')

/** A door's refusal code → words (never the raw database message). */
export function libraryErrorText(code: string, t: T): string {
  const known = ['forbidden', 'not_found', 'not_a_reading', 'title_required', 'status_required', 'bad_kind', 'bad_date', 'author_failed', 'entry_unreadable', 'in_use', 'not_allowed', 'has_expense', 'bad_amount', 'cover_not_yours', 'cover_used']
  return t((known.includes(code) ? `bk_err_${code}` : 'bk_err_failed') as DictKey)
}

/** The column order of the screen (« Laissé » is folded under them). */
export const COLUMN_STATUSES = ['a_trouver', 'a_lire', 'en_cours', 'lu'] as const satisfies readonly ReadingStatus[]
