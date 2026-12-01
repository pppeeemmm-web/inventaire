/**
 * Files research notes of the repository in the Hub's Vault (docs/archive/design/2026-11-29/ResearchEntries.md).
 * Each note becomes ONE `document` row of kind « recherche » with its `.md` under `research/` in the Vault bucket;
 * the Journal stream shows it on its day (lib/journal/research.ts). Filing again replaces the file and updates the
 * same row (found by `storage_path`): never a duplicate.
 *
 *   node scripts/research-file.mjs --list             what counts as a research note, nothing written
 *   node scripts/research-file.mjs --all [--dry]      file every note
 *   node scripts/research-file.mjs <file.md> … [--dry] file these (others are refused)
 *
 * A research note is: docs/agent/research/*.md, docs/design/<day>/Survey_*.md, and the files named in EXTRA.
 * Not filed: cases, leads (people's names), design and plan pages.
 * Writes with the service key from .env.local, to the database and bucket that file names. Called by
 * scripts/ship.ps1 after a push that carries a note; a failed filing never blocks a push.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import { requireEnv, supabaseAdmin } from './embed-worker/supabase-admin.mjs'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const EXTRA = ['docs/design/surveys/PriceSurvey.md', 'docs/design/reverse-pricing/ReversePricing.md']
const KIND = 'recherche'
const FOLDER = 'Recherche'

const rel = (p) => path.relative(root, path.resolve(root, p)).split(path.sep).join('/')

/** Every research note of the repository, as repository paths. */
export function researchFiles() {
  const out = []
  const dir = path.join(root, 'docs/agent/research')
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) if (f.endsWith('.md')) out.push(`docs/agent/research/${f}`)
  const design = path.join(root, 'docs/design')
  if (fs.existsSync(design)) {
    for (const d of fs.readdirSync(design)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) continue
      for (const f of fs.readdirSync(path.join(design, d))) if (/^Survey_.*\.md$/.test(f)) out.push(`docs/design/${d}/${f}`)
    }
  }
  for (const f of EXTRA) if (fs.existsSync(path.join(root, f))) out.push(f)
  return out.sort()
}

const unmark = (s) => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`>#|]/g, '').replace(/\s+/g, ' ').trim()

/** Title, day, Vault key and first lines of one note. */
export function describeNote(file) {
  const text = fs.readFileSync(path.join(root, file), 'utf8')
  const base = path.basename(file)
  const dayInName = /^(\d{4}-\d{2}-\d{2})_/.exec(base)?.[1]
  const dayInDir = /\/(\d{4}-\d{2}-\d{2})\//.exec(`/${file}`)?.[1]
  const day = dayInName ?? dayInDir
  if (!day) throw new Error(`${file}: no day in its name or folder`)
  const key = `research/${dayInName ? base : `${day}_${base}`}`
  if (!/^research\/[A-Za-z0-9._-]{1,120}\.md$/.test(key)) throw new Error(`${file}: its name cannot be a Vault key (${key})`)
  const lines = text.split(/\r?\n/)
  const heading = lines.find((l) => /^#\s+\S/.test(l))
  const name = unmark(heading ?? base.replace(/\.md$/, '')).slice(0, 160)
  // First lines: the first paragraphs that are neither a heading nor a « Status: » line.
  const paras = text.split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter((p) => p && !/^#/.test(p) && !/^Status\s*:/i.test(p) && !/^[-|]{3,}/.test(p))
  let excerpt = unmark(paras.slice(0, 2).join(' '))
  if (excerpt.length > 280) excerpt = `${excerpt.slice(0, 277).replace(/\s+\S*$/, '')}…`
  return { file, key, day, name, excerpt, body: Buffer.from(text, 'utf8') }
}

function vault() {
  // R2_S3_HOST: the throwaway copy's local stand-in (scripts/stress/r2-stub.mjs). Live uses the EU endpoint.
  const host = process.env.R2_S3_HOST?.trim()
  return new S3Client({
    region: 'auto',
    endpoint: host ? `https://${host}` : `https://${requireEnv('R2_ACCOUNT_ID')}.eu.r2.cloudflarestorage.com`,
    forcePathStyle: Boolean(host),
    credentials: { accessKeyId: requireEnv('R2_ACCESS_KEY_ID'), secretAccessKey: requireEnv('R2_SECRET_ACCESS_KEY') },
  })
}

async function fileNote(db, s3, note) {
  await s3.send(new PutObjectCommand({ Bucket: process.env.R2_VAULT_BUCKET?.trim() || 'vault', Key: note.key, Body: note.body, ContentType: 'text/markdown; charset=utf-8' }))
  const fields = { name: note.name, doc_date: note.day, notes: note.excerpt, file_size: note.body.length, mime_type: 'text/markdown' }
  const { data: rows, error: readErr } = await db.from('document').select('id').eq('storage_path', note.key).limit(2)
  if (readErr) throw new Error(readErr.message)
  if (rows.length > 1) throw new Error(`${note.key}: ${rows.length} documents already point at it — not touched`)
  if (rows.length === 1) {
    const { error } = await db.from('document').update(fields).eq('id', rows[0].id)
    if (error) throw new Error(error.message)
    return 'updated'
  }
  const { error } = await db.from('document').insert({ ...fields, kind: KIND, storage_path: note.key, folder: FOLDER, source: 'file' })
  if (error) throw new Error(error.message)
  return 'filed'
}

async function main() {
  const args = process.argv.slice(2)
  const dry = args.includes('--dry')
  const known = researchFiles()
  if (args.includes('--list')) {
    for (const f of known) { const n = describeNote(f); console.log(`${n.day}  ${n.name}  ←  ${f}`) }
    return
  }
  const asked = args.includes('--all') ? known : args.filter((a) => !a.startsWith('--')).map(rel)
  if (!asked.length) { console.log('research-file: nothing asked (--all, --list, or file names)'); return }
  const notes = []
  for (const f of asked) {
    if (!known.includes(f)) { console.log(`research-file: not a research note, skipped — ${f}`); continue }
    notes.push(describeNote(f))
  }
  if (!notes.length) return
  const where = new URL(requireEnv('NEXT_PUBLIC_SUPABASE_URL')).host
  if (dry) {
    for (const n of notes) console.log(`would file → ${where}: ${n.day}  « ${n.name} »  ${n.key}  (${n.body.length} bytes)`)
    return
  }
  const db = supabaseAdmin()
  const s3 = vault()
  let failed = 0
  for (const n of notes) {
    try {
      console.log(`research-file: ${await fileNote(db, s3, n)} → ${where}: ${n.day}  « ${n.name} »`)
    } catch (e) {
      failed += 1
      console.error(`research-file: NOT filed — ${n.file}: ${e?.message ?? e}`)
    }
  }
  if (failed) process.exitCode = 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main()
