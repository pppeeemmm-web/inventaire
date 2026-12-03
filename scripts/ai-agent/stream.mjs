/**
 * Stream colours (`ai_job` kind 'stream', supabase/sql/stream_mark.sql), on the studio PC. Design:
 * docs/archive/design/2026-11-30/StreamDecide.md §2 (Pem 30/11: « I'll trust your guesses, but I will be able to change them »).
 *
 * Each pass, scheduleStreamGuesses() looks for items of the Journal stream with no colour of any kind and no guess yet
 * — a written note, a voice note, a scan read by this PC, a research note — oldest first, at most 20, and queues one
 * job each. runStreamJob() reads the item's text, works out the signals it can read itself (a `#work` / `#idea` link,
 * words about the app…), asks the local model only when they do not settle it, checks the answer, and writes the
 * colour through the database door guess_stream_mark — which refuses when Pem (or a team member) has set a colour by
 * hand. « ? » (nothing points anywhere, the model is not sure, or its answer is not usable twice — the second time
 * asked with a JSON schema) writes no colour: the job alone records it, as done.
 * Nothing leaves the PC: the reading is the local Ollama model.
 *
 *   node scripts/ai-agent/stream.mjs --try "<text>" [--work] [--idea]   signals + guess for one text, writes nothing
 *   node scripts/ai-agent/stream.mjs --try-cases                        the test cases of StreamDecide §3: expected vs got
 */
import { fileURLToPath } from 'node:url'
// Loads .env.local (Ollama port) before anything below reads it.
import '../embed-worker/supabase-admin.mjs'
import { ollamaBaseUrl } from '../embed-worker/ollama-client.mjs'
import { guessReminder } from './reminder-guess.mjs'

export const STREAM_MODEL = process.env.AI_STREAM_MODEL?.trim() || 'gemma3:4b'
const STREAMS = ['creation', 'business', 'operations']
const PER_PASS = 20
// Rows read per page (keeps each id list in one request short), pages per kind and pass, failed runs per item and day.
const PAGE = Number(process.env.AI_STREAM_PAGE) || 100 // (AI_STREAM_PAGE: a small page, for tests on the copy)
const MAX_PAGES = 50
const MAX_FAILS = 3
const DAY_MS = 86_400_000
const MAX_TEXT = 3000
const SURE_MIN = 0.6
const TIMEOUT_MS = 120_000
// lib/journal/nothing-heard.ts: a voice note with no words yet.
const PLACEHOLDERS = new Set(['(rien entendu)', '(transcription à venir)'])

// ── Step A: what the program reads itself ────────────────────────────────────────────────────────────────────────
// Each: [kind, stream, weight, test on the lower-cased text]. Kinds only are stored with the job (never a name).
// Whole words with a letter-aware edge (JavaScript's \b does not count « é » as a letter).
const words = (...w) => new RegExp(`(?<![\\p{L}\\d])(?:${w.join('|')})(?![\\p{L}\\d])`, 'u')
const WORD_SIGNALS = [
  ['word_app', 'operations', 'strong', words('/hub', 'apps?', 'bugs?', 'écrans?', 'data', 'serv(?:er|eur)s?', 'sauvegardes?', 'bureau ia', 'remind me', 'rappelle[- ]moi')],
  ['word_auction', 'business', 'medium', words('subastas?', 'ench[eè]res?', 'auctions?', "christie'?s", "sotheby'?s", 'drouot', 'adjug[ée]e?s?')],
  ['word_sale', 'business', 'medium', words('ventes?', 'prix', 'factures?', 'devis', 'payée?s?', 'acomptes?', 'collectionneurs?', 'acheteurs?', 'candidatures?', 'appel à projets', 'transport', 'contrats?', 'sales?', 'prices?', 'invoices?', 'buyers?', 'collectors?')],
  ['word_making', 'creation', 'medium', words('peintures?', 'peindre', 'toiles?', 'couleurs?', 'gestes?', 'lumi[eè]res?', 'ombres?', 'reflets?', 'r[ée]fraction', 'pigments?', 'huiles?', 'glacis', 'couches?', 'cadres?', 'titres?', 's[ée]ries?', 'composition', 'paintings?', 'colou?rs?', 'layers?', 'canvas', 'brush(?:es)?')],
  ['word_admin', 'operations', 'medium', words('commande de matériel', 'fournisseurs?', 'stocks?', 'impôts?', 'banque', 'urssaf', "assurance (?:de l')?atelier", 'supplies')],
]
// A gallery / museum handle written right after another artist's name: a show seen (Pem 30/11, « James Turrell
// @AlmineRech »).
const ARTIST_AT_VENUE = /(?:^|\n)\s*\p{Lu}[\p{L}'’.-]+(?:\s+\p{Lu}[\p{L}'’.-]+){0,3}\s+@[\p{L}\d_.-]{2,}/u

/** The signals of one item. links = { work, idea, supplier } (booleans); folder = the Vault folder, if any. */
export function signalsOf(text, links = {}, folder = null) {
  const out = []
  const low = text.toLowerCase()
  if (links.work) out.push({ kind: 'link_work', stream: 'creation', weight: 'strong' })
  if (links.idea) out.push({ kind: 'link_idea', stream: 'creation', weight: 'strong' })
  if (ARTIST_AT_VENUE.test(text)) out.push({ kind: 'artist_at_venue', stream: 'creation', weight: 'strong' })
  for (const [kind, stream, weight, re] of WORD_SIGNALS) if (re.test(low)) out.push({ kind, stream, weight })
  if (links.supplier) out.push({ kind: 'link_supplier', stream: 'operations', weight: 'medium' })
  const f = (folder ?? '').toLowerCase()
  if (/lettre|facture|contrat|courrier|invoice|letter|contract/.test(f)) out.push({ kind: 'folder_business', stream: 'business', weight: 'medium' })
  else if (/recherche|manuel|research|manual/.test(f)) out.push({ kind: 'folder_research', stream: 'operations', weight: 'medium' })
  return out
}

/** Settled without the model: one stream has a strong signal and no other stream has any. */
function settledAlone(signals) {
  const strong = new Set(signals.filter((s) => s.weight === 'strong').map((s) => s.stream))
  const all = new Set(signals.map((s) => s.stream))
  return strong.size === 1 && all.size === 1 ? [...strong] : null
}

// ── Step B: the local model ──────────────────────────────────────────────────────────────────────────────────────
const SYSTEM = `You sort one note of an artist's studio journal into streams. The note may be French or English.
Streams:
- creation: making the work and its thinking — painting, colour, technique, materials, titles, series, ideas,
  reflections (on art or on systems in general), what the artist saw, read or photographed as food for the work,
  shows of other artists seen.
- business: the work going out to people — galleries and shows for the artist's own work, sales, prices,
  collectors, calls for entries, transport, money coming in; the art market (another artist's auction or prices).
- operations: running the studio and its software — the app, bugs, data, phone, reminders of chores, supplies,
  admin, research documents used to improve the system.
A short note about something seen is usually creation. Give one main stream; add a second only if the note clearly
belongs to both. If nothing fits — personal reading unrelated to the work, the art market or the studio, such as
news, politics or general essays — or you are unsure, give no stream. Answer JSON only:
{"streams": [..0 to 2 of "creation","business","operations", main first..], "sure": 0.0-1.0, "why": "<= 12 words"}`

// The second ask, when the first answer was not usable: Ollama's structured output (a JSON schema as `format`) holds
// the model to the object's shape.
const ANSWER_SCHEMA = {
  type: 'object',
  properties: {
    streams: { type: 'array', items: { type: 'string', enum: STREAMS }, maxItems: 2 },
    sure: { type: 'number', minimum: 0, maximum: 1 },
    why: { type: 'string' },
  },
  required: ['streams', 'sure', 'why'],
}

async function askModel(text, signals, { strict = false } = {}) {
  const hints = signals.map((s) => s.kind).join(', ') || 'none'
  const res = await fetch(`${ollamaBaseUrl()}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({
      model: STREAM_MODEL,
      stream: false,
      format: strict ? ANSWER_SCHEMA : 'json',
      // Under the schema a small model stuck inside « why » would run to the timeout: the answer is short, cap it.
      options: strict ? { temperature: 0, num_predict: 200 } : { temperature: 0 },
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: `${text.slice(0, MAX_TEXT)}\n\nHints: ${hints}` },
      ],
    }),
  })
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`)
  const body = await res.json()
  return String(body?.message?.content ?? '')
}

/** An answer the check refuses (the model's fault, not Ollama's): asked once more, then « ? ». */
export class AnswerNotUsable extends Error {}

const FIELD_NAMES = new Set(['streams', 'sure', 'why'])

/**
 * The 4B model sometimes packs the whole answer into one list — `["creation","sure",0.95,"Diderot discusses…"]`, as
 * the top-level answer or as « streams » (live jobs 56–103, 30/11). Read it when every item is a stream name (any case),
 * a field name, one number from 0 to 1 (« sure », required) or one sentence (« why », optional); anything else, or a
 * stream twice, is not usable.
 */
export function fromPackedList(list) {
  const streams = []
  let sure = null
  let why = null
  for (const x of list) {
    const name = typeof x === 'string' ? x.trim().toLowerCase() : null
    if (name && STREAMS.includes(name)) {
      if (streams.includes(name)) return null
      streams.push(name)
    } else if (typeof x === 'string' && FIELD_NAMES.has(x.trim().toLowerCase())) {
      continue
    } else if (typeof x === 'number' && sure === null && x >= 0 && x <= 1) {
      sure = x
    } else if (typeof x === 'string' && why === null && x.trim()) {
      why = x.trim()
    } else {
      return null
    }
  }
  if (streams.length > 2 || sure === null) return null
  return { streams, sure, why: why ?? '' }
}

/** The check before anything is saved (StreamDecide §2). Throws AnswerNotUsable with the reason. */
export function checkAnswer(raw) {
  let j
  try {
    j = JSON.parse(raw)
  } catch {
    throw new AnswerNotUsable(`model answer is not JSON: ${raw.slice(0, 200)}`)
  }
  // The packed list: the whole answer, or « streams » holding the other fields too (and no « sure » beside it).
  const packed = Array.isArray(j) ? j : Array.isArray(j?.streams) && j.sure === undefined && j.streams.some((s) => !STREAMS.includes(s)) ? j.streams : null
  if (packed) {
    const read = fromPackedList(packed)
    if (!read) throw new AnswerNotUsable(`model streams not usable: ${JSON.stringify(packed)}`)
    j = read
  }
  const streams = j?.streams
  if (!Array.isArray(streams) || streams.length > 2 || streams.some((s) => !STREAMS.includes(s)) || new Set(streams).size !== streams.length) {
    throw new AnswerNotUsable(`model streams not usable: ${JSON.stringify(streams)}`)
  }
  const sure = j?.sure
  if (typeof sure !== 'number' || !(sure >= 0 && sure <= 1)) throw new AnswerNotUsable(`model « sure » not a number from 0 to 1: ${JSON.stringify(sure)}`)
  // The reason is shown in Bureau IA only: a long one is cut, never a reason to drop the guess.
  let why = typeof j?.why === 'string' ? j.why.trim() : ''
  if (why.length > 120) why = `${why.slice(0, 119)}…`
  return { streams, sure, why }
}

/** The guess for one text. Returns { streams (0–2), sure, why, by: 'rules' | 'model', model, signals (kinds) }. */
export async function suggestStreams(text, links = {}, folder = null) {
  const signals = signalsOf(text, links, folder)
  const kinds = signals.map((s) => s.kind)
  const alone = settledAlone(signals)
  if (alone) return { streams: alone, sure: 1, why: `signals: ${kinds.join(', ')}`, by: 'rules', model: null, signals: kinds }
  let streams, sure, why
  let unusable = null
  try {
    ;({ streams, sure, why } = await readModel(text, signals))
    // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: anything but an unusable answer is thrown again; that one is kept in `unusable`
  } catch (e) {
    if (!(e instanceof AnswerNotUsable)) throw e // Ollama down / timed out: the job fails and is asked again later
    // Twice not usable: « ? », as for « not sure » — done, no colour (a `#work` / `#idea` link still gives Création).
    streams = []
    sure = 0
    why = 'model answer not usable (asked twice)' // shown in Bureau IA when a link still gives a colour
    unusable = e.message.slice(0, 300) // the model's answer, kept with the job
  }
  if (sure < SURE_MIN) streams = []
  // A real `#work` / `#idea` link is the program's strongest signal: Création is always among the colours.
  if ((links.work || links.idea) && !streams.includes('creation')) {
    streams = ['creation', ...streams].slice(0, 2)
    sure = Math.max(sure, SURE_MIN)
  }
  // Another artist's auction: the market second, the artist seen first (Pem 30/11 on « Gustavo Torner subastas »).
  if (kinds.includes('word_auction') && streams.length && !streams.includes('creation')) {
    streams = ['creation', ...streams].slice(0, 2)
  }
  return { streams, sure, why, by: 'model', model: STREAM_MODEL, signals: kinds, ...(unusable ? { unusable } : {}) }
}

/** Ask, check; a refused answer is asked once more with the schema. Throws AnswerNotUsable when both are refused. */
async function readModel(text, signals) {
  try {
    return checkAnswer(await askModel(text, signals))
    // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: rethrown, or answered by the second ask (which throws in turn)
  } catch (e) {
    if (!(e instanceof AnswerNotUsable)) throw e
    return checkAnswer(await askModel(text, signals, { strict: true }))
  }
}

// ── The items ────────────────────────────────────────────────────────────────────────────────────────────────────
const target = {
  parse(t) {
    const m = /^(entry|voice|document):(.+)$/.exec(String(t ?? ''))
    if (!m) return null
    if (m[1] === 'entry') return /^\d+$/.test(m[2]) ? { p_entry: Number(m[2]), p_voice: null, p_document: null } : null
    return /^[0-9a-f-]{36}$/i.test(m[2]) ? { p_entry: null, p_voice: m[1] === 'voice' ? m[2] : null, p_document: m[1] === 'document' ? m[2] : null } : null
  },
}
const usable = (s) => {
  const t = (s ?? '').trim()
  return t && !PLACEHOLDERS.has(t) ? t : ''
}

/** The day (Europe/Paris, 'YYYY-MM-DD') of a timestamp. */
export function parisDay(ts) {
  const t = Date.parse(ts)
  return Number.isNaN(t) ? null : new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t)
}

/** A line's text: its latest correction, else its own body; and its day — the line's own `event_on`, else the day it was created. */
async function lineText(sb, id) {
  const { data } = await sb.from('journal_entry').select('id, body, corrects_id, created_at, hidden_at, event_on').or(`id.eq.${id},corrects_id.eq.${id}`).order('created_at', { ascending: true })
  // A hidden correction (discarded, or a PC proposal not taken) is not the line's text (Kaizen #85); the line's own row stays.
  const rows = (data ?? []).filter((r) => r.id === id || !r.hidden_at)
  const last = [...rows].reverse().find((r) => r.corrects_id === id) ?? rows.find((r) => r.id === id)
  const own = rows.find((r) => r.id === id)
  return { text: usable(last?.body), day: own?.event_on ?? (own?.created_at ? parisDay(own.created_at) : null) }
}

async function lineLinks(sb, ids) {
  if (!ids.length) return { work: false, idea: false, supplier: false }
  const { data } = await sb.from('journal_entry_link').select('oeuvre_id, concept_id, contact_id').in('entry_id', ids).is('rejected_at', null)
  const rows = data ?? []
  const contacts = rows.map((r) => r.contact_id).filter((x) => x != null)
  let supplier = false
  if (contacts.length) {
    const { data: c } = await sb.from('Contact').select('Type').in('ContactID', contacts)
    supplier = (c ?? []).some((x) => x.Type === 'Fournisseur')
  }
  return { work: rows.some((r) => r.oeuvre_id != null), idea: rows.some((r) => r.concept_id != null), supplier }
}

/** Kaizen #43: a private line's words never reach the PC (its author's only, Pem included). */
async function anyPrivate(sb, ids) {
  if (!ids.length) return false
  const { data } = await sb.from('journal_entry').select('id').in('id', ids).eq('visibility', 'private').limit(1)
  return (data ?? []).length > 0
}

/** What the PC reads for one item, or null when there is nothing to read yet (asked again on a later pass). */
export async function loadItem(sb, key) {
  if (key.p_entry != null) {
    if (await anyPrivate(sb, [key.p_entry])) return null
    const { text, day } = await lineText(sb, key.p_entry)
    if (!text) return null
    return { text, day, links: await lineLinks(sb, [key.p_entry]), folder: null }
  }
  if (key.p_voice) {
    const { data: v } = await sb.from('voice_note').select('subject, transcript, oeuvre_id, concept_id, private_by, created_at').eq('id', key.p_voice).maybeSingle()
    if (!v) return null
    if (v.private_by) return null // Kaizen #43: locked by its author, never read
    const { data: lines } = await sb.from('journal_entry').select('id').eq('voice_note_id', key.p_voice).is('corrects_id', null)
    const ids = (lines ?? []).map((l) => l.id)
    if (await anyPrivate(sb, ids)) return null
    const body = ids.length ? (await lineText(sb, ids[0])).text : ''
    const words = body || usable(v.transcript)
    if (!words) return null
    const links = await lineLinks(sb, ids)
    return {
      text: [usable(v.subject), words].filter(Boolean).join(' — '),
      day: parisDay(v.created_at), // the recording day: relative words of a reminder count from it
      links: { ...links, work: links.work || v.oeuvre_id != null, idea: links.idea || v.concept_id != null },
      folder: null,
    }
  }
  const { data: d } = await sb.from('document').select('kind, name, notes, folder, oeuvre_id, concept_id, private_by').eq('id', key.p_document).maybeSingle()
  if (!d || (d.kind !== 'scan' && d.kind !== 'recherche')) return null
  if (d.private_by) return null // Kaizen #43: locked by its author, never read
  let body = ''
  if (d.kind === 'scan') {
    // This PC's own reading of the scan (ai_job 'scan', done).
    const { data: j } = await sb.from('ai_job').select('result').eq('kind', 'scan').eq('target_id', key.p_document).eq('status', 'done').order('done_at', { ascending: false }).limit(1)
    body = usable(j?.[0]?.result?.text ?? j?.[0]?.result?.markdown)
    if (!body) return null
  } else {
    body = usable(d.notes)
  }
  const text = [usable(d.name), body].filter(Boolean).join(' — ')
  if (text.split(/\s+/).length < 3) return null
  return { text, day: null, links: { work: d.oeuvre_id != null, idea: d.concept_id != null, supplier: false }, folder: d.folder ?? null }
}

/** The Bureau IA job: guess, then write the colour through guess_stream_mark (refused over a hand colour). */
export async function runStreamJob(sb, job, log) {
  const key = target.parse(job.target_id)
  if (!key) return { code: 1, out: `refused: bad target ${job.target_id}` }
  const item = await loadItem(sb, key)
  if (!item) return { code: 1, out: 'nothing to read yet (asked again on a later pass)' }
  let g
  try {
    g = await suggestStreams(item.text, item.links, item.folder)
    // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: the reason becomes the job's failure (Bureau IA)
  } catch (e) {
    return { code: 1, out: e instanceof Error ? e.message : String(e) }
  }
  let mark = 'none'
  if (g.streams.length) {
    const { data, error } = await sb.rpc('guess_stream_mark', { ...key, p_streams: g.streams, p_job: job.id })
    if (error) return { code: 1, out: `guess_stream_mark: ${error.message}` }
    mark = data?.ok ? 'written' : `refused: ${data?.refused ?? 'unknown'}`
  }
  const note = g.unusable ? ' — answer not usable' : ''
  log(`stream ${job.target_id}: ${g.streams.join('+') || '?'} (${g.by}, sure ${g.sure}) — ${mark}${note}`)
  // T-214: a reminder the note dictates, guessed by a plain parser from the recording day — lines and voice notes only
  // (a document has no day, so `reminder` is absent there). null = no cue in the text.
  const reminder = key.p_document ? undefined : guessReminder(item.text, item.day)
  return { code: 0, out: `${g.streams.join('+') || '?'} (${g.by}) — ${mark}${note}`, result: { ...g, mark, ...(reminder === undefined ? {} : { reminder }) } }
}

// ── Old notes: the reminder guess for jobs done before it existed (T-214, scope sheet step 5) ───────────────────────
/**
 * Done `stream` jobs of the last `days` days whose result has no `reminder` key: load the item, run guessReminder, and
 * merge `reminder` (null = read, no cue) into the job's result. Dry run unless `write`: counts and the proposals, nothing saved.
 * Documents (no day) and items the PC may not read (private, nothing to read) are left alone. Returns the counts.
 */
export async function backfillReminders(sb, days, { write = false, log = console.log } = {}) {
  const since = new Date(Date.now() - days * DAY_MS).toISOString()
  const n = { seen: 0, read: 0, cue: 0, written: 0, skipped: 0 }
  for (let from = 0; ; from += PAGE) {
    const { data: jobs, error } = await sb.from('ai_job').select('id, target_id, result').eq('kind', 'stream').eq('status', 'done').gte('done_at', since)
      .order('id', { ascending: true }).range(from, from + PAGE - 1)
    if (error) throw new Error(`ai_job: ${error.message}`)
    for (const j of jobs ?? []) {
      if (j.result && Object.hasOwn(j.result, 'reminder')) continue
      n.seen++
      const key = target.parse(j.target_id)
      if (!key || key.p_document) { n.skipped++; continue }
      const item = await loadItem(sb, key)
      if (!item) { n.skipped++; continue }
      n.read++
      const reminder = guessReminder(item.text, item.day)
      if (reminder) {
        n.cue++
        log(`${write ? 'write' : 'would write'} job ${j.id} ${j.target_id} (${item.day}): ${reminder.cue} → ${reminder.due ?? 'sans date'} (${reminder.said ?? '—'}, sure ${reminder.sure}) — « ${item.text.slice(0, 70).replace(/\s+/g, ' ')} »`)
      }
      if (!write) continue
      const { error: eu } = await sb.from('ai_job').update({ result: { ...(j.result ?? {}), reminder } }).eq('id', j.id).eq('status', 'done')
      if (eu) throw new Error(`job ${j.id}: ${eu.message}`)
      n.written++
    }
    if ((jobs ?? []).length < PAGE) break
  }
  log(`reminders backfill (${days} days, ${write ? 'WRITTEN' : 'dry run'}): ${n.seen} job(s) without the field, ${n.read} read, ${n.cue} with a cue, ${n.skipped} skipped, ${n.written} written`)
  return n
}

// ── The sweep ────────────────────────────────────────────────────────────────────────────────────────────────────
/** Lines that hide an item from the guess: hidden, waiting for Pem, private (Kaizen #43: its words never reach the PC), or a test line. */
async function blockedLines(sb, rows) {
  const ids = rows.map((r) => r.id)
  if (!ids.length) return new Set()
  const { data: tests, error } = await sb.from('journal_entry_label').select('entry_id').in('entry_id', ids).eq('label', 'test').is('removed_at', null)
  if (error) throw new Error(`labels: ${error.message}`)
  const test = new Set((tests ?? []).map((t) => t.entry_id))
  return new Set(rows.filter((r) => r.hidden_at || r.review || r.visibility === 'private' || test.has(r.id)).map((r) => r.id))
}

// The three kinds of item: how a page of them is read, and which lines carry them (blocked when one of those is).
const SOURCES = [
  {
    prefix: 'entry', col: 'entry_id',
    page: (sb) => sb.from('journal_entry').select('id, created_at, hidden_at, review, visibility')
      // A voice line is coloured through its voice note, a scan line through its document; a photo line keeps its kind.
      .in('kind', ['note', 'voice', 'handwriting']).is('corrects_id', null).is('voice_note_id', null)
      .is('document_id', null).is('photo_id', null),
    selfBlocked: true,
  },
  // Kaizen #43 slice 2: a voice note / scan locked by its author is never listed (and loadItem checks again at read time).
  { prefix: 'voice', col: 'voice_note_id', page: (sb) => sb.from('voice_note').select('id, created_at').is('private_by', null) },
  { prefix: 'document', col: 'document_id', page: (sb) => sb.from('document').select('id, created_at').in('kind', ['scan', 'recherche']).is('private_by', null) },
]

/** One page (oldest first, keyset on created_at then id) of items not yet handled, with their target. */
async function eligiblePage(sb, src, after) {
  let q = src.page(sb).order('created_at', { ascending: true }).order('id', { ascending: true }).limit(PAGE)
  if (after) q = q.or(`created_at.gt."${after.at}",and(created_at.eq."${after.at}",id.gt.${after.id})`)
  const { data: rows, error } = await q
  if (error) throw new Error(`${src.prefix}: ${error.message}`)
  if (!rows?.length) return { rows: [], items: [] }
  const ids = rows.map((r) => r.id)
  // Blocked: hidden, waiting for Pem or a test — the line itself, or a line carrying the voice note / document.
  let blocked
  if (src.selfBlocked) {
    blocked = await blockedLines(sb, rows)
  } else {
    const { data: lines, error: el } = await sb.from('journal_entry').select(`id, ${src.col}, hidden_at, review, visibility`).in(src.col, ids).is('corrects_id', null)
    if (el) throw new Error(`lines of ${src.prefix}: ${el.message}`)
    const b = await blockedLines(sb, lines ?? [])
    blocked = new Set((lines ?? []).filter((l) => b.has(l.id)).map((l) => l[src.col]))
  }
  // A live colour (guessed, set, or a team member's change waiting): handled. A withdrawn or refused change is not.
  const { data: marks, error: em } = await sb.from('stream_mark').select(src.col).in(src.col, ids).is('removed_at', null)
  if (em) throw new Error(`stream_mark: ${em.message}`)
  const marked = new Set((marks ?? []).map((m) => m[src.col]))
  // A guess run already made (not failed): not asked again. Failed runs: at most MAX_FAILS in a day (the model may be
  // down; a failure that comes back every time is tried three times a day, never every pass).
  const targets = ids.map((id) => `${src.prefix}:${id}`)
  const { data: jobs, error: ej } = await sb.from('ai_job').select('target_id, status, done_at').eq('kind', 'stream').in('target_id', targets)
  if (ej) throw new Error(`ai_job: ${ej.message}`)
  const asked = new Set()
  const fails = new Map()
  for (const j of jobs ?? []) {
    if (j.status === 'failed') {
      if (j.done_at && Date.parse(j.done_at) > Date.now() - DAY_MS) fails.set(j.target_id, (fails.get(j.target_id) ?? 0) + 1)
    }
    else asked.add(j.target_id)
  }
  const items = rows
    .filter((r) => !blocked.has(r.id) && !marked.has(r.id))
    .map((r) => ({ t: `${src.prefix}:${r.id}`, at: r.created_at }))
    .filter((c) => !asked.has(c.t) && (fails.get(c.t) ?? 0) < MAX_FAILS)
  return { rows, items }
}

/**
 * Queue at most 20 guesses: items with a text, no live colour and no guess run (a failed one is tried again, at most
 * MAX_FAILS times a day), not hidden, not waiting for Pem, not a test — the oldest first over the three kinds. Each kind is
 * read in pages until it gives 20 items with a text, so items past the first page are reached too. Returns the count.
 */
export async function scheduleStreamGuesses(sb, log) {
  const cands = []
  for (const src of SOURCES) {
    let after = null
    let found = 0
    for (let page = 0; page < MAX_PAGES && found < PER_PASS; page++) {
      const { rows, items } = await eligiblePage(sb, src, after)
      if (!rows.length) break
      for (const c of items) {
        if (found >= PER_PASS) break
        // Nothing to read yet (a scan not read, a transcript to come): left for a later pass, no job.
        if (!(await loadItem(sb, target.parse(c.t)))) continue
        cands.push(c)
        found++
      }
      const last = rows[rows.length - 1]
      after = { at: last.created_at, id: last.id }
      if (rows.length < PAGE) break
    }
  }
  cands.sort((a, b) => String(a.at).localeCompare(String(b.at)))
  let queued = 0
  for (const c of cands.slice(0, PER_PASS)) {
    const { error } = await sb.from('ai_job').insert({ kind: 'stream', target_id: c.t, payload: {}, status: 'waiting' })
    if (error && error.code !== '23505') throw new Error(`queue ${c.t}: ${error.message}`)
    if (!error) queued++
  }
  if (queued) log(`stream colours: ${queued} item(s) queued`)
  return queued
}

// ── Try it (writes nothing) ──────────────────────────────────────────────────────────────────────────────────────
// StreamDecide §3 with Pem's corrections (30/11). Texts as read live on 30/11, shortened; people not in the team by
// initials. `links` = what the item carries. No scan text for « Article ft » (not read yet): left out.
const CASES = [
  [1, "Il faut recommencer à travailler d'après la couleur uniquement, ne plus penser au sujet. C'est Henri Ward, le peintre américain, qui m'a fait penser. Je crois qu'il faut un peu déblayer les façons de faire pour libérer le geste", { work: true }, ['creation']],
  [2, "Huile, indice de réfraction et saturation — pourquoi les couleurs vives foncent dans l'huile : effet optique (l'huile ≈ 1,48 a presque l'indice des pigments, la lumière les traverse et s'absorbe en profondeur), pas un jaunissement.", { work: true, idea: true }, ['creation']],
  [3, "First time seeing a painting in the Tüchlein technique, at the Prado (25 Nov 2026): Pieter Bruegel the Elder, « The Wine of Saint Martin's Day », 1566–67. Tüchlein: glue-size tempera on fine linen.", { work: true, idea: true }, ['creation']],
  [4, "Check the data, how it is stored, and how it is sent to the server when I am on allowance data, not Wi-Fi. So maybe send the data in packets after having them on the phone for release on the Wi-Fi network.", {}, ['operations']],
  [5, 'Remind me to check the app with the dev profile especially journal and idées /hub', {}, ['operations']],
  [6, 'Add reading list with read to read to find /hub', {}, ['operations']],
  [7, "I'm going to give you a few names for titles. Impromptu, Capriccio, Study, Composition, Liminal, Voids, Quantum Tunneling, Ribbon, Barrière, Frontier. So it's a mixture of French and English.", { idea: true }, ['creation']],
  [8, "Cadre coffre diorama — Insérer la peinture dans un cadre fermé d'une vitre, profondeur. Le coffre n'est pas nécessairement un cube ni un rectangle mais peut-être un parallélépipède avec une profondeur plus grande", {}, ['creation']],
  [9, 'Ici, on trouvait tous les parfums des gens que je connais, du genre P. F., Maman, M.-A., M.-J., M., etc.', { work: true, idea: true }, ['creation']],
  [10, 'James Turrell @AlmineRech', {}, ['creation']],
  [11, 'Gustavo Torner Bayeu subastas 14-15/10/2026 Madrid', {}, ['creation', 'business']],
  [12, 'We have to start thinking about the human as an endpoint. What I mean is an endpoint among any other network nodes in terms of consumption, labor, and stuff like this.', {}, ['creation']],
  [13, 'Get Ian Stewart book on infinity', { idea: true }, ['creation']],
  [14, 'Restaurant vietnamien bd Libération', {}, ['creation']],
  [15, 'Liquid', {}, ['creation']],
  [17, 'Jg ft 28112026 — and in his breakthrough speech, Barack Obama said that "in no other country on Earth is my story even possible". He was a member of the Illinois Senate at the time. So, to be clear, nowhere else could someone from a minority background with a foreign parent get a law degree and join a regional legislature', {}, []],
  // The model packed its answer into one list for these two (live jobs 56 / 79 and 103, 30/11): read since, not failed.
  [18, "Light study figure sur cadre noir — Alors, sur cette peinture, il va falloir travailler sur un peu d'épaisseur, un peu de texture, sur les lignes plus fines en rapport au jaune pâle et au bleu aussi. Il y a cet effet de smudge un peu sec, qui est pas mal, mais il y a des couleurs qui ne fonctionnent pas. Par exemple, l'ocre et le bleu gris, avec le violet, il y a quelque chose de pas assez tranchant.", {}, ['creation']],
  [19, "Chardin par Diderot — Post-scriptum, p. 322 — « Il faut apprendre à regarder.... » Diderot, à qui l'on doit les premiers grands textes de critique d'art, reprend les paroles de Chardin lui-même, rappelant à ceux qui jugent de l'art ce qu'il en coûte de peine au véritable artiste : « Rappelez-vous ce que Chardin nous disait au Salon : “Messieurs, messieurs, de la douceur. Entre tous les tableaux qui sont ici, cherchez le plus mauvais…”", {}, ['creation']],
]

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const at = process.argv.indexOf('--try')
  if (at > -1) {
    const r = await suggestStreams(process.argv[at + 1] ?? '', { work: process.argv.includes('--work'), idea: process.argv.includes('--idea') })
    console.log(JSON.stringify(r, null, 1))
  } else if (process.argv.includes('--try-cases')) {
    let hit = 0
    for (const [n, text, links, expected] of CASES) {
      const r = await suggestStreams(text, links).catch((e) => ({ streams: ['ERROR'], why: e.message, by: '-', sure: 0 }))
      const same = [...r.streams].sort().join('+') === [...expected].sort().join('+')
      if (same) hit++
      console.log(`${same ? 'ok  ' : 'MISS'} #${n}  expected ${expected.join('+') || '?'}  got ${r.streams.join('+') || '?'}  (${r.by}, sure ${r.sure}${r.unusable ? ', answer not usable' : ''}) ${r.why}`)
    }
    console.log(`${hit}/${CASES.length} as expected (model ${STREAM_MODEL})`)
  } else {
    console.log('Usage: node scripts/ai-agent/stream.mjs --try "<text>" [--work] [--idea] | --try-cases')
  }
}
