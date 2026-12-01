// Editions (multiples) — shared shapes and labels, client-safe (docs/archive/design/2026-11-28/Editions.md).
// The rules live in the database (supabase/sql/editions.sql); this file only names and prints.

export type EditionKind = 'limited' | 'open'
/** num = the numbered run; ea = épreuves d'artiste; hc = hors commerce; pp = épreuves d'imprimeur; bat = bon à tirer. */
export type CopySet = 'num' | 'ea' | 'hc' | 'pp' | 'bat'
export const COPY_SETS: CopySet[] = ['num', 'ea', 'hc', 'pp', 'bat']
/** The proof sets (everything but the numbered run), in display order. */
export const PROOF_SETS = ['ea', 'hc', 'pp', 'bat'] as const
export type ProofSet = (typeof PROOF_SETS)[number]

/** The edition as announced on its work row; null = a unique work. */
export interface EditionInfo {
  kind: EditionKind
  size: number | null
  ea: number | null
  hc: number | null
  pp: number | null
  bat: number | null
}

/** One line's copy fields (work_order_work.copy_set / copy_n / copies). */
export interface CopyFields {
  copy_set: string | null
  copy_n: number | null
  copies: number
}

export function editionOf(row: {
  edition_kind?: string | null; edition_size?: number | null; edition_ea?: number | null; edition_hc?: number | null
  edition_pp?: number | null; edition_bat?: number | null
} | null | undefined): EditionInfo | null {
  if (!row || (row.edition_kind !== 'limited' && row.edition_kind !== 'open')) return null
  return {
    kind: row.edition_kind, size: row.edition_size ?? null, ea: row.edition_ea ?? null, hc: row.edition_hc ?? null,
    pp: row.edition_pp ?? null, bat: row.edition_bat ?? null,
  }
}

/** How many of a set the edition announces (null = none / not limited). */
export function announcedOf(ed: EditionInfo | null, set: CopySet): number | null {
  if (!ed) return null
  return set === 'num' ? ed.size : ed[set]
}

export type SetKey = 'ed_set_ea' | 'ed_set_hc' | 'ed_set_pp' | 'ed_set_bat'
export const SET_SHORT_KEY: Record<ProofSet, SetKey> = { ea: 'ed_set_ea', hc: 'ed_set_hc', pp: 'ed_set_pp', bat: 'ed_set_bat' }

type T = (k: 'ed_copy_count_fmt' | 'ed_copy_count_set_fmt' | SetKey | 'ed_copy_open_fmt') => string

/** « 7/30 », « n° 51 » (open), « EA 2/5 », « 3 ex. », « 2 ex. EA ». Null for a unique work's line. */
export function copyLabel(line: CopyFields, ed: EditionInfo | null, t: T): string | null {
  if (!line.copy_set) return null
  const set = line.copy_set as CopySet
  const setName = set === 'num' ? '' : t(SET_SHORT_KEY[set])
  if (line.copy_n == null) {
    return set === 'num'
      ? t('ed_copy_count_fmt').replace('{n}', String(line.copies))
      : t('ed_copy_count_set_fmt').replace('{n}', String(line.copies)).replace('{set}', setName)
  }
  const of = announcedOf(ed, set)
  if (set === 'num') return of ? `${line.copy_n}/${of}` : t('ed_copy_open_fmt').replace('{n}', String(line.copy_n))
  if (of === 1) return setName // the one BAT, a single PP: no « 1/1 »
  return of ? `${setName} ${line.copy_n}/${of}` : `${setName} ${line.copy_n}`
}

/** « 30 + 5 EA + 2 HC + 2 PP + BAT », « ouverte » handled by the caller. */
export function editionAnnounced(ed: EditionInfo, t: (k: SetKey) => string): string {
  const parts: string[] = []
  if (ed.kind === 'limited' && ed.size) parts.push(String(ed.size))
  for (const s of PROOF_SETS) {
    const n = ed[s]
    if (n) parts.push(n === 1 && s === 'bat' ? t(SET_SHORT_KEY[s]) : `${n} ${t(SET_SHORT_KEY[s])}`)
  }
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

/**
 * Which numbers each run holds — numbering runs across the whole edition, not per run (Pem 2026-11-29):
 * « 20 then 10 » → run 1 holds 1–20, run 2 holds 21–30; an open edition keeps counting. Per set, in run order.
 * The database rule is the same sum (editions.sql: a number exists once the runs' total reaches it).
 */
export function runRanges(runs: ({ id: number; run_no: number; prints: number } & Record<ProofSet, number>)[]): Map<number, Partial<Record<CopySet, string>>> {
  const out = new Map<number, Partial<Record<CopySet, string>>>()
  const seen: Record<CopySet, number> = { num: 0, ea: 0, hc: 0, pp: 0, bat: 0 }
  for (const r of [...runs].sort((a, b) => a.run_no - b.run_no)) {
    const m: Partial<Record<CopySet, string>> = {}
    for (const s of COPY_SETS) {
      const n = s === 'num' ? r.prints : r[s]
      if (!n) continue
      const from = seen[s] + 1
      seen[s] += n
      m[s] = from === seen[s] ? String(from) : `${from}–${seen[s]}`
    }
    out.set(r.id, m)
  }
  return out
}
