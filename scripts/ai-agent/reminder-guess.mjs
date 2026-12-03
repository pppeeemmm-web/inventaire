/**
 * The reminder Pem dictates (« rappelle-moi d'appeler Marie vendredi »), read by a plain parser — no model, French +
 * English. Design: docs/design/2026-12-03/VoiceReminders.scope.md (T-214), step 2. Pure: no database, no clock.
 *
 *   guessReminder(text, recordedDay)  → null (no cue)  |  { due, said, cue, sure }
 *
 * recordedDay = 'YYYY-MM-DD' (Europe/Paris), the day the note was recorded — every relative word counts from it, never
 * from the day the PC reads the note. Text and cue are read accent- and case-blind.
 *
 * Rules (kept simple, on purpose):
 *  - The first cue in the text counts; a date after it wins, else one said right before it with only a comma or a colon
 *    between (« Demain, ne pas oublier… »); any other date before the cue is another sentence.
 *  - Among the date words after the cue, the earliest wins (on a tie, the longer one); a word that gives no real date
 *    (« le 31 » in a month of 30 days is moved to the next month that has one; « 31/02 » is dropped) is skipped.
 *  - A weekday is the NEXT one after recordedDay, never the same day; « lundi prochain », « ce lundi », « next monday »
 *    are that same next Monday. « lundi dernier » / « last monday » are past: no date. A weekday followed by a date
 *    (« vendredi 12 décembre », « vendredi le 12 ») gives the date.
 *  - « le 12 » / « 12 décembre » / « 12/12 » (day first) without a year: the first such day not before recordedDay (today
 *    counts), so this month, else next month (this year, else next year when a month is said). With a year: as written.
 *  - « dans N jours / semaines / mois », « in N days / weeks / months » (N: digits, un…dix, quinze, one…ten, a / an);
 *    a month added to the 31st stops at the end of a shorter month.
 *  - « la semaine prochaine » / « next week » = the next Monday. « fin du mois » / « end of the month » = the last day of
 *    recordedDay's month.
 *  - sure: 0.9 with cue and a date, 0.6 with the cue alone (due null: « Sans date »).
 * `said` is the words matched, as written; `cue` the cue as written.
 */

const DAY_MS = 86_400_000

/** Lower-case, no accent, « ’ » → « ' » — one output character per input character, so positions match the original. */
function fold(s) {
  let out = ''
  for (const ch of s) {
    const f = ch.normalize('NFD')[0].toLowerCase()[0]
    out += ch.length === 1 ? (f === '’' ? "'" : f) : ' '.repeat(ch.length) // outside the BMP: blanks of the same width
  }
  return out
}

const pad = (n) => String(n).padStart(2, '0')
const dim = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const valid = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= dim(y, m)
const ms = ({ y, m, d }) => Date.UTC(y, m - 1, d)
const ofMs = (t) => {
  const x = new Date(t)
  return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() }
}
const plusDays = (r, n) => ofMs(ms(r) + n * DAY_MS)
const iso = ({ y, m, d }) => `${y}-${pad(m)}-${pad(d)}`

function plusMonths(r, n) {
  const t = r.y * 12 + (r.m - 1) + n
  const y = Math.floor(t / 12)
  const m = (t % 12) + 1
  return { y, m, d: Math.min(r.d, dim(y, m)) }
}

/** The first day-of-month `d` not before `r`: this month, else the next that has one. */
function nextDayOfMonth(r, d) {
  for (let i = 0; i < 13; i++) {
    const c = plusMonths({ ...r, d: 1 }, i)
    if (valid(c.y, c.m, d) && ms({ ...c, d }) >= ms(r)) return { ...c, d }
  }
  return null
}

/** `d` of month `m`, this year, else next (a 29 February waits for a leap year). */
function nextMonthDay(r, m, d) {
  for (let y = r.y; y <= r.y + 8; y++) if (valid(y, m, d) && ms({ y, m, d }) >= ms(r)) return { y, m, d }
  return null
}

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']
const WEEKDAYS_EN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']
const MONTHS_EN = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const NUMBERS = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, quinze: 15,
  one: 1, two: 2, three: 3, four: 4, five: 5, seven: 7, eight: 8, nine: 9, ten: 10, a: 1, an: 1 }

const weekdayOf = (w) => {
  const i = WEEKDAYS.indexOf(w)
  return i >= 0 ? i : WEEKDAYS_EN.indexOf(w)
}
const monthOf = (w) => {
  const i = MONTHS.indexOf(w)
  return (i >= 0 ? i : MONTHS_EN.indexOf(w)) + 1
}
const num = (w) => (/^\d+$/.test(w) ? Number(w) : NUMBERS[w])

// Whole words on the folded text (a letter or digit never touches the match).
const W = (src) => new RegExp(`(?<![a-z0-9])(?:${src})(?![a-z0-9])`, 'g')
const MONTH_RE = [...MONTHS, ...MONTHS_EN].join('|')
const WEEKDAY_RE = [...WEEKDAYS, ...WEEKDAYS_EN].join('|')
const NUM_RE = `\\d{1,3}|${Object.keys(NUMBERS).join('|')}`

const CUES = [
  W("rappelle[- ]moi|rappels?|ne pas oublier|n'oublie pas|penser a|il faut que je|a faire|remind me|don'?t forget|(?<!how )(?<!want )(?<!need )(?<!have )to[- ]do"),
]

// Each rule: [regex on the folded text, (match, recordedDay) → { y, m, d } | null].
const RULES = [
  [W("aujourd'?hui|ce soir|today|tonight|this evening"), (m, r) => r],
  [W('apres[- ]demain|(?:the )?day after tomorrow'), (m, r) => plusDays(r, 2)],
  [W('demain|tomorrow'), (m, r) => plusDays(r, 1)],
  [
    // The next such weekday, never today; not « lundi dernier » / « last monday »; not when a date follows it.
    W(`(?<!last )(${WEEKDAY_RE})(?! dernier)(?! le \\d)(?! (?:le )?\\d{1,2}(?:er|st|nd|rd|th)?(?:/| (?:of )?(?:${MONTH_RE})(?![a-z0-9])))`),
    (m, r) => plusDays(r, ((weekdayOf(m[1]) - new Date(ms(r)).getUTCDay() + 6) % 7) + 1),
  ],
  [
    // 12/12, 12/12/2026, 12/12/26 (day first)
    W('(?:le )?(\\d{1,2})/(\\d{1,2})(?:/(\\d{4}|\\d{2}))?(?![0-9/])'),
    (m, r) => {
      const d = Number(m[1])
      const mo = Number(m[2])
      if (m[3]) {
        const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
        return valid(y, mo, d) ? { y, m: mo, d } : null
      }
      return nextMonthDay(r, mo, d)
    },
  ],
  [
    // le 12 décembre, 12 décembre 2026, the 12th of december
    W(`(?:le |the )?(\\d{1,2})(?:er|st|nd|rd|th)?(?: of)? (${MONTH_RE})(?: (\\d{4}))?`),
    (m, r) => (m[3] ? (valid(Number(m[3]), monthOf(m[2]), Number(m[1])) ? { y: Number(m[3]), m: monthOf(m[2]), d: Number(m[1]) } : null) : nextMonthDay(r, monthOf(m[2]), Number(m[1]))),
  ],
  [
    // december 12, december 12th 2026
    W(`(${MONTH_RE}) (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?(?![0-9])`),
    (m, r) => (m[3] ? (valid(Number(m[3]), monthOf(m[1]), Number(m[2])) ? { y: Number(m[3]), m: monthOf(m[1]), d: Number(m[2]) } : null) : nextMonthDay(r, monthOf(m[1]), Number(m[2]))),
  ],
  [W('le (\\d{1,2})(?:er)?(?![0-9/])'), (m, r) => nextDayOfMonth(r, Number(m[1]))],
  [
    W(`(?:dans|in) (${NUM_RE}) (jours?|semaines?|mois|days?|weeks?|months?)`),
    (m, r) => {
      const n = num(m[1])
      if (!n) return null
      if (/^(?:mois|month)/.test(m[2])) return plusMonths(r, n)
      return plusDays(r, /^(?:semaine|week)/.test(m[2]) ? 7 * n : n)
    },
  ],
  [W('(?:la )?semaine prochaine|next week'), (m, r) => plusDays(r, ((1 - new Date(ms(r)).getUTCDay() + 6) % 7) + 1)],
  [W('fin (?:du |de ce |de )?mois|end of (?:the |this )?month'), (m, r) => ({ y: r.y, m: r.m, d: dim(r.y, r.m) })],
]

/** @param {string} text @param {string} recordedDay 'YYYY-MM-DD' */
export function guessReminder(text, recordedDay) {
  if (typeof text !== 'string' || !text) return null
  const low = fold(text)
  let cue = null
  for (const re of CUES) {
    for (const m of low.matchAll(re)) if (!cue || m.index < cue.index) cue = m
  }
  if (!cue) return null
  const cueEnd = cue.index + cue[0].length
  const out = { due: null, said: null, cue: text.slice(cue.index, cueEnd), sure: 0.6 }

  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(recordedDay ?? '')
  const rec = day && valid(Number(day[1]), Number(day[2]), Number(day[3])) ? { y: Number(day[1]), m: Number(day[2]), d: Number(day[3]) } : null
  if (!rec) return out

  const found = []
  for (const [re, toDay] of RULES) {
    for (const m of low.matchAll(re)) {
      const d = toDay(m, rec)
      if (d) found.push({ at: m.index, end: m.index + m[0].length, d })
    }
  }
  found.sort((a, b) => a.at - b.at || b.end - a.end)
  // A date after the cue wins (the earliest); else one said right before it, only a comma or a colon between
  // (« Demain, ne pas oublier… »; « Demain j'ai vu Marie, rappelle-moi… » stays without a date).
  const first = found.find((f) => f.at >= cueEnd) ?? found.find((f) => f.end <= cue.index && /^[\s,:;–-]*$/.test(low.slice(f.end, cue.index)))
  if (!first) return out
  return { ...out, due: iso(first.d), said: text.slice(first.at, first.end), sure: 0.9 }
}
