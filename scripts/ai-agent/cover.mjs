/**
 * Book cover → a reading for the book form, on the studio PC (Book cover reader, docs/archive/design/2026-12-01/BookCover.scope.md).
 * Reads the cover photo the book form's door (`sendBookCover`) kept in the Vault under `covers/<uuid>.avif`, asks a local
 * vision model (Ollama) for what is PRINTED on it, and answers { title, subtitle, authors, publisher, year, isbn, text, model }.
 * Nothing leaves the PC except the Vault read — no outside service, no ISBN lookup online. The robot NEVER writes a book: the
 * form fills its empty fields from this reading and Pem's Enregistrer saves them through `save_reading`.
 *
 *   node scripts/ai-agent/cover.mjs --try <image file> [--model <name>]   read a local image, print the reading, write nothing
 */
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3'
import sharp from 'sharp'
import { requireEnv } from '../embed-worker/supabase-admin.mjs'
import { ollamaBaseUrl } from '../embed-worker/ollama-client.mjs'

/** The model that reads covers (compared on three real covers, see the build report; `AI_COVER_MODEL` changes it). */
export const COVER_MODEL = process.env.AI_COVER_MODEL?.trim() || 'qwen2.5vl:7b'
/**
 * The only key a cover job may name (written by `sendBookCover`, app/atelier/(portal)/library/cover-actions.ts). Team members
 * can queue a cover job with a payload of their own (the insert rule also pins the shape, ai_job_cover.sql), so this check —
 * before any Vault read — is what keeps the robot inside `covers/`, as `checkCardKey` does for cards.
 */
export const COVER_KEY_RE = /^covers\/[0-9a-f-]{36}\.avif$/
const TIMEOUT_MS = 180_000

const PROMPT = `This is a photo of the cover of a book or a magazine (it may be the back cover, a spine, or a photo taken at an angle). Read it carefully.
Answer with JSON only, in this exact shape (use null or [] when something is not printed, never guess, never invent, never complete a title from memory):
{"title": string|null, "subtitle": string|null, "authors": [string], "publisher": string|null, "year": string|null, "isbn": string|null,
 "text": "all the text printed on the cover, line by line"}
"title" is the main title as printed. "subtitle" the line under it, if any. "authors" only the person or people credited as the author of the whole book (the name printed with the title, or after "by" / "de" / "par"), one name per entry, in the order printed. People named in headlines, article teasers or cover lines are NOT authors: leave "authors" empty for a magazine, a newspaper or a cover that credits nobody. For a magazine, "title" is the magazine name, with the issue title or number if printed (for example "Artforum, March 2024"). "publisher" the publishing house, if printed. "year" four digits, only if a year is printed. "isbn" only digits printed next to the word ISBN or under a barcode (10 or 13 digits), otherwise null.
Language: the cover may be in any language. Copy titles, names and the publisher exactly as printed, never translated, in the same capitals and accents. "text" stays exactly as printed.`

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

/** A cover job may only name a `covers/<uuid>.avif` whose uuid is its own target (null = fine, else the reason). */
export function checkCoverKey(key, targetId) {
  if (typeof key !== 'string' || !COVER_KEY_RE.test(key)) return 'not a cover photo key'
  if (targetId != null && key !== `covers/${targetId}.avif`) return 'the key is not this job’s cover'
  return null
}

async function toJpeg(raw) {
  return sharp(raw).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer()
}

async function readVaultJpeg(key) {
  const out = await vault().send(new GetObjectCommand({ Bucket: process.env.R2_VAULT_BUCKET?.trim() || 'vault', Key: key }))
  return toJpeg(Buffer.from(await out.Body.transformToByteArray()))
}

const clip = (v, n) => (typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, n) : null)

/** Model JSON → the shape the form reads. Only known keys; an ISBN or a year that is not what it should be is dropped. */
export function shapeReading(j) {
  const o = j && typeof j === 'object' ? j : {}
  const authors = (Array.isArray(o.authors) ? o.authors : typeof o.authors === 'string' ? o.authors.split(/\s*[;&]\s*|\s+and\s+|\s+et\s+/i) : [])
    .map((a) => clip(a, 120))
    .filter(Boolean)
    .slice(0, 4)
  const isbnDigits = String(o.isbn ?? '').replace(/[\s-]/g, '').toUpperCase()
  const isbn = /^(\d{13}|\d{9}[\dX])$/.test(isbnDigits) ? isbnDigits : null
  const y = /\b(1[5-9]\d{2}|20\d{2})\b/.exec(String(o.year ?? ''))
  return {
    title: clip(o.title, 300),
    subtitle: clip(o.subtitle, 300),
    authors,
    publisher: clip(o.publisher, 160),
    year: y ? y[1] : null,
    isbn,
    text: typeof o.text === 'string' && o.text.trim() ? o.text.trim().slice(0, 4000) : null,
  }
}

async function ask(jpeg, model) {
  const res = await fetch(`${ollamaBaseUrl()}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    body: JSON.stringify({
      model,
      stream: false,
      format: 'json',
      options: { temperature: 0 },
      messages: [{ role: 'user', content: PROMPT, images: [jpeg.toString('base64')] }],
    }),
  })
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`)
  const body = await res.json()
  let j
  try {
    j = JSON.parse(body?.message?.content ?? '')
  } catch {
    throw new Error(`model answer is not JSON: ${String(body?.message?.content ?? '').slice(0, 200)}`)
  }
  return { ...shapeReading(j), model }
}

/** Read one cover photo from the Vault. Returns { title, subtitle, authors, publisher, year, isbn, text, model } or throws. */
export async function readCover(key, model = COVER_MODEL) {
  return ask(await readVaultJpeg(key), model)
}

/** Read a local image file (for `--try`): nothing is read from or written to the Vault or the database. */
export async function readCoverFile(file, model = COVER_MODEL) {
  return ask(await toJpeg(readFileSync(file)), model)
}

/** A cover queued while the PC was off is never read: it is closed after this long (the form gave up after 3 minutes). */
export const COVER_MAX_AGE_MS = 10 * 60_000

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf('--try')
  const file = at > -1 ? process.argv[at + 1] : null
  if (!file) {
    console.error('usage: node scripts/ai-agent/cover.mjs --try <image file> [--model <name>]')
    process.exit(2)
  }
  const m = process.argv.indexOf('--model')
  const model = m > -1 ? process.argv[m + 1] : COVER_MODEL
  const t0 = Date.now()
  readCoverFile(file, model)
    .then((r) => console.log(JSON.stringify({ ...r, seconds: Math.round((Date.now() - t0) / 100) / 10 }, null, 1)))
    .catch((e) => {
      console.error(e instanceof Error ? e.message : e)
      process.exit(1)
    })
}
