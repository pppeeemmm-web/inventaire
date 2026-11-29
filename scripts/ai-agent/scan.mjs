/**
 * Document scan → its text, on the studio PC (Pem 2026-11-29: « I mostly need the text, in the right shape to be
 * used by machines »). Reads the scan PDF the phone's Document screen filed in the Vault, cuts out its pages and
 * asks the local vision model for the text of each, in reading order. Nothing leaves the PC except the Vault read.
 * The result is a SUGGESTION ({ text, pages, model }): it reaches the Journal only when Pem accepts it on the desk.
 *
 * Trial on « Article ft 2026 2811 » (2 newspaper pages, 3 columns, 1 600 px), qwen2.5vl:7b, 2026-11-29:
 *   - an upright page comes back complete and in printed order in 50–80 s (only a display quote was left out);
 *   - a page lying on its side loses about a third of its text → pages must be upright (the Document screen now
 *     sends them as shown, a tap turns a page); the model cannot say which way up a page is (asked directly, or by
 *     reading it at each quarter turn: wrong both ways), so nothing here guesses a rotation;
 *   - asked for Markdown it printed « - » between the words; asked for plain text it does not.
 */
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3'
import sharp from 'sharp'
import { requireEnv } from '../embed-worker/supabase-admin.mjs'
import { ollamaBaseUrl } from '../embed-worker/ollama-client.mjs'

/** The only keys a scan job may name (written by submitDocScanCapture in app/atelier/capture/actions.ts). */
export const SCAN_KEY_RE = /^\d{4}-\d{2}-\d{2}_scan_[A-Za-z0-9_]{0,40}_[0-9a-f]{8}\.pdf$/
/** Vision models that read a page, best first; the first one installed is used (AI_SCAN_MODEL overrides). */
export const SCAN_MODEL_ORDER = ['qwen2.5vl:7b', 'qwen2.5vl', 'gemma3:12b', 'gemma3:4b']
const PAGE_TIMEOUT_MS = 6 * 60_000
const MAX_PAGES = 24
const MAX_PAGE_CHARS = 30_000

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
 * « scan » with that storage path (and that id, when the job names one). The row decides, not the key alone.
 */
export async function checkScanKey(sb, key, targetId) {
  if (typeof key !== 'string' || !SCAN_KEY_RE.test(key)) return 'not a scan key'
  let q = sb.from('document').select('id').eq('kind', 'scan').eq('storage_path', key).limit(1)
  if (targetId) q = q.eq('id', String(targetId))
  const { data, error } = await q
  if (error) return `document check failed: ${error.message}`
  if (!data?.length) return 'no scan document for this key'
  return null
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
export function shapeScan(pageTexts) {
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
  if (firstAt >= 0) {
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
export async function readScan(key, onPage = () => {}) {
  const out = await vault().send(new GetObjectCommand({ Bucket: process.env.R2_VAULT_BUCKET?.trim() || 'vault', Key: key }))
  const jpegs = pdfJpegPages(Buffer.from(await out.Body.transformToByteArray()))
  if (!jpegs.length) throw new Error('no page picture found in this PDF')
  const model = await pickScanModel()
  const pages = []
  const texts = []
  for (let n = 0; n < jpegs.length; n++) {
    const t0 = Date.now()
    // As stored, long side 2 000 px at most (the Document screen sends 1 600 px today).
    const jpeg = await sharp(jpegs[n]).rotate().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer()
    const r = await readPage(model, jpeg)
    const page = { n: n + 1, words: r.text.split(/\s+/).filter(Boolean).length, seconds: Math.round((Date.now() - t0) / 1000), failed: r.failed }
    pages.push(page)
    texts.push(r.failed ? `[page ${n + 1}: not read — ${r.failed}]` : r.text)
    onPage(page, jpegs.length)
  }
  return { ...shapeScan(texts), text: texts.join('\n\n').trim(), pages, model }
}
