/**
 * The PC's first look at a person card (T-175, docs/design/people/FirstLook.scope.md): pure helpers, no network and no
 * database here — web.mjs reads the card and the web, this file decides what is worth proposing on THAT card.
 * A proposal is { key, value, was, source }: the card is never written by the PC, Pem takes or refuses each one.
 * `node --test scripts/ai-agent/card-proposals.test.mjs`
 */

/** « JamesTurrell » → « James Turrell »: a name with no space and inner capitals is split before each capital. */
export function splitGlued(name) {
  const t = String(name ?? '').trim()
  if (!t || /\s/.test(t)) return t
  return t.replace(/(?<=\p{L})(?=\p{Lu})/gu, ' ')
}

/** « website:2 » → « website »: a refusal holds for the field, whatever its place in the list. */
const baseKey = (key) => String(key).replace(/:\d+$/, '')
// Keys sorted: the database hands a stored object back in its own key order ({nom, prenom}), the PC builds {prenom, nom}.
const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v)
const asText = (v) => (typeof v === 'string' ? v : JSON.stringify(sorted(v)))
/** The « key|value » string an earlier refusal is remembered by. */
export const refusalKey = (key, value) => `${baseKey(key)}|${asText(value)}`

/** The refused set of earlier card jobs (`decisions`: { key: { taken: false, value } }). */
export function refusedFrom(decisionsList) {
  const out = new Set()
  for (const d of decisionsList ?? []) {
    for (const [key, v] of Object.entries(d && typeof d === 'object' ? d : {})) {
      if (v && v.taken === false && v.value != null) out.add(refusalKey(key, v.value))
    }
  }
  return out
}

const low = (x) => String(x ?? '').trim().toLowerCase()
const plain = (x) => low(x).normalize('NFD').replace(/[̀-ͯ]/g, '')
// Case, accents and runs of spaces ignored, but not the space itself: « JamesTurrell » is not « James Turrell ».
const squash = (x) => plain(x).replace(/\s+/g, ' ')
const d9 = (x) => String(x ?? '').replace(/\D/g, '').slice(-9)
const site = (x) => low(x).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '')
const isHttp = (u) => typeof u === 'string' && /^https?:\/\/\S+$/i.test(u)

/** What the card lacks or holds differently, from what the PC found. See the design sheet, « The PC ». */
export function buildProposals(card, found, refused = new Set()) {
  const facts = found?.facts ?? null
  const contact = found?.contact ?? null
  const fallback = [facts?.wikidata, facts?.openstreetmap, ...(found?.sources ?? []).map((s) => s?.url)].find(isHttp) ?? null
  const src = (u) => (isHttp(u) ? u : fallback)
  const out = []
  const add = (key, value, was, source) => {
    const s = src(source)
    if (!s || value == null || value === '') return
    if (refused.has(refusalKey(key, value))) return
    if (out.some((p) => p.key === key)) return
    out.push({ key, value, was: was ?? null, source: s })
  }
  const cardName = [card?.prenom, card?.nom].map((x) => String(x ?? '').trim()).filter(Boolean).join(' ')

  // Name: only a person card (an institution card keeps its institution name).
  if (facts?.human && !String(card?.institution ?? '').trim()) {
    let prenom = str(facts.given)
    let nom = str(facts.family)
    if (!prenom || !nom) {
      const label = String(facts.label ?? '').trim()
      const i = label.lastIndexOf(' ')
      prenom = i > 0 ? label.slice(0, i).trim() : null
      nom = i > 0 ? label.slice(i + 1).trim() : label || null
    }
    const full = [prenom, nom].filter(Boolean).join(' ')
    if (full && squash(full) !== squash(cardName)) {
      add('name', { prenom, nom }, cardName, found?.spelled?.url ?? facts.wikidata)
      if (found?.spelled && out.some((p) => p.key === 'name')) out.find((p) => p.key === 'name').spelled = true
    }
  }
  // Dates: only when the card has none.
  if (facts?.bornAt && !card?.born_on) add('born', { date: facts.bornAt.date, precision: facts.bornAt.precision, circa: false }, null, facts.wikidata)
  if (facts?.diedAt && !card?.died_on) add('died', { date: facts.diedAt.date, precision: facts.diedAt.precision, circa: false }, null, facts.wikidata)
  // Who they are: the description, unless the notes hold it.
  const summary = str(facts?.human && found?.verdict === 'historical' ? facts.description : found?.summary, 400)
  if (summary && !plain(card?.notes).includes(plain(summary))) add('summary', summary, null, fallback)

  // Contact values the card does not have yet (same normalisation as newForContact in web.mjs).
  const have = {
    site: new Set((card?.websites ?? []).map(site)),
    email: new Set((card?.emails ?? []).map(low)),
    phone: new Set((card?.phones ?? []).map(d9)),
  }
  const nth = (prefix, list) => list.slice(0, 3).forEach((x, i) => add(`${prefix}:${i + 1}`, x.value, null, x.source))
  nth('website', (contact?.websites ?? []).filter((w) => w?.url && !have.site.has(site(w.url))).map((w) => ({ value: w.url, source: w.source })).filter((x) => !refused.has(refusalKey('website', x.value))))
  nth('email', (contact?.emails ?? []).filter((e) => e?.email && !have.email.has(low(e.email))).map((e) => ({ value: e.email, source: e.source })).filter((x) => !refused.has(refusalKey('email', x.value))))
  nth('phone', (contact?.phones ?? []).filter((p) => p?.phone && !have.phone.has(d9(p.phone))).map((p) => ({ value: p.phone, source: p.source })).filter((x) => !refused.has(refusalKey('phone', x.value))))

  // Other names: aliases that are not the card's name nor already listed.
  const names = new Set([squash(cardName), ...(card?.other_names ?? []).map(squash)])
  const aliases = (facts?.aliases ?? [])
    .map((a) => String(a ?? '').trim())
    .filter((a, i, l) => a && !names.has(squash(a)) && l.findIndex((b) => squash(b) === squash(a)) === i)
    .filter((a) => !refused.has(refusalKey('other_name', a)))
  aliases.slice(0, 4).forEach((a, i) => add(`other_name:${i + 1}`, a, null, facts?.wikidata))
  return out
}

function str(v, max = 300) {
  return typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null
}
