// Editions (multiples) — shared shapes and labels, client-safe (docs/design/2026-11-28/Editions.md).
// The rules live in the database (supabase/sql/editions.sql); this file only names and prints.

export type EditionKind = 'limited' | 'open'
export type CopySet = 'num' | 'ea' | 'hc'
export const COPY_SETS: CopySet[] = ['num', 'ea', 'hc']

/** The edition as announced on its work row; null = a unique work. */
export interface EditionInfo {
  kind: EditionKind
  size: number | null
  ea: number | null
  hc: number | null
}

/** One line's copy fields (work_order_work.copy_set / copy_n / copies). */
export interface CopyFields {
  copy_set: string | null
  copy_n: number | null
  copies: number
}

export function editionOf(row: { edition_kind?: string | null; edition_size?: number | null; edition_ea?: number | null; edition_hc?: number | null } | null | undefined): EditionInfo | null {
  if (!row || (row.edition_kind !== 'limited' && row.edition_kind !== 'open')) return null
  return { kind: row.edition_kind, size: row.edition_size ?? null, ea: row.edition_ea ?? null, hc: row.edition_hc ?? null }
}

type T = (k: 'ed_copy_count_fmt' | 'ed_copy_count_set_fmt' | 'ed_set_ea' | 'ed_set_hc' | 'ed_copy_open_fmt') => string

/** « 7/30 », « n° 51 » (open), « EA 2/5 », « 3 ex. », « 2 ex. EA ». Null for a unique work's line. */
export function copyLabel(line: CopyFields, ed: EditionInfo | null, t: T): string | null {
  if (!line.copy_set) return null
  const set = line.copy_set as CopySet
  const setName = set === 'ea' ? t('ed_set_ea') : set === 'hc' ? t('ed_set_hc') : ''
  if (line.copy_n == null) {
    return set === 'num'
      ? t('ed_copy_count_fmt').replace('{n}', String(line.copies))
      : t('ed_copy_count_set_fmt').replace('{n}', String(line.copies)).replace('{set}', setName)
  }
  const of = set === 'num' ? ed?.size : set === 'ea' ? ed?.ea : ed?.hc
  if (set === 'num') return of ? `${line.copy_n}/${of}` : t('ed_copy_open_fmt').replace('{n}', String(line.copy_n))
  return of ? `${setName} ${line.copy_n}/${of}` : `${setName} ${line.copy_n}`
}

/** « 30 + 5 EA + 2 HC », « ouverte » handled by the caller. */
export function editionAnnounced(ed: EditionInfo, t: (k: 'ed_set_ea' | 'ed_set_hc') => string): string {
  const parts: string[] = []
  if (ed.kind === 'limited' && ed.size) parts.push(String(ed.size))
  if (ed.ea) parts.push(`${ed.ea} ${t('ed_set_ea')}`)
  if (ed.hc) parts.push(`${ed.hc} ${t('ed_set_hc')}`)
  return parts.join(' + ')
}

/** Database refusal → message key (editions.sql codes). Null when it is not an edition refusal. */
export function editionErrorKey(message: string): string | null {
  const m = /(edition_[a-z_]+|ord_err_(?:not_edition|copy_busy|copy_no|no_copies|parent_locked|parent|ed_copies))/.exec(message)
  return m ? m[1] : null
}

/** The copy as a phrase after a title: « épreuve 7/30 » for a numbered copy, « 3 ép. » for a count. */
export function copyPhrase(line: CopyFields, ed: EditionInfo | null, t: T & ((k: 'ed_copy_word') => string)): string | null {
  const label = copyLabel(line, ed, t)
  if (!label) return null
  return line.copy_n != null ? `${t('ed_copy_word').toLowerCase()} ${label}` : label
}
