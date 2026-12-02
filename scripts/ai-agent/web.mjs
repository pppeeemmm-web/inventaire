/**
 * Web job (`ai_job` kind 'web', supabase/sql/ai_job_web.sql), on the studio PC. Design:
 * docs/archive/design/2026-11-28/NameLookup.md (Pem 2026-11-28: the `@` with no match is the trigger; keep everything the
 * official pages print, with the source page; a historical name → « artiste historique », no card) and the AI desk's
 * « web addresses » idea (docs/archive/design/2026-11-18/AiDesk.notes.md). Pem « build next », 2026-11-30.
 *
 *   mode 'name' — payload { name, context, entry_id }: search the name with the words around it, open the official
 *                 pages, the local model fills a NEW contact card → result { verdict 'contact' | 'historical' | 'nothing' }.
 *   mode 'site' — payload { contact_id }: re-read that contact's own web addresses (contact_websites) → what the pages
 *                 print now, as a suggestion for that contact (Bureau IA lists only what it would add).
 *
 * What leaves the PC: the search words (to the search services below) and plain page requests to the sites found.
 * Nothing goes to an outside AI: the reading is the local Ollama model (never downloaded here: a missing model fails
 * the job and says so). The result is a SUGGESTION — Bureau IA « Accepter » opens the contact editor; nothing is saved
 * until Pem saves there.
 *
 * Search, in this order (research 2026-11-30, Pem « do your own research »; sources in the session report):
 *   1. Wikidata public API (free, no account): institutions, known people, their official website (P856), city,
 *      country, and for a person a date of death (→ « artiste historique »).
 *   2. OpenStreetMap Nominatim (free, no account): places — galleries, museums, studios, art shops — with the address,
 *      phone, e-mail and website their OSM record carries. Its usage policy
 *      (https://operations.osmfoundation.org/policies/nominatim/): at most 1 request a second, an identifying
 *      User-Agent, no bulk or periodic geocoding — one name looked up when Pem writes it fits; never loop it.
 *   3. The name tried as a web address (guessSite), when no source gives a website.
 *   Mojeek web search API: supported with MOJEEK_API_KEY in .env.local but not used — Pem 2026-11-30: free sources only.
 *   Every page: its site's robots.txt is honoured, and only public addresses are fetched (never this PC or the local
 *   network, checked on every redirect). The agent's name (User-Agent) is generic; AI_WEB_CONTACT may add a contact page.
 *   Not used: Google (its page has a robot check a program would have to work around; its official API is closed to
 *   new users and ends 2027-01-01), Brave (card + a public credit on our website), AI search services (the query would
 *   go to an outside AI).
 *
 *   node scripts/ai-agent/web.mjs --try-name "Thyssen" "Tintoretto at Thyssen Museum Madrid"   print, write nothing
 *   node scripts/ai-agent/web.mjs --try-site https://www.museothyssen.org                       print, write nothing
 */
import { lookup } from 'node:dns/promises'
import net from 'node:net'
import { fileURLToPath } from 'node:url'
// Loads .env.local (Ollama port, MOJEEK_API_KEY) before anything below reads it.
import '../embed-worker/supabase-admin.mjs'
import { ollamaBaseUrl } from '../embed-worker/ollama-client.mjs'
import { summaryAboutPage, summaryOk } from './summary-lang.mjs'
import { buildProposals, refusedFrom, splitGlued } from './card-proposals.mjs'

export const WEB_MODEL = process.env.AI_WEB_MODEL?.trim() || 'gemma3:4b'
const MOJEEK_KEY = process.env.MOJEEK_API_KEY?.trim() || null
// The agent's name for every site and service it reads: generic, no person or project in it. AI_WEB_CONTACT in
// .env.local may add a contact page (Wikimedia and OpenStreetMap ask for one) — only what Pem chooses to put there.
const UA_CONTACT = process.env.AI_WEB_CONTACT?.trim()
const UA = `PEM-Hub-studio-agent/1.0 (artist studio catalogue; one lookup at a time${UA_CONTACT ? `; +${UA_CONTACT}` : ''})`
const ROBOT_TOKEN = 'pem-hub-studio-agent'

/** An address of this PC, of the local network or of a private range: never fetched (a link on a page, a typed site). */
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number)
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
  }
  const v = ip.toLowerCase()
  if (v.startsWith('::ffff:')) return privateIp(v.slice(7))
  return v === '::' || v === '::1' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80')
}

/** Refuses anything but a public http(s) address (checked on each redirect too). */
async function checkPublic(u) {
  const url = new URL(u)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error(`refused: ${url.protocol} address`)
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase()
  if (host === 'localhost' || /\.(localhost|local|internal|lan|home|corp)$/.test(host)) throw new Error('refused: local address')
  const addrs = net.isIP(host) ? [{ address: host }] : await lookup(host, { all: true })
  if (!addrs.length || addrs.some((a) => privateIp(a.address))) throw new Error('refused: private address')
  return url
}

/** fetch with redirects followed by hand (at most 5), each hop checked public. */
async function fetchPublic(u, init) {
  let url = String(u)
  for (let hop = 0; hop < 6; hop++) {
    await checkPublic(url)
    const res = await fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) })
    const to = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null
    if (!to) return res
    url = new URL(to, url).href
  }
  throw new Error('too many redirects')
}

/** robots.txt, read once per site and run: groups of user-agents with their Allow / Disallow lines. */
const robotsCache = new Map()
function parseRobots(txt) {
  const groups = []
  let cur = null
  let lastUa = false
  for (const raw of String(txt).split(String.fromCharCode(10))) {
    const line = raw.replace(/#.*$/, '').trim()
    const m = /^([a-z-]+)\s*:\s*(.*)$/i.exec(line)
    if (!m) continue
    const key = m[1].toLowerCase()
    const val = m[2].trim()
    if (key === 'user-agent') {
      if (!cur || !lastUa) groups.push((cur = { agents: [], rules: [] }))
      cur.agents.push(val.toLowerCase())
      lastUa = true
    } else {
      lastUa = false
      if (cur && (key === 'allow' || key === 'disallow')) cur.rules.push({ allow: key === 'allow', path: val })
    }
  }
  return groups
}
function robotsAllow(groups, path) {
  const mine = groups.filter((g) => g.agents.some((a) => a !== '*' && ROBOT_TOKEN.includes(a)))
  const use = mine.length ? mine : groups.filter((g) => g.agents.includes('*'))
  let best = null
  for (const g of use) {
    for (const r of g.rules) {
      if (!r.path) continue // « Disallow: » (empty) allows everything
      // « * » = anything, a final « $ » = the end; every other character literal.
      const end = r.path.endsWith('$')
      const body = end ? r.path.slice(0, -1) : r.path
      const re = new RegExp('^' + body.split('*').map((x) => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + (end ? '$' : ''))
      if (re.test(path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r
    }
  }
  return !best || best.allow
}
/** True when the site's robots.txt lets this agent read `u` (no robots.txt, or an unreadable one: allowed). */
async function robotsAllows(u) {
  const url = new URL(u)
  let groups = robotsCache.get(url.origin)
  if (!groups) {
    try {
      const res = await fetchPublic(`${url.origin}/robots.txt`, { headers: { 'User-Agent': UA, Accept: 'text/plain' } })
      groups = res.ok ? parseRobots((await res.text()).slice(0, 200_000)) : []
    // eslint-disable-next-line pem-i18n/no-silent-catch -- no robots.txt to read: the site sets no rule for us
    } catch {
      groups = []
    }
    robotsCache.set(url.origin, groups)
  }
  return robotsAllow(groups, url.pathname + url.search)
}
const PAGE_TIMEOUT_MS = 15_000
const MODEL_TIMEOUT_MS = 240_000
const PAGE_CHARS = 6000
const MAX_PAGES = 6
/** Not an official page of the name: social networks, encyclopaedias, listings (read for facts, never as « the site »). */
const NOT_OFFICIAL = /(^|\.)(facebook|instagram|twitter|x|linkedin|youtube|tiktok|pinterest|wikipedia|wikidata|wikimedia|openstreetmap|tripadvisor|yelp|google|bing|duckduckgo|artsy|artnet|saatchiart|amazon|ebay)\.[a-z.]+$/i

const str = (v, max = 300) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

async function getJson(url, headers = {}, retry = true) {
  const res = await fetchPublic(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers } })
  // « Too many requests »: wait once, as the public services ask, then give up for this source.
  if (res.status === 429 && retry) {
    await new Promise((r) => setTimeout(r, 3000))
    return getJson(url, headers, false)
  }
  if (!res.ok) throw new Error(`${new URL(url).hostname} ${res.status}`)
  return res.json()
}

// ── Search ────────────────────────────────────────────────────────────────────────────────────────────────────────

const claim = (e, p) => e?.claims?.[p]?.[0]?.mainsnak?.datavalue?.value ?? null
const claimIds = (e, p) => (e?.claims?.[p] ?? []).map((c) => c?.mainsnak?.datavalue?.value?.id).filter(Boolean)

/** Wikidata: the best entity for the name + context words, with its facts. Null when none. */
async function searchWikidata(name, context, log) {
  const lang = 'fr'
  const hits = await getJson(
    `https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&type=item&limit=7&language=${lang}&uselang=${lang}&search=${encodeURIComponent(name)}`,
  )
  const ids = (hits?.search ?? []).map((h) => h.id).filter(Boolean)
  if (!ids.length) return null
  await new Promise((r) => setTimeout(r, 400))
  const ents = await getJson(
    `https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels|descriptions|aliases|claims|sitelinks&languages=fr|en&ids=${ids.join('|')}`,
  )
  // Score: words of the context found in the label / description (« Thyssen » + « Madrid », « museum »).
  const words = [...new Set(String(context ?? '').toLowerCase().normalize('NFD').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2))]
  const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  const scored = ids
    .map((id, rank) => {
      const e = ents?.entities?.[id]
      const text = norm([e?.labels?.fr?.value, e?.labels?.en?.value, e?.descriptions?.fr?.value, e?.descriptions?.en?.value].join(' '))
      // Context words first; then how known it is (its Wikipedia pages): the painter Tintoretto, not a namesake.
      const known = Math.log2(1 + Object.keys(e?.sitelinks ?? {}).length) * 2
      const ctx = words.filter((w) => hasWord(text, norm(w))).length
      const score = ctx * 10 + known + (claim(e, 'P856') ? 3 : 0) - rank
      return { id, e, score, ctx }
    })
    .sort((a, b) => b.score - a.score)
  const labelOf = (x) => norm([x.e?.labels?.fr?.value, x.e?.labels?.en?.value].join(' '))
  // A real person (« human ») or something with a place in the world (a site, an address, a country, coordinates):
  // never a fictional character (« Polaris » → a comics heroine, 2026-11-30).
  const isHuman = (x) => claimIds(x.e, 'P31').includes('Q5')
  const real = (x) => isHuman(x) || ['P856', 'P131', 'P159', 'P17', 'P625'].some((p) => x.e?.claims?.[p]?.length)
  // Anything but a person needs a word of the context in its label / description (« galerie Polaris » is not Polaris
  // Industries); a person may be named in any context (« Tintoretto at Thyssen »).
  const backed = (x) => isHuman(x) || x.ctx > 0 || !words.length
  const best = scored.find((x) => x.e && labelOf(x).includes(norm(name)) && real(x) && backed(x))
  if (!best?.e) {
    log?.(`wikidata: no entity named « ${name} »`)
    return null
  }
  const e = best.e
  // The entity carries the name in its own label (« Polaris » found the comic character Lorna Dane by an alias,
  // 2026-11-30), and a context word or an official site backs it.
  const label = norm([e?.labels?.fr?.value, e?.labels?.en?.value].join(' '))
  if (!label.includes(norm(name)) || best.score < 2) {
    log?.(`wikidata: no entity matches « ${name} » in its context`)
    return null
  }
  // Labels of the place / country items and of the people in charge (one more call): director / manager (P1037),
  // chair (P488), founder (P112) — Pem 2026-11-30 « can we get the person in charge? ».
  const chargeOf = [['P1037', 'direction'], ['P488', 'présidence'], ['P112', 'fondation']]
  const peopleIds = chargeOf.flatMap(([p]) => claimIds(e, p)).slice(0, 6)
  // Given / family name items (P735 / P734) ride the same call: the card's Prénom / Nom (T-175).
  const nameIds = [...claimIds(e, 'P735').slice(0, 1), ...claimIds(e, 'P734').slice(0, 1)]
  const placeIds = [...claimIds(e, 'P131'), ...claimIds(e, 'P159'), ...claimIds(e, 'P17'), ...peopleIds, ...nameIds].slice(0, 14)
  let placeLabels = {}
  if (placeIds.length) {
    await new Promise((r) => setTimeout(r, 400))
    const pl = await getJson(`https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels&languages=fr|en&ids=${placeIds.join('|')}`)
    for (const [pid, pe] of Object.entries(pl?.entities ?? {})) placeLabels[pid] = pe?.labels?.fr?.value ?? pe?.labels?.en?.value ?? null
  }
  const human = claimIds(e, 'P31').includes('Q5')
  const death = claim(e, 'P570')?.time ?? null
  const birth = claim(e, 'P569')?.time ?? null
  const wdUrl = `https://www.wikidata.org/wiki/${best.id}`
  // Social accounts Wikidata records (usernames / ids), with Wikidata as their source.
  const socials = [
    ['Instagram', claim(e, 'P2003')],
    ['Facebook', claim(e, 'P2013')],
    ['X', claim(e, 'P2002')],
    ['LinkedIn', claim(e, 'P4264') ? `https://www.linkedin.com/company/${claim(e, 'P4264')}` : claim(e, 'P6634') ? `https://www.linkedin.com/in/${claim(e, 'P6634')}` : null],
  ]
    .filter(([, h]) => typeof h === 'string' && h.trim())
    .map(([platform, handle]) => ({ platform, handle: String(handle).trim(), source: wdUrl }))
  // Art-world profiles Wikidata links to (Pem 2026-11-30: « Artfacts … has this kind of information »). Only the link:
  // the agent never reads those sites (artfacts.net refuses programs, 403 on 2026-11-29). Formats from Wikidata P1630.
  const slugName = (x) => normText(x).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const profiles = [
    claim(e, 'P13700') ? { url: `https://artfacts.net/artist/${claim(e, 'P13700')}`, label: 'Artfacts' } : null,
    !claim(e, 'P13700') && claim(e, 'P8943') ? { url: `https://artfacts.net/artist/${slugName(e?.labels?.en?.value ?? e?.labels?.fr?.value ?? 'artist')}/${claim(e, 'P8943')}`, label: 'Artfacts' } : null,
    claim(e, 'P2042') ? { url: `https://www.artsy.net/artist/${claim(e, 'P2042')}`, label: 'Artsy' } : null,
  ]
    .filter(Boolean)
    .map((x) => ({ ...x, source: wdUrl }))
  const people = chargeOf.flatMap(([p, role]) => claimIds(e, p).map((id) => ({ name: placeLabels[id] ?? null, role, source: wdUrl }))).filter((x) => x.name)
  /** A Wikidata time with its precision (11 day, 10 month, 9 year, 8 decade) → { date, precision }; null before year 1. */
  const datePrecise = (v) => {
    const m = /^([+-])(\d{1,4})-(\d{2})-(\d{2})/.exec(String(v?.time ?? ''))
    if (!m || m[1] === '-') return null
    const year = Number(m[2])
    const pad = (n) => String(n).padStart(4, '0')
    if (year < 1) return null
    switch (v.precision) {
      case 11: return { date: `${pad(year)}-${m[3] === '00' ? '01' : m[3]}-${m[4] === '00' ? '01' : m[4]}`, precision: 'day' }
      case 10: return { date: `${pad(year)}-${m[3] === '00' ? '01' : m[3]}-01`, precision: 'month' }
      case 9: return { date: `${pad(year)}-01-01`, precision: 'year' }
      case 8: return year >= 10 ? { date: `${pad(Math.floor(year / 10) * 10)}-01-01`, precision: 'decade' } : null
      default: return null
    }
  }
  const aliases = [...new Set(['fr', 'en'].flatMap((l) => (e?.aliases?.[l] ?? []).map((a) => str(a?.value, 120))).filter(Boolean))].slice(0, 6)
  /** « +1518-00-00T00:00:00Z » → « 1518 », or the full day when Wikidata knows it. */
  const dateOf = (t) => {
    const m = /^([+-]?\d{1,4})-(\d{2})-(\d{2})/.exec(String(t ?? ''))
    if (!m) return null
    const y = String(Number(m[1]))
    return m[2] === '00' ? y : m[3] === '00' ? `${m[2]}/${y}` : `${m[3]}/${m[2]}/${y}`
  }
  const site = str(claim(e, 'P856'), 500)
  const wiki = e?.sitelinks?.frwiki?.title ? `https://fr.wikipedia.org/wiki/${encodeURIComponent(e.sitelinks.frwiki.title.replace(/ /g, '_'))}` : e?.sitelinks?.enwiki?.title ? `https://en.wikipedia.org/wiki/${encodeURIComponent(e.sitelinks.enwiki.title.replace(/ /g, '_'))}` : null
  log?.(`wikidata: ${best.id} « ${e?.labels?.fr?.value ?? e?.labels?.en?.value ?? '?'} » (score ${best.score})${site ? ` site ${site}` : ''}${death ? ` died ${death}` : ''}`)
  return {
    facts: {
      wikidata: `https://www.wikidata.org/wiki/${best.id}`,
      label: e?.labels?.fr?.value ?? e?.labels?.en?.value ?? null,
      description: e?.descriptions?.fr?.value ?? e?.descriptions?.en?.value ?? null,
      human,
      born: dateOf(birth),
      died: death ? dateOf(death) ?? 'oui' : null,
      bornAt: datePrecise(claim(e, 'P569')),
      diedAt: datePrecise(claim(e, 'P570')),
      aliases,
      given: nameIds.length ? placeLabels[claimIds(e, 'P735')[0]] ?? null : null,
      family: nameIds.length ? placeLabels[claimIds(e, 'P734')[0]] ?? null : null,
      city: [...claimIds(e, 'P131'), ...claimIds(e, 'P159')].map((id) => placeLabels[id]).find(Boolean) ?? null,
      country: claimIds(e, 'P17').map((id) => placeLabels[id]).find(Boolean) ?? null,
    },
    pages: [site, wiki].filter(Boolean),
    sources: [{ url: wdUrl, title: 'Wikidata' }],
    socials,
    people,
    profiles,
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
/** `word` is a whole word of `text` (both already lower-cased, accents off): « expo » is not in « exportation ». */
const hasWord = (text, word) => text.split(/[^\p{L}\p{N}]+/u).includes(word)
const normText = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
/** Words of the context worth matching (3+ letters, not the name itself). */
const contextWords = (context, name) =>
  [...new Set(normText(context).replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && w !== normText(name)))]

/** When this agent last called Nominatim (one request a second, all jobs together). */
let lastOsmAt = 0

/** Kinds of OSM place that can be a contact (a museum, a gallery, a studio, a shop, an office, a school…). */
const OSM_CLASSES = new Set(['tourism', 'amenity', 'shop', 'office', 'craft', 'building', 'club', 'leisure', 'historic'])

/**
 * OpenStreetMap Nominatim: the place named, best matched to the context words. One request, then a second only with
 * the name + one context word when the first finds nothing (1.1 s apart: the policy's 1 request a second).
 */
async function searchOsm(name, context, log) {
  const words = contextWords(context, name)
  const ask = async (q) => {
    // At most one request a second for the whole agent, across jobs (Nominatim usage policy).
    const gap = lastOsmAt + 1100 - Date.now()
    if (gap > 0) await wait(gap)
    lastOsmAt = Date.now()
    return getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&extratags=1&addressdetails=1&limit=6&accept-language=fr&q=${encodeURIComponent(q)}`)
  }
  let rows = (await ask(name)).filter((r) => OSM_CLASSES.has(r.category))
  if (!rows.length && words.length) rows = (await ask(`${name} ${words[words.length - 1]}`)).filter((r) => OSM_CLASSES.has(r.category))
  const scored = rows
    .map((r, rank) => ({ r, score: words.filter((w) => hasWord(normText(r.display_name), w)).length * 10 + (r.extratags?.website || r.extratags?.['contact:website'] ? 3 : 0) - rank }))
    .sort((a, b) => b.score - a.score)
  // The place carries the name in its own name (« Polaris Paris » found a quad-bike shop in Paris, 2026-11-30).
  // …and a context word backs it, when there are any (« Tintoretto » is also a café in Moscow).
  const backed = (x) => !words.length || words.some((w) => hasWord(normText(x.r.display_name), w))
  const best = scored.find((x) => normText(x.r.name).includes(normText(name)) && backed(x))
  if (!best) {
    log?.(`openstreetmap: no place matches « ${name} » in its context`)
    return null
  }
  const r = best.r
  // The same place is often several OSM records (a building and the gallery in it): their tags are merged, the best
  // record's first (Pem 2026-11-30 « no email, no telephone, no website? » for Templon).
  const same = scored.filter((x) => normText(x.r.name) === normText(r.name) && backed(x)).map((x) => x.r)
  const t = Object.assign({}, ...same.slice().reverse().map((x) => x.extratags ?? {}))
  const a = r.address ?? {}
  const site = str(t.website ?? t['contact:website'], 500)
  const url = `https://www.openstreetmap.org/${r.osm_type}/${r.osm_id}`
  log?.(`openstreetmap: ${r.osm_type}/${r.osm_id} « ${r.name ?? r.display_name} » (${r.category}/${r.type}, score ${best.score})${site ? ` site ${site}` : ''}`)
  const printed = {
    street: [a.house_number, a.road].filter(Boolean).join(' ') || null,
    postcode: a.postcode ?? null,
    city: a.city ?? a.town ?? a.village ?? a.municipality ?? null,
    country: a.country ?? null,
    phone: str(t.phone ?? t['contact:phone'], 60),
    email: str(t.email ?? t['contact:email'], 200),
  }
  const osmSocials = [
    ['Instagram', t['contact:instagram']],
    ['Facebook', t['contact:facebook']],
    ['X', t['contact:twitter']],
  ]
    .filter(([, h]) => typeof h === 'string' && h.trim())
    .map(([platform, handle]) => ({ platform, handle: String(handle).trim(), source: url }))
  return {
    facts: { openstreetmap: url, label: r.name ?? null, kind: `${r.category}/${r.type}`, human: false, died: null, city: printed.city, country: printed.country },
    pages: [site].filter(Boolean),
    sources: [{ url, title: 'OpenStreetMap' }],
    socials: osmSocials,
    // What the OSM record itself prints: read like a page, so its phone / e-mail / address pass the « as printed » check.
    page: {
      url,
      title: 'OpenStreetMap',
      text: [r.name, r.display_name, printed.street, printed.postcode, printed.city, printed.country, printed.phone, printed.email, site].filter(Boolean).join('\n'),
      mails: printed.email ? [printed.email.toLowerCase()] : [],
      tels: printed.phone ? [printed.phone] : [],
      links: [],
    },
  }
}

/** Mojeek web search (MOJEEK_API_KEY, Pem's own account): the first results, official-looking first. */
async function searchMojeek(query, log) {
  const j = await getJson(`https://api.mojeek.com/search?fmt=json&t=8&lb=FR&q=${encodeURIComponent(query)}&api_key=${encodeURIComponent(MOJEEK_KEY)}`)
  const results = (j?.response?.results ?? [])
    .map((r) => ({ url: str(r.url, 500), title: str(r.title, 200) }))
    .filter((r) => r.url && /^https?:\/\//.test(r.url))
  log?.(`mojeek: ${results.length} results`)
  if (!results.length) return null
  const official = results.filter((r) => !NOT_OFFICIAL.test(new URL(r.url).hostname))
  return { facts: null, pages: [...official, ...results].map((r) => r.url).filter((u, i, a) => a.indexOf(u) === i).slice(0, 3), sources: [] }
}

/** The search chain: Wikidata, then OpenStreetMap (both may add to one card), then Mojeek when nothing was found. */
async function search(name, query, log, mode = 'name') {
  const steps = []
  let wd = await searchWikidata(name, query, log).catch((e) => (log?.(`wikidata failed: ${e instanceof Error ? e.message : e}`), null))
  // Mode 'card' (T-175): a misspelt name finds nothing — Wikipedia's own spelling suggestion is asked once (only the
  // name leaves, never the words around it), then Wikidata again with the suggested name.
  if (!wd && mode === 'card') {
    try {
      const j = await getJson(`https://fr.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=1&srinfo=suggestion&srsearch=${encodeURIComponent(name)}`)
      const suggested = str(j?.query?.searchinfo?.suggestion, 120) ?? str(j?.query?.search?.[0]?.title, 120)
      if (suggested && suggested.toLowerCase() !== name.toLowerCase()) {
        log?.(`wikipedia: spelling « ${suggested} » for « ${name} »`)
        await wait(400)
        wd = await searchWikidata(suggested, query, log)
        if (wd) wd.spelled = { name: suggested, url: `https://fr.wikipedia.org/w/index.php?search=${encodeURIComponent(name)}` }
      }
    // eslint-disable-next-line pem-i18n/no-silent-catch -- logged to the job's output; the card is looked up without the spelling
    } catch (e) {
      log?.(`wikipedia spelling failed: ${e instanceof Error ? e.message : e}`)
    }
  }
  if (wd) steps.push('wikidata')
  // A person who died: nothing more to look for.
  if (wd?.facts?.human && wd.facts.died) return { ...wd, engine: steps.join('+') }
  let osm = wd?.facts?.human ? null : await searchOsm(name, query, log).catch((e) => (log?.(`openstreetmap failed: ${e instanceof Error ? e.message : e}`), null))
  // Wikidata already gives the official site: an OSM place on another website is something else of the same name
  // (Perrotin's bookshop for the gallery, 2026-11-30).
  const host = (u) => {
    try {
      return new URL(u).hostname.replace(/^www\./, '')
    // eslint-disable-next-line pem-i18n/no-silent-catch -- a malformed address is no match
    } catch {
      return null
    }
  }
  const wdSite = wd?.pages?.find((u) => !NOT_OFFICIAL.test(new URL(u).hostname))
  if (osm && wdSite && osm.pages[0] && host(osm.pages[0]) !== host(wdSite)) {
    log?.('openstreetmap: another website than the official one — left out')
    osm = null
  }
  if (osm) steps.push('openstreetmap')
  let web = null
  if (!wd && !osm && MOJEEK_KEY) {
    web = await searchMojeek(query, log).catch((e) => (log?.(`mojeek failed: ${e instanceof Error ? e.message : e}`), null))
    if (web) steps.push('mojeek')
  }
  // No official site from any source: try the name as a web address (templon.com, galerieX.fr…). Only a page that
  // carries the name and an art word (or a word of the context) is kept, marked as found by its name.
  let guessed = null
  const known = [...(wd?.pages ?? []), ...(osm?.pages ?? []), ...(web?.pages ?? [])].some((u) => !NOT_OFFICIAL.test(new URL(u).hostname))
  if ((wd || osm) && !wd?.facts?.human && !known) {
    guessed = await guessSite(name, query, log)
    if (guessed) steps.push('adresse devinée')
  }
  if (!wd && !osm && !web) return null
  return {
    engine: steps.join('+'),
    socials: [...(wd?.socials ?? []), ...(osm?.socials ?? [])],
    people: wd?.people ?? [],
    profiles: wd?.profiles ?? [],
    guessed,
    spelled: wd?.spelled ?? null,
    facts: wd?.facts || osm?.facts ? { ...(osm?.facts ?? {}), ...(wd?.facts ?? {}), city: wd?.facts?.city ?? osm?.facts?.city ?? null, country: wd?.facts?.country ?? osm?.facts?.country ?? null } : null,
    pages: [...new Set([...(guessed ? [guessed] : []), ...(wd?.pages ?? []), ...(osm?.pages ?? []), ...(web?.pages ?? [])])],
    sources: [...(wd?.sources ?? []), ...(osm?.sources ?? [])],
    extraPages: osm?.page ? [osm.page] : [],
  }
}

/** The name tried as a web address: first one whose home page names it with an art word (or a context word). */
async function guessSite(name, context, log) {
  const slug = normText(name).replace(/[^a-z0-9]/g, '')
  if (slug.length < 3) return null
  const tries = [`${slug}.com`, `${slug}.fr`, `galerie${slug}.com`, `galerie${slug}.fr`, `${slug}gallery.com`, `${slug}.art`, `${slug}.gallery`]
  const words = contextWords(context, name)
  const ART = ['galerie', 'gallery', 'art', 'arts', 'musee', 'museum', 'atelier', 'exposition', 'exhibition', 'exhibitions', 'expositions', 'artiste', 'artist', 'artists', 'artistes']
  for (const host of tries) {
    try {
      const p = await readPage(`https://www.${host}/`)
      const head = normText(`${p.title ?? ''} ${p.text.slice(0, 4000)}`)
      if (head.includes(normText(name)) && [...ART, ...words].some((w) => hasWord(head, w))) {
        log?.(`site found by its name: ${p.url}`)
        return p.url
      }
    // eslint-disable-next-line pem-i18n/no-silent-catch -- most guesses do not exist; the next one is tried
    } catch {
      continue
    }
  }
  log?.('no site found by its name')
  return null
}

// ── Pages ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const decode = (s) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))

/** One page: its title, its visible text, the mailto: / tel: it carries, and its links (to find « contact »). */
async function readPage(url) {
  // The site's own rule first (robots.txt), then a public address only — this PC and the local network are never read.
  if (!(await robotsAllows(url))) throw new Error('robots.txt asks not to')
  const res = await fetchPublic(url, { headers: { 'User-Agent': UA, Accept: 'text/html' } })
  if (!res.ok) throw new Error(`${res.status}`)
  if (!/text\/html|application\/xhtml/i.test(res.headers.get('content-type') ?? '')) throw new Error('not a web page')
  const html = (await res.text()).slice(0, 600_000)
  const title = str(decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '').replace(/\s+/g, ' ')), 200)
  const mails = [...html.matchAll(/mailto:([^"'?>\s]+)/gi)].map((m) => decodeURIComponent(m[1]).toLowerCase())
  const tels = [...html.matchAll(/tel:([^"'>]+)/gi)].map((m) => decodeURIComponent(m[1]).trim())
  const links = [...html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: m[1], text: decode(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() }))
  const text = decode(
    html
      .replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr|address|footer|section)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
  return { url: res.url || url, title, text, mails, tels, links }
}

/** Social accounts a page links to (its own, not « share » buttons): platform + handle or profile URL, with the page. */
function socialsOf(page) {
  const out = []
  for (const l of page.links) {
    let u
    try {
      u = new URL(l.href, page.url)
    // eslint-disable-next-line pem-i18n/no-silent-catch -- a malformed link is skipped
    } catch {
      continue
    }
    const h = u.hostname.replace(/^www\./, '').toLowerCase()
    const seg = u.pathname.split('/').filter(Boolean)
    if (!seg.length || /share|sharer|intent|dialog|plugins|hashtag|explore|p$|reel/i.test(seg[0])) continue
    const handle = seg[0].replace(/^@/, '')
    if (h === 'instagram.com') out.push({ platform: 'Instagram', handle })
    else if (h === 'facebook.com' || h === 'fr-fr.facebook.com') out.push({ platform: 'Facebook', handle: /^(pages|profile\.php|people|groups)$/i.test(seg[0]) ? u.href : handle })
    else if (h === 'x.com' || h === 'twitter.com') out.push({ platform: 'X', handle })
    else if (h.endsWith('linkedin.com') && (seg[0] === 'company' || seg[0] === 'in') && seg[1]) out.push({ platform: 'LinkedIn', handle: `https://www.linkedin.com/${seg[0]}/${seg[1]}` })
    else if (h === 'vimeo.com') out.push({ platform: 'Vimeo', handle })
    else if (h === 'behance.net') out.push({ platform: 'Behance', handle })
    else if (h.endsWith('pinterest.com') || h.endsWith('pinterest.fr')) out.push({ platform: 'Pinterest', handle })
  }
  return out.map((x) => ({ ...x, source: page.url }))
}

/** The site's contact / visit page, when its home page links to one on the same site. */
const CONTACT_RE = /contact|kontakt|contacto|contatti|visit|infos?-pratiques|acc[eè]s|about|a-propos|qui-sommes/i
/** A team page: who runs the place (Pem 2026-11-30 « can we get the person in charge? »). */
const TEAM_RE = /team|[eé]quipe|equipo|staff|organigram|direction|gouvernance|governance|qui[eé]nes-somos|chi-siamo|people/i

function contactLink(page, re = CONTACT_RE) {
  const base = new URL(page.url)
  for (const l of page.links) {
    if (!re.test(`${l.href} ${l.text}`)) continue
    try {
      const u = new URL(l.href, base)
      if (u.hostname === base.hostname && /^https?:$/.test(u.protocol) && u.href !== page.url) return u.href
    // eslint-disable-next-line pem-i18n/no-silent-catch -- a malformed link on someone else's page is skipped
    } catch {
      continue
    }
  }
  return null
}

/** Reads the official pages (and each one's contact page), at most MAX_PAGES. */
async function readPages(urls, log) {
  const read = []
  const seen = new Set()
  for (const url of urls) {
    if (read.length >= MAX_PAGES) break
    if (!url || seen.has(url)) continue
    seen.add(url)
    try {
      const p = await readPage(url)
      read.push(p)
      log?.(`read ${p.url} (${p.text.length} characters)`)
      if (NOT_OFFICIAL.test(new URL(p.url).hostname)) continue
      // Its contact page and its team page, as linked from it. A home page built in the browser prints almost nothing
      // to a program (perrotin.com, 2026-11-30): then the usual contact addresses are tried on the same site.
      const origin = new URL(p.url).origin
      const thin = p.text.length < 300
      const more = [
        contactLink(p),
        contactLink(p, TEAM_RE),
        ...(thin ? [`${origin}/contact`, `${origin}/en/contact`, `${origin}/fr/contact`, `${origin}/contact-us`] : []),
      ].filter(Boolean)
      for (const m of more) {
        if (seen.has(m) || read.length >= MAX_PAGES) continue
        seen.add(m)
        try {
          const c = await readPage(m)
          if (c.text.length < 120) continue
          read.push(c)
          log?.(`read ${c.url} (${c.text.length} characters)`)
          if (thin) break
        // eslint-disable-next-line pem-i18n/no-silent-catch -- logged to the job's output; the other pages are still read
        } catch (e) {
          log?.(`not read ${m}: ${e instanceof Error ? e.message : e}`)
        }
      }
    // eslint-disable-next-line pem-i18n/no-silent-catch -- logged to the job's output; the other pages are still read
    } catch (e) {
      log?.(`not read ${url}: ${e instanceof Error ? e.message : e}`)
    }
  }
  return read
}

// ── The local model ───────────────────────────────────────────────────────────────────────────────────────────────

async function requireModel() {
  const res = await fetch(`${ollamaBaseUrl()}/api/tags`, { signal: AbortSignal.timeout(5000) })
  const names = res.ok ? ((await res.json()).models ?? []).map((m) => m.name ?? '') : []
  if (!names.some((n) => n === WEB_MODEL || n === `${WEB_MODEL}:latest`)) {
    throw new Error(`model ${WEB_MODEL} is not on this PC (it is never downloaded automatically) — set AI_WEB_MODEL to an installed model`)
  }
}

const PROMPT = `You fill a contact card for an artist's studio from official web pages about one subject.
Answer with JSON only, in this exact shape (null or [] when absent):
{"kind": "person" | "institution" | "gallery" | "museum" | "other",
 "summary": "one short sentence in French or English (never another language): who or what the SUBJECT is — its trade or field and its town (« <trade or field> in <town>. »); never a description of the web pages themselves",
 "prenom": string|null, "nom": string|null, "institution": string|null,
 "emails": [string], "phones": [string],
 "addresses": [{"adresse": string|null, "code_postal": string|null, "ville": string|null, "pays": string|null}],
 "websites": [string],
 "people": [{"name": string, "role": string}]}
Rules:
- "people": the persons in charge the pages NAME (director, founder, curator, press, partner…), with their role in French, as printed. Never a visitor, an artist shown, or anyone not named on the pages.
- Copy emails, phones, street, postcode, city and web addresses EXACTLY as printed on the pages, never invented, never translated. Keep every one the pages print (main desk, press, visits…).
- A person: "prenom" + "nom" (and "institution" if they work for one). An organisation: "institution" only.
- "pays" in French (Espagne, Royaume-Uni, États-Unis…).`

async function askModel(subject, facts, pages) {
  const parts = [`SUBJECT: ${subject}`]
  if (facts) parts.push(`FACTS (Wikidata): ${JSON.stringify(facts)}`)
  for (const p of pages) {
    parts.push(`PAGE ${p.url}${p.title ? ` — ${p.title}` : ''}\n${p.text.slice(0, PAGE_CHARS)}${p.mails.length ? `\nmailto: ${[...new Set(p.mails)].join(', ')}` : ''}${p.tels.length ? `\ntel: ${[...new Set(p.tels)].join(', ')}` : ''}`)
  }
  const res = await fetch(`${ollamaBaseUrl()}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
    body: JSON.stringify({
      model: WEB_MODEL,
      stream: false,
      format: 'json',
      options: { temperature: 0, num_ctx: 8192 },
      messages: [
        { role: 'system', content: PROMPT },
        { role: 'user', content: parts.join('\n\n') },
      ],
    }),
  })
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`)
  const body = await res.json()
  try {
    return JSON.parse(body?.message?.content ?? '')
  } catch {
    throw new Error(`model answer is not JSON: ${String(body?.message?.content ?? '').slice(0, 200)}`)
  }
}

/**
 * The card's one-line description in French or English (Kaizen #56, Pem 2026-11-30: « English or French are both fine »;
 * the 4B model once answered in Spanish). Another language → the model is asked once to put it in French; still not
 * French or English → no description (logged), never a sentence Pem cannot read. A sentence about the web page instead
 * of the subject (Kaizen #67) → no description (logged).
 */
async function summaryFrEn(summary, log) {
  if (!summary) return summary
  // Kaizen #67: « Contact page for Evans, providing contact information… » says nothing about the shop → no description.
  if (summaryAboutPage(summary)) {
    log?.(`description dropped: it describes the web page, not the subject (« ${summary.slice(0, 80)} »)`)
    return null
  }
  if (summaryOk(summary)) return summary
  try {
    const res = await fetch(`${ollamaBaseUrl()}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(MODEL_TIMEOUT_MS),
      body: JSON.stringify({
        model: WEB_MODEL,
        stream: false,
        format: 'json',
        options: { temperature: 0 },
        messages: [
          { role: 'system', content: 'Translate the sentence into French. Keep names as written. Answer JSON only: {"summary": string}' },
          { role: 'user', content: summary },
        ],
      }),
    })
    if (!res.ok) throw new Error(`Ollama ${res.status}`)
    const again = str(JSON.parse((await res.json())?.message?.content || '{}')?.summary, 400)
    if (again && summaryOk(again) && !summaryAboutPage(again)) return again
    log?.(`description dropped: not French or English (« ${summary.slice(0, 80)} »)`)
  // eslint-disable-next-line pem-i18n/no-silent-catch -- logged to the job's output; the card is still proposed, without a description
  } catch (e) {
    log?.(`description dropped: not French or English, and the retry failed (${e instanceof Error ? e.message : e})`)
  }
  return null
}

/** The first page that prints `needle` (already lower-case); null when none. */
function pageWith(pages, needle, digitsOnly = false) {
  for (const p of pages) {
    const hay = `${p.text}\n${p.mails.join(' ')}\n${p.tels.join(' ')}`.toLowerCase()
    if (digitsOnly ? hay.replace(/\D/g, '').includes(needle) : hay.includes(needle)) return p.url
  }
  return null
}

/**
 * Only what the pages really print: an email / phone the model gives is kept when it is in a page (digits for phones).
 * Every value carries `source`: the page it was read on (Pem 2026-11-30 « what found what »).
 */
function asPrinted(j, pages, facts, siteUrls) {
  const all = pages.map((p) => `${p.text}\n${p.mails.join(' ')}\n${p.tels.join(' ')}`).join('\n').toLowerCase()
  const digits = all.replace(/[^\d]/g, ' ')
  const arr = (v) => (Array.isArray(v) ? v : [])
  const emails = [...new Set([...arr(j.emails).map((e) => String(e).trim().toLowerCase()), ...pages.flatMap((p) => p.mails)])]
    .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && all.includes(e))
    .slice(0, 8)
  const phones = [...new Set([...arr(j.phones).map((p) => String(p).trim()), ...pages.flatMap((p) => p.tels)])]
    .filter((p) => {
      const d = p.replace(/\D/g, '')
      return d.length >= 6 && digits.replace(/\s+/g, '').includes(d.slice(-8))
    })
    // « 917911370 » and « +34917911370 » are one number (same rule as lib/ai-card-suggestion.ts samePhone): the longer kept.
    .sort((a, b) => b.length - a.length)
    .filter((p, i, list) => list.findIndex((q) => q.replace(/\D/g, '').slice(-9) === p.replace(/\D/g, '').slice(-9)) === i)
    .slice(0, 8)
  const addresses = arr(j.addresses)
    .map((a) => ({ label: 'Travail', adresse: str(a?.adresse), code_postal: str(a?.code_postal, 20), ville: str(a?.ville) ?? str(facts?.city), pays: str(a?.pays) ?? str(facts?.country) }))
    .filter((a) => (a.adresse && all.includes(a.adresse.toLowerCase().slice(0, 12))) || (!a.adresse && (a.ville || a.pays)))
    .slice(0, 4)
  if (!addresses.length && (facts?.city || facts?.country)) addresses.push({ label: 'Travail', adresse: null, code_postal: null, ville: str(facts.city), pays: str(facts.country) })
  const sameSite = (u) => u.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '')
  const websites = [...siteUrls, ...arr(j.websites).map((w) => String(w).trim())]
    .filter((u) => /^https?:\/\/[^\s]+$/i.test(u) && !NOT_OFFICIAL.test(new URL(u).hostname))
    .filter((u, i, list) => list.findIndex((v) => sameSite(v) === sameSite(u)) === i)
    .slice(0, 4)
    .map((url) => ({ url, label: 'Site' }))
  const socials = pages
    .flatMap(socialsOf)
    .filter((x, i, list) => list.findIndex((y) => y.platform === x.platform && y.handle.toLowerCase() === x.handle.toLowerCase()) === i)
    .slice(0, 8)
  // Persons in charge: only a name the pages print.
  const people = arr(j.people)
    .map((x) => ({ name: str(x?.name, 120), role: str(x?.role, 80) }))
    .filter((x) => x.name && x.name.split(/\s+/).length >= 2)
    .map((x) => ({ ...x, source: pageWith(pages, x.name.toLowerCase()) }))
    .filter((x) => x.source)
    .slice(0, 8)
  return {
    prenom: str(j.prenom),
    nom: str(j.nom),
    institution: str(j.institution),
    role: null,
    notes: null,
    emails: emails.map((email) => ({ email, label: 'Travail', source: pageWith(pages, email) })),
    phones: phones.map((phone) => ({ country_code: null, phone, label: 'Travail', source: pageWith(pages, phone.replace(/\D/g, '').slice(-8), true) })),
    addresses: addresses.map((a) => ({ ...a, source: a.adresse ? pageWith(pages, a.adresse.toLowerCase().slice(0, 12)) : facts?.wikidata ?? facts?.openstreetmap ?? null })),
    websites: websites.map((w) => ({ ...w, source: pages.find((p) => p.url.startsWith(w.url.replace(/\/+$/, '')))?.url ?? facts?.wikidata ?? facts?.openstreetmap ?? null })),
    socials,
    people,
  }
}

// ── The two modes ─────────────────────────────────────────────────────────────────────────────────────────────────

/** An `@name` looked up. Returns the `result` the desk reads (lib/ai-web-suggestion.ts). */
export async function lookUpName(name, context, log, mode = 'name') {
  const query = String(context || name).replace(/\s+/g, ' ').trim().slice(0, 200)
  await requireModel()
  const found = await search(name, query, log, mode)
  const base = { mode: 'name', query, engine: found?.engine ?? (MOJEEK_KEY ? 'wikidata+openstreetmap+mojeek' : 'wikidata+openstreetmap'), model: WEB_MODEL }
  if (!found) return { ...base, verdict: 'nothing', kind: null, summary: null, contact: null, sources: [] }
  // A person with a date of death is nobody to write to (Pem 28/11: « artiste historique », no card).
  if (found.facts?.human && found.facts.died) {
    return {
      ...base,
      verdict: 'historical',
      kind: 'person',
      summary: [found.facts.label, found.facts.description].filter(Boolean).join(' — '),
      // Pem 2026-11-30: « birth date and death date would be good ».
      born: found.facts.born ?? null,
      died: found.facts.died === 'oui' ? null : found.facts.died,
      contact: null,
      sources: found.sources,
      // Mode 'card' still builds proposals from a historical person (name, dates, who they are, other names).
      ...(mode === 'card' ? { facts: found.facts, spelled: found.spelled } : {}),
    }
  }
  const pages = [...(found.extraPages ?? []), ...(await readPages(found.pages, log))]
  const j = await askModel(`${name} (written as: « ${query} »)`, found.facts, pages)
  const officialSites = pages.map((p) => p.url).filter((u) => !NOT_OFFICIAL.test(new URL(u).hostname)).map((u) => new URL(u).origin)
  const sources = [
    ...found.sources,
    ...pages.filter((p) => !found.sources.some((s) => s.url === p.url)).map((p) => ({ url: p.url, title: p.title, ...(found.guessed && p.url.startsWith(new URL(found.guessed).origin) ? { guessed: true } : {}) })),
  ]
  const kind = ['person', 'institution', 'gallery', 'museum', 'other'].includes(j?.kind) ? j.kind : null
  // The verdict is decided here, the model only fills fields (a 4B model answered « nothing » on the Thyssen's own
  // pages, 2026-11-30): a card when a name or a way to reach it is there. « Historical » is decided above, from a
  // Wikidata date of death only — the model called Julie Mehretu (living) historical on 2026-11-30.
  const contact = asPrinted(j, pages, found.facts, [...new Set(officialSites)].slice(0, 1))
  // An organisation has no first / last name (the model put « Thyssen-Bornemisza » there on 2026-11-30).
  if (kind && kind !== 'person' && contact.institution) {
    contact.prenom = null
    contact.nom = null
  }
  if (!contact.prenom && !contact.nom && !contact.institution) {
    if (found.facts?.label && !found.facts.human) contact.institution = found.facts.label
    else if (found.facts?.label) contact.nom = found.facts.label
  }
  // Wikidata / OSM socials and people first (the record), then what the pages link to and name.
  const key = (x) => `${x.platform}|${String(x.handle).toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '')}`
  contact.socials = [...(found.socials ?? []), ...contact.socials].filter((x, i, l) => l.findIndex((y) => key(y) === key(x)) === i).slice(0, 8)
  contact.people = [...(found.people ?? []), ...contact.people].filter((x, i, l) => l.findIndex((y) => y.name.toLowerCase() === x.name.toLowerCase()) === i).slice(0, 8)
  // Artfacts / Artsy profile links (from Wikidata), kept as web addresses labelled with their site.
  for (const pr of found.profiles ?? []) if (!contact.websites.some((w) => w.url === pr.url)) contact.websites.push(pr)
  const verdict = contact.prenom || contact.nom || contact.institution || contact.emails.length || contact.phones.length ? 'contact' : 'nothing'
  return { ...base, verdict, kind, summary: await summaryFrEn(str(j?.summary, 400), log), contact: verdict === 'contact' ? contact : null, sources, ...(mode === 'card' ? { facts: found.facts, spelled: found.spelled } : {}) }
}

/** A contact's own web addresses re-read. */
export async function rereadSites(urls, subject, log) {
  await requireModel()
  const pages = await readPages(urls, log)
  const base = { mode: 'site', query: null, engine: 'site', model: WEB_MODEL }
  if (!pages.length) throw new Error('no page could be read')
  const j = await askModel(`${subject} — the contact's own website`, null, pages)
  const contact = asPrinted({ ...j, prenom: null, nom: null, institution: null }, pages, null, [])
  const has = contact.emails.length || contact.phones.length || contact.addresses.some((a) => a.adresse) || contact.socials.length || contact.people.length
  return { ...base, verdict: has ? 'contact' : 'nothing', kind: str(j?.kind, 40), summary: await summaryFrEn(str(j?.summary, 400), log), contact: has ? contact : null, sources: pages.map((p) => ({ url: p.url, title: p.title })) }
}

/**
 * « Relire son site », on a rhythm (Pem 2026-11-30, the recommendation he chose): every contact with a web address
 * once a year, and sooner — after 30 days — while the contact is in an open follow-up (Suivi « prévue » or
 * « en cours », the app's own « open » set, as the process's contact or one of its people), so the address is fresh
 * before Pem writes. At most SITE_PER_PASS jobs a pass, follow-ups first: the first year spreads over the passes.
 * Never piles up (flow review 2026-11-30): a contact whose last re-read is not decided yet is skipped, nothing is
 * queued while SITE_OPEN_MAX re-reads wait for Pem, a re-read with nothing new closes itself (runWebJob), and the
 * watch mode asks once a day. Plain page reads of the contact's own site: no search service is asked (Nominatim's
 * policy forbids periodic use; it is not used here). Returns how many were queued.
 */
const SITE_PER_PASS = 2
const SITE_OPEN_MAX = 4
const DAY_MS = 24 * 3600_000
let lastScheduleAt = 0
const YEAR_MS = 365 * 24 * 3600_000
const FOLLOW_UP_MS = 30 * 24 * 3600_000
/** The mark of a card look that failed on an outside refusal (429, time-out): queued again by requeueCardLooks. */
export const CARD_RETRY_MARK = 'outside source busy — will try again'

/**
 * A card look that failed on an outside refusal is queued again on a later pass (T-175: Wikipedia's 429 on « Henri
 * Ward », 02/12): at most 3 tries, at least 45 minutes apart (the hourly pass spaces them). Service role, start of a pass.
 */
export async function requeueCardLooks(sb, log) {
  const before = new Date(Date.now() - 45 * 60 * 1000).toISOString()
  const { data, error } = await sb
    .from('ai_job')
    .select('id, payload, result')
    .eq('kind', 'web')
    .eq('status', 'failed')
    .is('decision', null)
    .lt('done_at', before)
    .eq('payload->>mode', 'card')
    .limit(20)
  if (error) return log?.(`card looks to retry: read failed: ${error.message}`)
  for (const j of data ?? []) {
    const tries = Number(j.payload?.tries ?? 0)
    if (!String(j.result?.log ?? '').startsWith(CARD_RETRY_MARK) || tries >= 3) continue
    const { error: e } = await sb
      .from('ai_job')
      .update({ status: 'waiting', error: null, done_at: null, payload: { ...j.payload, tries: tries + 1 } })
      .eq('id', j.id)
      .eq('status', 'failed')
    log?.(e ? `card look ${j.id}: queue again failed: ${e.message}` : `card look ${j.id}: queued again (try ${tries + 2})`)
  }
}

export async function scheduleSiteRereads(sb, log, { daily = false } = {}) {
  if (daily && Date.now() - lastScheduleAt < DAY_MS) return 0
  lastScheduleAt = Date.now()
  const [sites, open, links, jobs] = await Promise.all([
    sb.from('contact_websites').select('contact_id, Contact!inner(archived_at)').is('Contact.archived_at', null).limit(5000),
    sb.from('suivi_process').select('id, contact_id').in('statut', ['prevue', 'en_cours']).limit(1000),
    sb.from('event_contact').select('contact_id, process_id').limit(5000),
    sb.from('ai_job').select('target_id, created_at, status, decision').eq('kind', 'web').eq('payload->>mode', 'site').order('created_at', { ascending: false }).limit(5000),
  ])
  const err = sites.error ?? open.error ?? links.error ?? jobs.error
  if (err) {
    log?.(`site re-reads not scheduled: ${err.message}`)
    return 0
  }
  const withSite = new Set((sites.data ?? []).map((r) => Number(r.contact_id)))
  const openIds = new Set((open.data ?? []).map((p) => p.id))
  const followed = new Set([
    ...(open.data ?? []).map((p) => Number(p.contact_id)).filter((x) => x > 0),
    ...(links.data ?? []).filter((l) => openIds.has(l.process_id)).map((l) => Number(l.contact_id)).filter((x) => x > 0),
  ])
  // Re-reads waiting for Pem (read, not decided): above SITE_OPEN_MAX nothing more is asked.
  const undecided = (jobs.data ?? []).filter((j) => (j.status === 'done' || j.status === 'waiting' || j.status === 'running') && j.decision == null)
  if (undecided.length >= SITE_OPEN_MAX) {
    log?.(`site re-reads: ${undecided.length} wait for a decision — none queued`)
    return 0
  }
  const pendingFor = new Set(undecided.map((j) => Number(j.target_id)))
  const last = new Map()
  for (const j of jobs.data ?? []) {
    const id = Number(j.target_id)
    if (id > 0 && !last.has(id)) last.set(id, new Date(j.created_at).getTime())
  }
  const now = Date.now()
  const NEVER = Number.MAX_SAFE_INTEGER
  const due = [...withSite]
    // A contact whose last re-read is still waiting, running or undecided is not asked again.
    .filter((id) => !pendingFor.has(id))
    .map((id) => {
      const age = last.has(id) ? now - last.get(id) : NEVER
      // 'first' = never read (Kaizen #46: the desk says why a site was read).
      const why = followed.has(id) && age > FOLLOW_UP_MS ? 'follow-up' : age === NEVER ? 'first' : age > YEAR_MS ? 'yearly' : null
      return { id, why, age }
    })
    .filter((x) => x.why)
    // Follow-ups first, then the oldest reading (never read first).
    .sort((a, b) => ((a.why === 'follow-up') === (b.why === 'follow-up') ? b.age - a.age : a.why === 'follow-up' ? -1 : 1))
    .slice(0, Math.min(SITE_PER_PASS, SITE_OPEN_MAX - undecided.length))
  let queued = 0
  for (const d of due) {
    const { error } = await sb.from('ai_job').insert({ kind: 'web', target_id: String(d.id), payload: { mode: 'site', contact_id: d.id, why: d.why } })
    if (error && error.code !== '23505') log?.(`site re-read of #${d.id} not queued: ${error.message}`)
    else if (!error) queued += 1
  }
  if (queued) log?.(`site re-reads queued: ${queued} (${due.map((d) => `#${d.id} ${d.why}`).join(', ')})`)
  return queued
}

/**
 * How many values of a site reading the contact does not have yet (same tests as lib/ai-card-suggestion.ts, which
 * leaves socials out: the pages cite other people's accounts too, Kaizen #50, and a count of those kept cards open for
 * « Rien de nouveau »).
 */
async function newForContact(sb, id, c) {
  const [{ data: k }, e, p, w, a] = await Promise.all([
    sb.from('Contact').select('Email, "Téléphone1", "Téléphone2", Adresse').eq('ContactID', id).maybeSingle(),
    sb.from('contact_emails').select('email').eq('contact_id', id),
    sb.from('contact_phones').select('phone').eq('contact_id', id),
    sb.from('contact_websites').select('url').eq('contact_id', id),
    sb.from('contact_place_lines').select('adresse').eq('contact_id', id),
  ])
  const low = (x) => String(x ?? '').trim().toLowerCase()
  const d9 = (x) => String(x ?? '').replace(/\D/g, '').slice(-9)
  const site = (x) => low(x).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '')
  const street = (x) => low(x).normalize('NFD').replace(/[^a-z0-9]/g, '')
  const emails = new Set([k?.Email, ...(e.data ?? []).map((r) => r.email)].filter(Boolean).map(low))
  const phones = new Set([k?.Téléphone1, k?.Téléphone2, ...(p.data ?? []).map((r) => r.phone)].filter(Boolean).map(d9))
  const sites = new Set((w.data ?? []).map((r) => site(r.url)))
  const streets = new Set([k?.Adresse, ...(a.data ?? []).map((r) => r.adresse)].filter(Boolean).map(street))
  return (
    c.emails.filter((x) => !emails.has(low(x.email))).length +
    c.phones.filter((x) => !phones.has(d9(x.phone))).length +
    c.websites.filter((x) => !sites.has(site(x.url))).length +
    c.addresses.filter((x) => x.adresse && !streets.has(street(x.adresse))).length
  )
}

/** The agent's entry point (index.mjs dispatch): { code, out, result }. */
export async function runWebJob(sb, job, log) {
  const p = job.payload ?? {}
  try {
    if (p.mode === 'name') {
      const name = str(p.name, 80)
      if (!name) return { code: 1, out: 'refused: no name' }
      const r = await lookUpName(name, str(p.context, 300), log)
      return { code: 0, out: `${r.verdict} (${r.sources.length} source(s))`, result: r }
    }
    if (p.mode === 'site') {
      const id = Number(p.contact_id ?? job.target_id)
      if (!Number.isInteger(id) || id <= 0) return { code: 1, out: 'refused: no contact' }
      const [{ data: sites, error }, { data: c }] = await Promise.all([
        sb.from('contact_websites').select('url').eq('contact_id', id).limit(3),
        sb.from('Contact').select('"Prénom", Nom, NomInstitution').eq('ContactID', id).maybeSingle(),
      ])
      if (error) return { code: 1, out: `contact sites: ${error.message}` }
      const urls = (sites ?? []).map((s) => String(s.url ?? '').trim()).map((u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`)).filter((u) => /^https?:\/\/[^\s]+$/i.test(u))
      if (!urls.length) return { code: 1, out: 'refused: the contact has no web address' }
      const subject = [c?.Prénom, c?.Nom].filter(Boolean).join(' ') || c?.NomInstitution || `#${id}`
      const r = await rereadSites(urls, subject, log)
      // Nothing the contact does not have already: the re-read closes itself (no review for Pem to dismiss).
      const fresh = r.contact ? await newForContact(sb, id, r.contact) : 0
      if (!fresh) return { code: 0, out: `nothing new on the site — closed by the PC (${r.sources.length} page(s))`, result: { ...r, verdict: 'nothing', contact: null }, decision: 'rejected' }
      return { code: 0, out: `${fresh} new value(s) (${r.sources.length} page(s))`, result: r }
    }
    if (p.mode === 'card') {
      // « + Personne » / « + Référence » (Kaizen #92 a, queue_card_lookup): the NEW card's name searched like an @name;
      // its result never makes a card — what the card lacks is offered on THIS card, as a site re-read is.
      const id = Number(p.contact_id)
      const name = str(p.name, 80)
      if (!Number.isInteger(id) || id <= 0 || !name) return { code: 1, out: 'refused: no contact or no name' }
      // The card as it is now, and what Pem refused on earlier looks at it (never proposed again). The `decisions`
      // column may not exist yet: its error reads as « none ».
      const [{ data: c, error: ce }, w, em, ph, prev] = await Promise.all([
        sb.from('Contact').select('"Prénom", Nom, NomInstitution, born_on, died_on, Notes, other_names').eq('ContactID', id).maybeSingle(),
        sb.from('contact_websites').select('url').eq('contact_id', id),
        sb.from('contact_emails').select('email').eq('contact_id', id),
        sb.from('contact_phones').select('phone').eq('contact_id', id),
        sb.from('ai_job').select('decisions').eq('kind', 'web').eq('target_id', `card:${id}`),
      ])
      if (ce) return { code: 1, out: `card read: ${ce.message}` }
      const card = {
        prenom: c?.Prénom ?? null,
        nom: c?.Nom ?? null,
        institution: c?.NomInstitution ?? null,
        born_on: c?.born_on ?? null,
        died_on: c?.died_on ?? null,
        notes: c?.Notes ?? null,
        other_names: c?.other_names ?? [],
        websites: (w.data ?? []).map((r) => r.url),
        emails: (em.data ?? []).map((r) => r.email),
        phones: (ph.data ?? []).map((r) => r.phone),
      }
      const refused = refusedFrom(prev.error ? [] : (prev.data ?? []).map((r) => r.decisions))
      // Only the name is searched (a glued « JamesTurrell » split first); the words around it stay on this PC.
      // No context passed: the outside query (Wikidata, Wikipedia, OSM, Mojeek) is the name alone — only the name leaves the PC (T-175, Pem 02/12).
      // An outside source that refused or failed (« wikipedia spelling failed: … 429 ») is not « nothing found »: with no
      // proposal the look fails « will try again », and index.mjs (requeueCardLooks) queues it on a later pass.
      const troubles = []
      const tlog = (m, ...rest) => {
        if (typeof m === 'string' && / failed: /.test(m)) troubles.push(m)
        return log?.(m, ...rest)
      }
      const r = await lookUpName(splitGlued(name), '', tlog, 'card')
      const proposals = buildProposals(card, r, refused)
      if (!proposals.length && troubles.length) return { code: 1, out: `${CARD_RETRY_MARK}: ${troubles.join(' · ').slice(0, 300)}` }
      if (!proposals.length) return { code: 0, out: `nothing found for the card — closed by the PC (${r.sources.length} source(s))`, result: { ...r, mode: 'card', verdict: 'nothing', contact: null, proposals }, decision: 'rejected' }
      return { code: 0, out: `${proposals.length} proposal(s) for the card`, result: { ...r, mode: 'card', proposals } }
    }
    return { code: 1, out: `refused: unknown mode ${String(p.mode)}` }
  // eslint-disable-next-line pem-i18n/no-silent-catch -- the job is marked failed with this message (Bureau IA shows it)
  } catch (e) {
    return { code: 1, out: e instanceof Error ? e.message : String(e) }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const log = (...a) => console.log(...a)
  const at = process.argv.indexOf('--try-name')
  const site = process.argv.indexOf('--try-site')
  if (at > -1) console.log(JSON.stringify(await lookUpName(process.argv[at + 1], process.argv[at + 2] ?? process.argv[at + 1], log), null, 1))
  else if (site > -1) console.log(JSON.stringify(await rereadSites([process.argv[site + 1]], process.argv[site + 1], log), null, 1))
  else console.log('usage: --try-name "<name>" "<words around it>" | --try-site <url>')
}
