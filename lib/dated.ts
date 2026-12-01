/**
 * THE way a date of the hub is read, typed and shown (design docs/archive/design/2026-11-29/CircaAndProvenance.md §3 + §6).
 *
 * A date = its stored first day + a precision (decade / year / month / day) + « c. » (a guess at that precision).
 * Stored as the period's first day: a decade `1990-01-01`, a year `1999-01-01`, a month `1999-03-01`. Sorting the
 * stored date puts a decade with its first year by itself.
 *
 * Every screen, PDF, export and the public site prints through `formatDated`; every date box types through
 * `components/shared/DatedInput.tsx` (which parses with `parseDated`). `npm run principles:check` (rule D1) refuses a
 * file that handles a `*_precision` / `*_circa` date without them. Browser- and server-safe.
 */

export const DATE_PRECISIONS = ['decade', 'year', 'month', 'day'] as const
export type DatePrecision = (typeof DATE_PRECISIONS)[number]

export type Dated = { on: string | null; precision: DatePrecision | null; circa: boolean }

export const EMPTY_DATED: Dated = { on: null, precision: null, circa: false }

const pad = (n: number) => String(n).padStart(2, '0')
const isFr = (locale: string | null | undefined) => !locale || locale.toLowerCase().startsWith('fr')

export function asPrecision(p: string | null | undefined): DatePrecision | null {
  return p === 'decade' || p === 'year' || p === 'month' || p === 'day' ? p : null
}

function valid(y: number, m: number, d: number): boolean {
  if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1) return false
  return d <= new Date(y, m, 0).getDate()
}

/** The text the « c. » mark adds, by language (same in FR and EN, as an artist's catalogue writes it). */
export const CIRCA_MARK = 'c.'

/**
 * Stored date + precision + « c. » → « c. 1999 », « c. mars 1999 », « années 1990 » / « 1990s », « 12 mars 1999 ».
 * `locale` = `fr-FR` / `en-GB` (or `fr` / `en`). A missing precision reads as a day. `monthStyle: 'short'` for a
 * compact day (« 12 mars 1999 » → « 12 mars 1999 » in FR, « 12 Mar 1999 » in EN).
 */
export function formatDated(
  on: string | null | undefined,
  precision: string | null | undefined,
  circa: boolean | null | undefined,
  locale: string,
  opts: { monthStyle?: 'long' | 'short' } = {},
): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(on ?? '')
  if (!m) return ''
  const p = asPrecision(precision) ?? 'day'
  const fr = isFr(locale)
  const loc = fr ? 'fr-FR' : locale.includes('-') ? locale : 'en-GB'
  let text: string
  if (p === 'decade') {
    const y = Math.floor(+m[1] / 10) * 10
    text = fr ? `années ${y}` : `${y}s`
  } else if (p === 'year') {
    text = m[1]
  } else {
    const d = new Date(+m[1], +m[2] - 1, +m[3])
    text =
      p === 'month'
        ? d.toLocaleDateString(loc, { month: 'long', year: 'numeric' })
        : d.toLocaleDateString(loc, { day: 'numeric', month: opts.monthStyle ?? 'long', year: 'numeric' })
  }
  return circa ? `${CIRCA_MARK} ${text}` : text
}

/** A work's « Année » (null precision = year): « 1999 », « c. 1999 », « années 1990 ». '' when no year. */
export function formatAnnee(
  annee: string | null | undefined,
  precision: string | null | undefined,
  circa: boolean | null | undefined,
  locale: string,
): string {
  return formatDated(annee, asPrecision(precision) === 'decade' ? 'decade' : 'year', circa, locale)
}

/**
 * Typed text → a date. Accepts, after an optional « c. » / « ca. » / « circa » / « ~ » (or a trailing « ~ »):
 * `années 1990` / `annees 90` / `1990s` / `199X` (decade), `1999`, `03/1999` / `1999-03`, `12/03/1999` /
 * `1999-03-12` (`-` `.` `/` separators). Empty → null; anything else → 'invalid'.
 */
export function parseDated(raw: string): Dated | null | 'invalid' {
  let s = raw.trim().toLowerCase()
  if (!s) return null
  let circa = false
  const lead = /^(c\.|ca\.|circa|vers|~)\s*/.exec(s)
  if (lead) {
    circa = true
    s = s.slice(lead[0].length).trim()
  }
  if (s.endsWith('~')) {
    circa = true
    s = s.slice(0, -1).trim()
  }
  if (!s) return 'invalid'
  const out = (on: string, precision: DatePrecision): Dated => ({ on, precision, circa })

  let m = /^(?:ann[ée]es\s+)(\d{2}|\d{4})$/.exec(s) ?? /^(\d{3})(?:0s|0's|x)$/.exec(s)
  if (m) {
    let y = m[1].length === 2 ? 1900 + +m[1] : m[1].length === 3 ? +m[1] * 10 : +m[1]
    if (m[1].length === 4 && y % 10 !== 0) return 'invalid'
    y = Math.floor(y / 10) * 10
    return valid(y, 1, 1) ? out(`${y}-01-01`, 'decade') : 'invalid'
  }
  m = /^(\d{4})$/.exec(s)
  if (m) return valid(+m[1], 1, 1) ? out(`${m[1]}-01-01`, 'year') : 'invalid'
  m = /^(\d{1,2})[/.-](\d{4})$/.exec(s)
  if (m) return valid(+m[2], +m[1], 1) ? out(`${m[2]}-${pad(+m[1])}-01`, 'month') : 'invalid'
  m = /^(\d{4})[/.-](\d{1,2})$/.exec(s)
  if (m) return valid(+m[1], +m[2], 1) ? out(`${m[1]}-${pad(+m[2])}-01`, 'month') : 'invalid'
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s)
  if (m) return valid(+m[3], +m[2], +m[1]) ? out(`${m[3]}-${pad(+m[2])}-${pad(+m[1])}`, 'day') : 'invalid'
  m = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/.exec(s)
  if (m) return valid(+m[1], +m[2], +m[3]) ? out(`${m[1]}-${pad(+m[2])}-${pad(+m[3])}`, 'day') : 'invalid'
  return 'invalid'
}

/** Stored date → the text the box shows back (`années 1990`, `1999`, `03/1999`, `12/03/1999`), without « c. »
 * (the box shows « c. » on its own toggle). */
export function datedInputText(on: string | null | undefined, precision: string | null | undefined, locale = 'fr'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(on ?? '')
  if (!m) return ''
  const p = asPrecision(precision) ?? 'day'
  if (p === 'decade') return isFr(locale) ? `années ${Math.floor(+m[1] / 10) * 10}` : `${Math.floor(+m[1] / 10) * 10}s`
  if (p === 'year') return m[1]
  if (p === 'month') return `${m[2]}/${m[1]}`
  return `${m[3]}/${m[2]}/${m[1]}`
}

/** True when the date is still to firm up (Overview « n dates c. à préciser »): marked « c. » or held to a decade. */
export function isGuess(d: Pick<Dated, 'precision' | 'circa'>): boolean {
  return d.circa || d.precision === 'decade'
}

/** The span a date covers, for « does this place fit this date » checks: [first day, last day] as ISO. */
export function datedSpan(on: string, precision: string | null | undefined): [string, string] {
  const y = +on.slice(0, 4)
  const p = asPrecision(precision) ?? 'day'
  if (p === 'decade') return [`${Math.floor(y / 10) * 10}-01-01`, `${Math.floor(y / 10) * 10 + 9}-12-31`]
  if (p === 'year') return [`${y}-01-01`, `${y}-12-31`]
  if (p === 'month') {
    const mo = +on.slice(5, 7)
    return [`${y}-${pad(mo)}-01`, `${y}-${pad(mo)}-${pad(new Date(y, mo, 0).getDate())}`]
  }
  return [on.slice(0, 10), on.slice(0, 10)]
}

/**
 * A work's year carried as one text (forms that keep the year as a single string, e.g. the work card drafts):
 * « 1999 », « c. 1999 », « années 1990 », « c. années 1990 »; a full stored day stays ISO (« 1999-10-31 »).
 * `saveWork` reads it back through `anneeFromText`.
 */
export function anneeToText(annee: string | null | undefined, precision: string | null | undefined, circa: boolean | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(annee ?? '')
  if (!m) return ''
  const p = asPrecision(precision)
  const body =
    p === 'decade' ? `années ${Math.floor(+m[1] / 10) * 10}`
    : p === 'year' || (!p && `${m[2]}-${m[3]}` === '01-01') ? m[1]
    : p === 'month' ? `${m[2]}/${m[1]}`
    : m[0]
  return circa ? `${CIRCA_MARK} ${body}` : body
}

/** The text above → stored year. Empty → EMPTY_DATED; not understood → 'invalid'. A typed month or day is kept as
 * that day (as « Année » always allowed) and shown as its year by `formatAnnee`; only 'decade' is stored as a
 * precision (`Oeuvres.annee_precision`). */
export function anneeFromText(text: string): Dated | 'invalid' {
  const p = parseDated(text)
  if (p === null) return EMPTY_DATED
  if (p === 'invalid') return 'invalid'
  return p
}

// ── A work's year: one anchor, one span (Pem 2026-11-30) ──────────────────────────────────────────────────────────
// One rule everywhere (sorting, grouping, Chronologie, pivots, the public timeline, Constellation):
//   · « c. 1999 » is anchored on 1999 — it sorts and groups with 1999; the « c. » shows on the work itself.
//   · A work is dated by the year it was finished: a decade (« années 1990 ») is anchored on its last year (1999),
//     or on the finish year when a finish date falls inside the decade.
// A year search reaches further (Pem: « callable for all the years within the span »): a work answers to every year
// from its start (a decade's first year, or the production start) to its anchor, and a « c. » year to CIRCA_REACH
// more each side, closer first (workYearMatch).

/** How far a « c. » year reaches in a year search, each side: « c. 1999 » answers to 1996 … 2002. */
export const CIRCA_REACH = 3

export type WorkYearFields = {
  Année?: string | null
  annee_precision?: string | null
  annee_circa?: boolean | null
  production_started_on?: string | null
  production_started_precision?: string | null
  production_completed_on?: string | null
  production_completed_precision?: string | null
}

export type WorkYearSpan = {
  /** First and last year a year search finds the work by (« c. » reach included). */
  from: number
  to: number
  /** The one year it is dated by (sort, group). */
  anchor: number
  circa: boolean
  /** Held to a decade with no finish date inside it: no automatic period (the period is chosen by hand). */
  decadeOnly: boolean
}

const yearOfText = (v: string | null | undefined): number | null => {
  const m = /^(\d{4})/.exec(v ?? '')
  return m ? Number(m[1]) : null
}

/** See the rule above. null when the work has no « Année ». */
export function workYearSpan(w: WorkYearFields): WorkYearSpan | null {
  const y = yearOfText(w.Année)
  if (y == null) return null
  const circa = !!w.annee_circa
  let from: number
  let anchor: number
  let decadeOnly = false
  if (asPrecision(w.annee_precision) === 'decade') {
    const d = Math.floor(y / 10) * 10
    const end = asPrecision(w.production_completed_precision) === 'decade' ? null : yearOfText(w.production_completed_on)
    const finishInside = end != null && end >= d && end <= d + 9
    anchor = finishInside ? (end as number) : d + 9
    decadeOnly = !finishInside
    from = d
  } else {
    anchor = y
    from = y
  }
  const start = yearOfText(w.production_started_on)
  if (start != null && start < from) from = start
  return circa
    ? { from: from - CIRCA_REACH, to: anchor + CIRCA_REACH, anchor, circa, decadeOnly }
    : { from, to: anchor, anchor, circa, decadeOnly }
}

/** The one year a work is dated by (see the rule above); null when it has no « Année ». */
export function workAnchorYear(w: WorkYearFields): number | null {
  return workYearSpan(w)?.anchor ?? null
}

/**
 * How well a year search for `year` finds the work: 1 inside its span; for a « c. » year, falling by steps toward 0
 * across the reach (« c. 1999 »: 1999 → 1, 1998 / 2000 → 0.75, 1997 / 2001 → 0.5, 1996 / 2002 → 0.25); 0 = not found.
 */
export function workYearMatch(w: WorkYearFields, year: number): number {
  const s = workYearSpan(w)
  if (!s || !Number.isFinite(year) || year < s.from || year > s.to) return 0
  if (!s.circa) return 1
  const coreFrom = s.from + CIRCA_REACH
  const coreTo = s.to - CIRCA_REACH
  const off = year < coreFrom ? coreFrom - year : year > coreTo ? year - coreTo : 0
  return 1 - off / (CIRCA_REACH + 1)
}

/** Newest first by the year a work is dated by (one rule above), works without a year last. For lists the database
 *  orders by the stored « Année », where a decade (stored as its first year) would sit ten years early. Stable. */
export function byWorkYearDesc(a: WorkYearFields, b: WorkYearFields): number {
  const ya = workAnchorYear(a)
  const yb = workAnchorYear(b)
  if (ya == null || yb == null) return ya == null ? (yb == null ? 0 : 1) : -1
  return yb - ya
}
