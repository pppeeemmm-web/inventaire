/**
 * Document scan → its text, on the studio PC (Pem 2026-11-29: « I mostly need the text, in the right shape to be
 * used by machines »). Reads the pages the Document screen filed in the Vault — one AVIF image each since 2026-11-30
 * (ScanAvif.scope.md), or the JPEGs cut out of an older scan's PDF — and reads the text of each, in reading order. Nothing leaves the PC except the Vault read.
 * The result is a SUGGESTION ({ title, markdown, text, pages, model }): it reaches the Journal only when Pem accepts it.
 *
 * Trial on « Article ft 2026 2811 » (2 newspaper pages, 3 columns, 1 600 px), qwen2.5vl:7b, 2026-11-29:
 *   - an upright page comes back complete and in printed order in 50–80 s (only a display quote was left out);
 *   - a page lying on its side loses about a third of its text → pages must be upright (the Document screen now
 *     sends them as shown, a tap turns a page); the model cannot say which way up a page is (asked directly, or by
 *     reading it at each quarter turn: wrong both ways), so nothing here guesses a rotation;
 *   - asked for Markdown it printed « - » between the words; asked for plain text it does not.
 *
 * First real scan (Ganesh, FT, 2026-11-29, docs/archive/design/2026-11-29/ScanReader.md): the page came on its side; upright,
 * the vision model silently left out a whole column. So Tesseract (OCR, installed on the PC) reads first: it finds which
 * way up the page is, reads every column, never writes a sentence that is not printed, and scores each word. The vision
 * model is used only when Tesseract is not installed.
 */
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3'
import sharp from 'sharp'
import { execFile } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { requireEnv } from '../embed-worker/supabase-admin.mjs'
import { ollamaBaseUrl } from '../embed-worker/ollama-client.mjs'

/** A page-scan's page 1 (docs/archive/design/2026-11-30/ScanAvif.scope.md): its pages are `p01.avif` … `pNN.avif` beside it,
 *  NN = the row's `page_count`. A copy of lib/vault/scan-pages.ts SCAN_PAGE_ONE_RE (scan.test.mjs checks they match). */
export const SCAN_PAGE_ONE_RE = /^scans\/(\d{4}-\d{2}-\d{2}_[A-Za-z0-9_]{0,40}_[0-9a-f]{8})\/p01\.avif$/
/** The only keys a scan job may name (written by submitDocScanCapture in app/atelier/capture/actions.ts): a page-scan's
 *  page 1, or an older scan's PDF (before 2026-11-30, kept as they are). */
export const SCAN_KEY_RE = /^(\d{4}-\d{2}-\d{2}_scan_[A-Za-z0-9_]{0,40}_[0-9a-f]{8}\.pdf|scans\/\d{4}-\d{2}-\d{2}_[A-Za-z0-9_]{0,40}_[0-9a-f]{8}\/p01\.avif)$/
/** Vision models that read a page, best first; the first one installed is used (AI_SCAN_MODEL overrides). */
export const SCAN_MODEL_ORDER = ['qwen2.5vl:7b', 'qwen2.5vl', 'gemma3:12b', 'gemma3:4b']
const PAGE_TIMEOUT_MS = 6 * 60_000
const MAX_PAGES = 24
const MAX_PAGE_CHARS = 30_000

// ── Tesseract ────────────────────────────────────────────────────────────────────────────────────────────────────
const TESSERACT = process.env.TESSERACT_PATH?.trim() || 'C:/Program Files/Tesseract-OCR/tesseract.exe'
/** eng + fra + osd live here when Program Files' tessdata lacks French (TESSDATA_DIR overrides). */
const TESSDATA = process.env.TESSDATA_DIR?.trim() || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'pem-tessdata') : '')
/** A page full of drawing kept Tesseract busy for minutes (« Article ft 2026 2811 », 29/11): stop and say so. */
const TESS_PAGE_MS = 90_000
/** A printed line whose words score under this, on average, is photo noise or a picture's edge: left out. */
const LINE_MIN_CONF = 45

export function tesseractInstalled() {
  return existsSync(TESSERACT)
}

function tess(args, ms) {
  // The output settings (« tsv ») are looked up in the language folder: one without them gives plain text (29/11).
  const dataArgs = TESSDATA && existsSync(path.join(TESSDATA, 'configs', 'tsv')) ? ['--tessdata-dir', TESSDATA] : []
  return new Promise((resolve, reject) => {
    execFile(TESSERACT, [...dataArgs, ...args], { timeout: ms, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) => {
      if (err) reject(err.killed ? Object.assign(new Error('too long'), { tooLong: true }) : new Error(String(stderr || err.message).slice(0, 200)))
      // `--psm 0` prints the orientation on stderr, not stdout: both are returned (TSV rows are picked by level).
      else resolve(`${stdout}\n${stderr}`)
    })
  })
}

/**
 * Tesseract's TSV → { title, text }. Noisy lines are dropped and column rules (« | ») taken off.
 * - Title: the lines printed much larger than the body (a headline), in reading order. Scraps of a headline that sits
 *   over a picture score low and are left out; with nothing large and clear, there is no title (the Ganesh scan gave
 *   « and y » when the first short line was taken).
 * - Body: one printed line per line, no blank lines — Tesseract cuts a column into « paragraphs » wherever the paper
 *   bends, so paragraphs are rebuilt from the sentences (paragraphsOf). A column that ends mid-sentence runs on into
 *   the next, as the article does.
 */
function textFromTsv(tsv) {
  const lines = new Map()
  let pageHeight = 0
  for (const row of tsv.split('\n').slice(1)) {
    const c = row.split('\t')
    if (c[0] === '1') pageHeight = Number(c[9]) || 0
    const word = c[11]?.trim()
    const conf = Number(c[10])
    // A column rule read as « | » (or a lone dash) is not a word: it scored low and sank good lines with it.
    if (c[0] !== '5' || !word || !(conf >= 0) || /^[|!_—–\\-]+$/.test(word)) continue
    const k = `${c[2]}.${c[3]}.${c[4]}`
    if (!lines.has(k)) lines.set(k, { words: [], confs: [], height: 0, top: Number(c[7]) || 0 })
    const l = lines.get(k)
    l.words.push(word)
    l.confs.push(conf)
    l.height = Math.max(l.height, Number(c[9]) || 0)
  }
  const kept = []
  for (const l of lines.values()) {
    const mean = l.confs.reduce((a, b) => a + b, 0) / l.confs.length
    const s = l.words.join(' ').replace(/^[|!_—–\\-]+\s*/, '').replace(/\s*[|]+$/, '').trim()
    const letters = (s.match(/[A-Za-zÀ-ÿ]/g) ?? []).length
    if (mean < LINE_MIN_CONF || letters < Math.max(2, s.length * 0.5)) continue
    kept.push({ s, mean, height: l.height, top: l.top, words: l.words.length, low: l.confs.filter((x) => x < 60).length })
  }
  const heights = kept.map((l) => l.height).sort((a, b) => a - b)
  const body = heights[heights.length >> 1] || 0
  const big = (l) => body > 0 && l.height >= body * 1.8
  // Headline and byline, as printed: large, clear, in the top third of the page (a large line lower down is a pull
  // quote or the next article, 29/11 trial); a scrap (« and y », under 8 letters) is left out.
  const titleLines = kept.filter((l) => big(l) && l.mean >= 80 && (!pageHeight || l.top < pageHeight / 3) && (l.s.match(/[A-Za-zÀ-ÿ]/g) ?? []).length >= 8)
  const title = titleLines.map((l) => l.s).join(' · ').replace(/\s+/g, ' ').trim()
  // Only the heading's own lines leave the body; every other line stays in (never cut unseen). readScan puts a later
  // page's heading back at the top of that page.
  const rest = kept.filter((l) => !titleLines.includes(l))
  return {
    title,
    text: rest.map((l) => l.s).join('\n'),
    words: kept.reduce((n, l) => n + l.words, 0),
    lowWords: rest.reduce((n, l) => n + l.low, 0),
  }
}

/** One page with Tesseract → { text, failed, turn, lowWords }. */
async function tesseractPage(jpeg) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'pem-scan-'))
  try {
    const raw = path.join(dir, 'raw.png')
    await sharp(jpeg).rotate().png().toFile(raw)
    // Which way up: read at full size (on a small copy its confidence fell to almost nothing).
    let turn = 0
    try {
      turn = Number(/Rotate: (\d+)/.exec(await tess([raw, '-', '--psm', '0'], 30_000))?.[1] ?? 0)
    } catch (e) {
      // Read as it is, and said so in the agent's log (a missing osd file must not pass unseen).
      console.warn(`scan: orientation not found, page read as stored — ${e instanceof Error ? e.message : e}`)
      turn = 0
    }
    // Upright, grey, at least 3 200 px wide, the light evened out (the shadow of a fold divided away).
    const up = await sharp(jpeg).rotate().rotate(turn).greyscale().png().toBuffer()
    const w = Math.max((await sharp(up).metadata()).width ?? 0, 3200)
    const base = await sharp(up).resize({ width: w }).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true })
    const blur = await sharp(up).resize({ width: w }).blur(40).toColourspace('b-w').raw().toBuffer()
    const d = base.data
    const flat = Buffer.alloc(d.length)
    for (let i = 0; i < d.length; i++) flat[i] = Math.min(255, Math.round((d[i] / Math.max(1, blur[i])) * 230))
    const clean = path.join(dir, 'clean.png')
    await sharp(flat, { raw: { width: base.info.width, height: base.info.height, channels: 1 } }).png().toFile(clean)
    const langs = TESSDATA && existsSync(path.join(TESSDATA, 'fra.traineddata')) && existsSync(path.join(TESSDATA, 'configs', 'tsv')) ? 'eng+fra' : 'eng'
    try {
      const r = textFromTsv(await tess([clean, '-', '--psm', '3', '-l', langs, 'tsv'], TESS_PAGE_MS))
      return { title: r.title, text: r.text.slice(0, MAX_PAGE_CHARS), failed: r.words ? null : 'no text found', turn, lowWords: r.lowWords }
    } catch (e) {
      return { title: '', text: '', failed: e?.tooLong ? 'too long' : 'reader error', turn, lowWords: 0 }
    }
  } finally {
    if (process.env.SCAN_KEEP_TMP) console.log('kept', dir)
    else rmSync(dir, { recursive: true, force: true })
  }
}

const PROMPT =
  'Read this page and write out all of its printed text as plain text, in reading order: the headline or title first, then each column from top to bottom, columns from left to right. ' +
  'Separate words with ordinary spaces. One paragraph per printed paragraph, a blank line between paragraphs. Join a word split by a hyphen at the end of a line. ' +
  'Keep the language of the page; never translate. Skip nothing; add nothing; no comments.'

let s3 = null
function vault() {
  if (!s3) {
    s3 = new S3Client({
      region: 'auto',
      endpoint: `https://${requireEnv('R2_ACCOUNT_ID')}.eu.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: requireEnv('R2_ACCESS_KEY_ID'), secretAccessKey: requireEnv('R2_SECRET_ACCESS_KEY') },
    })
  }
  return s3
}

/**
 * A scan job may only point at a scan the Document screen filed: the key pattern AND a Vault `document` row of kind
 * « scan » with that storage path (and that id, when the job names one). The row decides, not the key alone; for a
 * page-scan it also gives the page count. Answers `{ refused }` or `{ pageCount }` (null for an older PDF scan).
 */
export async function checkScanKey(sb, key, targetId) {
  if (typeof key !== 'string' || !SCAN_KEY_RE.test(key)) return { refused: 'not a scan key' }
  const pageScan = SCAN_PAGE_ONE_RE.test(key)
  let q = sb.from('document').select(pageScan ? 'id, page_count, private_by' : 'id, private_by').eq('kind', 'scan').eq('storage_path', key).limit(1)
  if (targetId) q = q.eq('id', String(targetId))
  const { data, error } = await q
  if (error) return { refused: `document check failed: ${error.message}` }
  if (!data?.length) return { refused: 'no scan document for this key' }
  if (data[0].private_by) return { refused: 'locked by its author' } // Kaizen #43: never read a locked scan
  const n = pageScan ? Number(data[0].page_count) : null
  if (pageScan && !(Number.isInteger(n) && n >= 1 && n <= MAX_PAGES)) return { refused: 'page-scan without a page count' }
  return { pageCount: n }
}

/** A page-scan's page keys, in order, from its page-1 key and its row's count. */
export function scanPageKeys(key, pageCount) {
  const m = SCAN_PAGE_ONE_RE.exec(key)
  if (!m) return []
  return Array.from({ length: pageCount }, (_, i) => `scans/${m[1]}/p${String(i + 1).padStart(2, '0')}.avif`)
}

/** The installed model that reads pages: AI_SCAN_MODEL, else the first of SCAN_MODEL_ORDER that Ollama has. */
export async function pickScanModel() {
  const forced = process.env.AI_SCAN_MODEL?.trim()
  const res = await fetch(`${ollamaBaseUrl()}/api/tags`, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`Ollama ${res.status} on /api/tags`)
  const names = ((await res.json()).models ?? []).map((m) => String(m.name ?? ''))
  if (forced) {
    if (!names.includes(forced)) throw new Error(`AI_SCAN_MODEL « ${forced} » is not installed (installed: ${names.join(', ')})`)
    return forced
  }
  for (const want of SCAN_MODEL_ORDER) {
    const hit = names.find((n) => n === want || n === `${want}:latest` || n.startsWith(`${want}:`))
    if (hit) return hit
  }
  throw new Error(`no page-reading model installed (wanted one of ${SCAN_MODEL_ORDER.join(', ')}; installed: ${names.join(', ') || 'none'})`)
}

/** The page pictures of a scan PDF, in order: pdfkit stores each page as one JPEG stream, cut out by its markers. */
export function pdfJpegPages(pdf) {
  const pages = []
  const SOI = Buffer.from([0xff, 0xd8, 0xff])
  let i = 0
  while ((i = pdf.indexOf(SOI, i)) >= 0 && pages.length < MAX_PAGES) {
    const start = pdf.lastIndexOf('stream', i)
    const end = pdf.indexOf('endstream', i)
    // A page picture starts right after its « stream » keyword; any other FF D8 FF is inside a picture.
    if (start < 0 || end < 0 || i - start > 12) {
      i += 3
      continue
    }
    let stop = end
    while (stop > i && !(pdf[stop - 2] === 0xff && pdf[stop - 1] === 0xd9)) stop--
    if (stop > i) pages.push(pdf.subarray(i, stop))
    i = end
  }
  return pages
}

/** The model is going round in circles: the last stretch of text has already been written twice before. */
function repeats(text) {
  if (text.length < 1500) return false
  const tail = text.slice(-180)
  const before = text.slice(0, -180)
  const first = before.indexOf(tail)
  return first >= 0 && before.indexOf(tail, first + 1) >= 0
}

/**
 * One page → { text, failed }. `failed` (« repeats » / « too long ») = the page was NOT read: its text is thrown away,
 * never passed on as if it were the page.
 */
async function readPage(model, jpeg) {
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), PAGE_TIMEOUT_MS)
  try {
    return await readPageStream(model, jpeg, stop)
  } finally {
    clearTimeout(timer)
  }
}

async function readPageStream(model, jpeg, stop) {
  const res = await fetch(`${ollamaBaseUrl()}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: stop.signal,
    // Streamed: a page takes a minute or more, and a single late answer runs into the 5-minute wait of fetch.
    body: JSON.stringify({
      model,
      stream: true,
      options: { temperature: 0, num_ctx: 8192, num_predict: 6000 },
      messages: [{ role: 'user', content: PROMPT, images: [jpeg.toString('base64')] }],
    }),
  })
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`)
  const dec = new TextDecoder()
  let buf = ''
  let text = ''
  let reason = null
  let checkedAt = 0
  let looped = false
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true })
    let nl
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (!line) continue
      const j = JSON.parse(line)
      if (j.error) throw new Error(`Ollama: ${String(j.error).slice(0, 200)}`)
      if (j.message?.content) text += j.message.content
      if (j.done) reason = j.done_reason ?? 'stop'
    }
    // Going round in circles (seen on a page lying on its side: 3 800 words of repeats in 4 minutes): stop at once.
    if (text.length - checkedAt > 400) {
      checkedAt = text.length
      if (repeats(text)) {
        looped = true
        // Leaving the loop closes the stream, which stops the model; an abort here made the stream itself throw.
        break
      }
    }
  }
  if (looped) return { text: '', failed: 'repeats' }
  if (reason === 'length') return { text: '', failed: 'too long' }
  return { text: text.replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_PAGE_CHARS), failed: null }
}

/** A page's text as paragraphs. The reader gives real paragraphs (blank lines) or loose printed lines: those are joined by rule. */
function paragraphsOf(text) {
  const blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean)
  if (blocks.length > 2) return blocks.map((b) => b.replace(/\s*\n\s*/g, ' '))
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  if (lines.length < 4) return [lines.join(' ')].filter(Boolean)
  const median = [...lines.map((l) => l.length)].sort((a, b) => a - b)[lines.length >> 1]
  const out = []
  let cur = ''
  for (const l of lines) {
    // A word cut at the end of a printed line is joined back; anything else gets a space.
    if (/[a-zà-ÿ]-$/.test(cur)) cur = cur.slice(0, -1) + l
    else cur += (cur ? ' ' : '') + l
    // A printed paragraph ends on a full stop in a line shorter than most.
    if (/[.!?][”"’)]?$/.test(l) && l.length < median * 0.86) {
      out.push(cur)
      cur = ''
    }
  }
  if (cur) out.push(cur)
  return out
}

/**
 * The pages' texts → one document: { title, markdown }. The title is the first short line of the first page that
 * was read; the pages follow each other as paragraphs (an article runs on from page to page); a page that was not
 * read keeps its place as one line saying so.
 */
/** `given` (Tesseract: the headline found by print size, possibly empty) replaces the guess from a first short line. */
export function shapeScan(pageTexts, given) {
  const notRead = (t) => t.startsWith('[page ')
  // A heading line: short, and not a sentence. Taken off the top of a page before its lines are joined.
  const headOf = (t, max) => {
    const nl = t.indexOf('\n')
    const line = (nl < 0 ? t : t.slice(0, nl)).trim()
    return line && line.length <= max && !/[.!,;:]$/.test(line) ? { line, rest: nl < 0 ? '' : t.slice(nl + 1).trim() } : null
  }
  const texts = [...pageTexts]
  let title = ''
  const firstAt = texts.findIndex((t) => !notRead(t))
  if (given !== undefined) title = given
  else if (firstAt >= 0) {
    const h = headOf(texts[firstAt], 90)
    if (h) {
      title = h.line
      texts[firstAt] = h.rest
      // A headline printed across two pages: the next page opens with its second half, starting in lower case.
      const next = texts[firstAt + 1]
      const h2 = next && !notRead(next) ? headOf(next, 60) : null
      if (h2 && /^[a-zà-ÿ]/.test(h2.line)) {
        title = `${title} ${h2.line}`
        texts[firstAt + 1] = h2.rest
      }
    }
  }
  const body = texts.map((t) => (notRead(t) ? [t] : paragraphsOf(t))).flat().join('\n\n')
  return { title: title.replace(/\s+/g, ' ').trim(), markdown: `${title ? `# ${title.replace(/\s+/g, ' ').trim()}\n\n` : ''}${body}`.trim() }
}

/**
 * Read one scan. Returns { text, pages: [{ n, words, seconds, failed }], model } or throws.
 * `failed` = that page was not read — most often a page lying on its side: its place in `text` holds one line saying
 * so, and the scan is to be taken again with the page upright.
 */
/**
 * The page pictures of a scan, in order: a page-scan's AVIF pages (sharp reads them as it reads JPEG), or an older
 * scan's JPEGs cut out of its PDF. A page-scan page that is missing is `null`: marked « not read », never skipped.
 */
async function scanPictures(key, pageCount) {
  const bucket = process.env.R2_VAULT_BUCKET?.trim() || 'vault'
  if (SCAN_PAGE_ONE_RE.test(key)) {
    const out = []
    for (const k of scanPageKeys(key, pageCount ?? 0)) {
      try {
        const obj = await vault().send(new GetObjectCommand({ Bucket: bucket, Key: k }))
        out.push(Buffer.from(await obj.Body.transformToByteArray()))
      // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: said in the agent's log, and the page is marked « not read » in the result
      } catch (e) {
        console.warn(`scan: page missing ${k} — ${e instanceof Error ? e.message : e}`)
        out.push(null)
      }
    }
    if (!out.some(Boolean)) throw new Error('no page of this scan could be read from the Vault')
    return out
  }
  const obj = await vault().send(new GetObjectCommand({ Bucket: bucket, Key: key }))
  const jpegs = pdfJpegPages(Buffer.from(await obj.Body.transformToByteArray()))
  if (!jpegs.length) throw new Error('no page picture found in this PDF')
  return jpegs
}

export async function readScan(key, onPage = () => {}, pageCount = null) {
  const jpegs = await scanPictures(key, pageCount)
  // Tesseract when installed, else the first installed vision model (production's choice, unchanged).
  return readScanPictures(jpegs, onPage, tesseractInstalled() ? TESSERACT_ENGINE : await pickScanModel())
}

/** The engine name of the OCR path in a scan result (`result.model`). */
export const TESSERACT_ENGINE = 'tesseract'

/**
 * Read page pictures already in memory with a chosen engine: TESSERACT_ENGINE (OCR) or the name of an installed vision
 * model. `readScan` picks the engine as production does; the AI bench (scripts/ai-bench) passes each candidate in turn.
 * A `null` picture is a page that is missing: marked « not read », never skipped.
 */
export async function readScanPictures(jpegs, onPage = () => {}, engine = TESSERACT_ENGINE) {
  if (engine === TESSERACT_ENGINE) {
    let title = ''
    const pages = []
    const texts = []
    for (let n = 0; n < jpegs.length; n++) {
      const t0 = Date.now()
      const r = jpegs[n] ? await tesseractPage(jpegs[n]) : { title: '', text: '', failed: 'missing in the Vault', turn: 0, lowWords: 0 }
      if (n === 0) title = r.title
      else if (r.title && !r.failed) r.text = `${r.title}\n${r.text}`
      const page = { n: n + 1, words: r.text.split(/\s+/).filter(Boolean).length, seconds: Math.round((Date.now() - t0) / 1000), failed: r.failed, turned: r.turn, lowWords: r.lowWords }
      pages.push(page)
      texts.push(r.failed ? `[page ${n + 1}: not read — ${r.failed}]` : r.text)
      onPage(page, jpegs.length)
    }
    return { ...shapeScan(texts, title), text: texts.join('\n\n').trim(), pages, model: TESSERACT_ENGINE }
  }
  const model = engine
  const pages = []
  const texts = []
  for (let n = 0; n < jpegs.length; n++) {
    const t0 = Date.now()
    // As stored, long side 2 000 px at most (the Document screen sends 1 600 px today).
    const r = jpegs[n]
      ? await readPage(model, await sharp(jpegs[n]).rotate().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer())
      : { text: '', failed: 'missing in the Vault' }
    const page = { n: n + 1, words: r.text.split(/\s+/).filter(Boolean).length, seconds: Math.round((Date.now() - t0) / 1000), failed: r.failed }
    pages.push(page)
    texts.push(r.failed ? `[page ${n + 1}: not read — ${r.failed}]` : r.text)
    onPage(page, jpegs.length)
  }
  return { ...shapeScan(texts), text: texts.join('\n\n').trim(), pages, model }
}
