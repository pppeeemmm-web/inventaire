/**
 * AI bench — how a model's answer is marked against the expected answer (pure functions, no I/O: compare.test.mjs).
 * Only the fields a sample LISTS in `expected` are marked; `null` / `[]` = « nothing is printed there », so a model that
 * invents something is wrong. A field named in `unsure_fields` (or all of them, `"unsure": true`) is shown but left out of
 * the totals until Pem confirms it.
 */

/** Lower case, no accents, letters and digits only, single spaces: « Le Grand Livre des Pierres » = « le grand livre des pierres ». */
export function norm(v) {
  return String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const words = (v) => norm(v).split(' ').filter(Boolean)
const list = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v])
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x))

/** Word error rate = (substitutions + deletions + insertions) / words expected, by word edit distance. */
export function wordErrorRate(expected, got) {
  const a = words(expected)
  const b = words(got)
  if (!a.length) return { wer: b.length ? 1 : 0, errors: b.length, words: 0 }
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return { wer: prev[b.length] / a.length, errors: prev[b.length], words: a.length }
}

const text = (e, g) => norm(e) === norm(g)
const names = (e, g) => sameSet(list(e).map(norm).filter(Boolean), list(g).map(norm).filter(Boolean))
const digits = (e, g) => String(e ?? '').replace(/\D/g, '') === String(g ?? '').replace(/\D/g, '')
const phones = (e, g) => sameSet(list(e).map((x) => String(x).replace(/\D/g, '').replace(/^00/, '')).filter(Boolean), list(g).map((x) => String(x).replace(/\D/g, '').replace(/^00/, '')).filter(Boolean))
const mails = (e, g) => sameSet(list(e).map((x) => String(x).trim().toLowerCase()), list(g).map((x) => String(x).trim().toLowerCase()))
const site = (x) => String(x).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '')
const sites = (e, g) => sameSet(list(e).map(site), list(g).map(site))

/** field → [how it is compared, how a value is shown]. */
const COVER = {
  title: [text],
  subtitle: [text],
  authors: [names],
  publisher: [text],
  year: [digits],
  isbn: [digits],
}
const CARD = {
  prenom: [text],
  nom: [text],
  institution: [text],
  role: [text],
  emails: [mails],
  phones: [phones],
  websites: [sites],
  ville: [text],
  code_postal: [text],
}

const show = (v) => (Array.isArray(v) ? v.join(' ; ') : v == null || v === '' ? '∅' : String(v))

function mark(table, expected, got, sample) {
  const unsureAll = sample?.unsure === true
  const unsureSome = new Set(Array.isArray(sample?.unsure_fields) ? sample.unsure_fields : [])
  const out = []
  for (const [field, [eq]] of Object.entries(table)) {
    if (!(field in (expected ?? {}))) continue
    const ok = eq(expected[field], got?.[field])
    out.push({ field, ok, unsure: unsureAll || unsureSome.has(field), expected: show(expected[field]), got: show(got?.[field]) })
  }
  return out
}

/** A cover reading (`{ title, subtitle, authors, publisher, year, isbn }`) against the expected fields. */
export function markCover(sample, reading) {
  return mark(COVER, sample.expected, reading, sample)
}

/** A card reading's `contact` (the ImportedContact shape) against the expected fields; `ville` / `code_postal` match any address. */
export function markCard(sample, contact) {
  const c = contact ?? {}
  const flat = {
    prenom: c.prenom,
    nom: c.nom,
    institution: c.institution,
    role: c.role,
    emails: (c.emails ?? []).map((x) => x.email),
    phones: (c.phones ?? []).map((x) => x.phone),
    websites: (c.websites ?? []).map((x) => x.url),
  }
  const out = mark(CARD, sample.expected, flat, sample).filter((f) => f.field !== 'ville' && f.field !== 'code_postal')
  for (const f of ['ville', 'code_postal']) {
    if (!(f in (sample.expected ?? {}))) continue
    const gotAll = (c.addresses ?? []).map((a) => a?.[f]).filter(Boolean)
    const ok = sample.expected[f] == null ? gotAll.length === 0 : gotAll.some((v) => text(sample.expected[f], v))
    out.push({ field: f, ok, unsure: sample.unsure === true || (sample.unsure_fields ?? []).includes(f), expected: show(sample.expected[f]), got: show(gotAll) })
  }
  return out
}

/** Totals over marked fields: unsure ones are left out. */
export function totalOf(fields) {
  const scored = fields.filter((f) => !f.unsure)
  return { right: scored.filter((f) => f.ok).length, total: scored.length, unsure: fields.length - scored.length }
}
