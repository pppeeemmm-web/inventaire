/**
 * PEM AI agent — runs on the studio PC (Pem « go for ai build », local only, 2026-11-18).
 * docs/archive/design/2026-11-18/AiDesk.notes.md, table `ai_job` (supabase/sql/ai_job.sql).
 *
 *   npm run ai:agent             run what is waiting now, one job after the other, then exit (the default:
 *                                Pem 2026-11-19 « on when I need it » — started by Bureau IA's « Lancer sur ce PC »
 *                                (pem-ai: link) or at Windows sign-in, scripts/register-ai-agent.ps1)
 *   npm run ai:agent -- --watch  keep running: heartbeat every minute, pick waiting jobs every 15 s (by hand)
 *
 * The Bureau IA screen queues jobs; this process picks them ONE AT A TIME (Whisper large-v3 and the Ollama
 * models do not fit together in 8 GB of GPU memory) and runs the same scripts as before:
 *   voice    → scripts/transcribe/voice_batch.py --run --write, then the search index
 *   describe → scripts/transcribe/describe_batch.py --write, then the search index
 *   embed    → scripts/embed-worker/index.mjs --drain
 *   card     → card.mjs: the Vault card photo read by gemma3:4b → a contact SUGGESTION in `result` (phase 3)
 *   npm run ai:agent -- --try cards/K_…avif   read one card photo, print the suggestion, write nothing
 *   scan     → scan.mjs: a Document scan (its AVIF pages in the Vault, or an older scan's PDF) read page by page by the installed vision model → its text,
 *              a SUGGESTION in `result` (kind 'scan' needs supabase/sql/ai_job_scan.sql)
 *   npm run ai:agent -- --try-scan scans/2026-…/p01.avif (or an older 2026-…_scan_…pdf)   read one scan, print the measures, save the text to a
 *              temp file on this PC, write nothing to the database
 *   web      → web.mjs: an `@name` with no card looked up on the web, or a contact's own site re-read → a contact
 *              SUGGESTION in `result` (supabase/sql/ai_job_web.sql). `node scripts/ai-agent/web.mjs --try-name …` tries one.
 *   stream   → stream.mjs: the colour of a Journal item with none (Création · Affaires · Opérations), guessed and WRITTEN
 *              through guess_stream_mark — never over a colour set by hand (supabase/sql/stream_mark.sql). Queued by the
 *              agent itself each pass (scheduleStreamGuesses, 20 at most). `node scripts/ai-agent/stream.mjs --try-cases`.
 *   cover    → cover.mjs: a book's cover photo (Vault `covers/<uuid>.avif`, queued by sendBookCover from the book form) read by the
 *              local vision model → { title, subtitle, authors, publisher, year, isbn, text, model } in `result`, a SUGGESTION the form
 *              fills its EMPTY fields from; never written to a book (supabase/sql/ai_job_cover.sql). Claimed before every other kind (the
 *              form waits 3 minutes); one still waiting after 10 minutes is closed « trop tard » unread. `node scripts/ai-agent/cover.mjs --try <file>`.
 * Every pass, after its jobs, readies the Journal tray (tray.mjs): the iPhone's synced photos, previews made on this PC only.
 *   npm run ai:agent -- --tray   the tray step alone
 *   npm run ai:agent -- --reminders-backfill 60 [--write]   T-214: the reminder guess for done stream jobs of the last 60 days that
 *                                lack it (dry run: prints what it would write; --write merges it into their `result`)
 * Uses the service key from .env.local (never leaves the PC). Nothing is sent to any other AI service.
 */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { supabaseAdmin } from '../embed-worker/supabase-admin.mjs'
import { ollamaBaseUrl } from '../embed-worker/ollama-client.mjs'
import { ensureOllamaRunning } from '../embed-worker/ensure-ollama.mjs'
import { checkCardKey, readCard } from './card.mjs'
import { COVER_MAX_AGE_MS, COVER_MODEL, checkCoverKey, readCover } from './cover.mjs'
import { nameEquipmentLines } from './equipment.mjs'
import { checkScanKey, readScan, tesseractInstalled } from './scan.mjs'
import { writeFileSync } from 'node:fs'
import { runTray } from './tray.mjs'
import { requeueCardLooks, runWebJob, scheduleSiteRereads } from './web.mjs'
import { backfillReminders, runStreamJob, scheduleStreamGuesses } from './stream.mjs'

const AGENT_ID = process.env.AI_AGENT_ID?.trim() || 'studio-pc'
const KINDS = ['voice', 'describe', 'embed', 'card', 'equipment', 'scan', 'web', 'stream', 'cover']
// The cover reader's model is listed so Bureau IA says « manquant » when it is not on this PC (AI_COVER_MODEL changes it).
const MODELS = ['nomic-embed-text', 'llama3.2:1b', 'gemma3:4b', ...(COVER_MODEL === 'gemma3:4b' ? [] : [COVER_MODEL])]
const POLL_MS = 15_000
const HEARTBEAT_MS = 60_000
const LOG_TAIL = 4000
const PYTHON = path.join(os.homedir(), '.venvs', 'transcribe', 'Scripts', 'python.exe')
const WATCH = process.argv.includes('--watch')

const sb = supabaseAdmin()

/** The running job's output so far: pushed to its row every 2 s so Bureau IA shows it live (Pem 2026-11-20). */
let live = null

function log(...a) {
  const line = [new Date().toISOString().slice(11, 19), ...a].join(' ')
  console.log(line)
  liveAppend(`${line}
`)
}

function liveAppend(s) {
  if (!live) return
  live.out = (live.out + s).slice(-LOG_TAIL)
  live.dirty = true
}

async function liveFlush() {
  if (!live?.dirty) return
  live.dirty = false
  const { error } = await sb.from('ai_job').update({ result: { log: live.out } }).eq('id', live.id).eq('status', 'running')
  if (error) console.log('live log failed:', error.message)
}

/** Run one command, keep the tail of its output (stdout + stderr) for the job row. */
function run(cmd, args) {
  return new Promise((resolve) => {
    let out = ''
    const p = spawn(cmd, args, { cwd: process.cwd(), env: { ...process.env, PYTHONIOENCODING: 'utf-8' }, windowsHide: true })
    const keep = (b) => {
      const s = b.toString()
      process.stdout.write(s)
      liveAppend(s)
      out = (out + s).slice(-LOG_TAIL)
    }
    p.stdout.on('data', keep)
    p.stderr.on('data', keep)
    p.on('error', (e) => resolve({ code: -1, out: `${out}\n${e.message}` }))
    p.on('close', (code) => resolve({ code: code ?? -1, out }))
  })
}

const drainIndex = () => run(process.execPath, ['scripts/embed-worker/index.mjs', '--drain'])

/** Card job: the key must be this contact's card photo (checkCardKey), then the local vision model reads it. */
async function runCardJob(job) {
  const refused = await checkCardKey(sb, job.payload?.key, job.target_id)
  if (refused) return { code: 1, out: `refused: ${refused}` }
  await ensureOllamaRunning()
  try {
    const r = await readCard(job.payload.key)
    return { code: 0, out: `${r.model}: read`, result: r }
  } catch (e) {
    return { code: 1, out: e instanceof Error ? e.message : String(e) }
  }
}

/**
 * Cover job: the key must be `covers/<this job's uuid>.avif` (checkCoverKey — team members queue the payload themselves, so this
 * is what keeps the robot inside `covers/`), then the local vision model reads the photo. The reading is a SUGGESTION in `result`.
 */
async function runCoverJob(job) {
  const refused = checkCoverKey(job.payload?.key, job.target_id)
  if (refused) return { code: 1, out: `refused: ${refused}` }
  await ensureOllamaRunning()
  try {
    const r = await readCover(job.payload.key)
    return { code: 0, out: `${r.model}: read`, result: r }
  } catch (e) {
    return { code: 1, out: e instanceof Error ? e.message : String(e) }
  }
}

/** Equipment job: the spoken list named line by line by the local model → a SUGGESTION in `result`. */
async function runEquipmentJob(job) {
  await ensureOllamaRunning()
  try {
    const r = await nameEquipmentLines(job.payload)
    return { code: 0, out: `${r.model}: ${r.lines.length} lines`, result: r }
  } catch (e) {
    return { code: 1, out: e instanceof Error ? e.message : String(e) }
  }
}

/** Scan job: the key must be a scan the Document screen filed (checkScanKey), then Tesseract (or, without it, the vision model) reads each page. */
async function runScanJob(job) {
  const checked = await checkScanKey(sb, job.payload?.key, job.target_id)
  if ('refused' in checked) return { code: 1, out: `refused: ${checked.refused}` }
  // The row's count is the truth; the job's own (`payload.pages`) is only compared, and a difference said.
  if (checked.pageCount != null && job.payload?.pages != null && Number(job.payload.pages) !== checked.pageCount) {
    log(`scan: the job says ${job.payload.pages} page(s), the scan has ${checked.pageCount} — reading ${checked.pageCount}`)
  }
  if (!tesseractInstalled()) await ensureOllamaRunning()
  try {
    const r = await readScan(job.payload.key, (p, total) => log(`page ${p.n}/${total}: ${p.words} words in ${p.seconds} s${p.failed ? ` — NOT READ (${p.failed})` : ''}`), checked.pageCount)
    return { code: 0, out: `${r.model}: ${r.pages.length} page(s), ${r.pages.reduce((n, p) => n + p.words, 0)} words`, result: r }
  } catch (e) {
    return { code: 1, out: e instanceof Error ? e.message : String(e) }
  }
}

async function runJob(job) {
  const kind = job.kind
  if (kind === 'scan') return runScanJob(job)
  if (kind === 'card') return runCardJob(job)
  if (kind === 'cover') return runCoverJob(job)
  if (kind === 'equipment') return runEquipmentJob(job)
  if (kind === 'web') {
    await ensureOllamaRunning()
    return runWebJob(sb, job, log)
  }
  if (kind === 'embed') {
    await ensureOllamaRunning()
    return drainIndex()
  }
  if (kind === 'stream') {
    await ensureOllamaRunning()
    return runStreamJob(sb, job, log)
  }
  if (!existsSync(PYTHON)) return { code: -1, out: `No Python venv at ${PYTHON}` }
  const step =
    kind === 'voice'
      ? await run(PYTHON, ['scripts/transcribe/voice_batch.py', '--run', '--write'])
      : await run(PYTHON, ['scripts/transcribe/describe_batch.py', '--write'])
  if (step.code !== 0) return step
  // New transcripts / descriptions change the works' search text: index them right after (as the .ps1 scripts did).
  await ensureOllamaRunning()
  const idx = await drainIndex()
  return { code: idx.code, out: `${step.out}\n--- search index ---\n${idx.out}`.slice(-LOG_TAIL) }
}

async function heartbeat() {
  let names = null
  try {
    const res = await fetch(`${ollamaBaseUrl()}/api/tags`, { signal: AbortSignal.timeout(3000) })
    if (res.ok) names = ((await res.json()).models ?? []).map((m) => m.name ?? '')
  } catch {
    names = null
  }
  const has = (m) => (names ? names.some((n) => n === m || n === `${m}:latest`) : false)
  const models = [
    // The models the jobs need, present or not…
    ...MODELS.map((m) => ({ name: m, present: has(m) })),
    // …then everything else Ollama has on this PC, read each time (Pem 2026-11-29: the list was typed by hand and
    // missed a reader installed two weeks before).
    ...(names ?? []).filter((n) => n && !MODELS.some((m) => n === m || n === `${m}:latest`)).sort().map((n) => ({ name: n, present: true })),
    { name: 'whisper', present: existsSync(PYTHON) },
    // The scan reader since 2026-11-29 (scan.mjs): without it, scans fall back to the vision model.
    { name: 'tesseract', present: tesseractInstalled() },
  ]
  const { error } = await sb
    .from('ai_agent')
    .upsert({ id: AGENT_ID, seen_at: new Date().toISOString(), models, version: process.env.npm_package_version ?? null })
  if (error) log('heartbeat failed:', error.message)
}

/**
 * A cover queued while the PC was off (or busy past the form's 3 minutes) is never read: the form has given up, the team has no
 * UPDATE on `ai_job` and a waiting row adds 1 to Pem's badge. Closed here as failed « trop tard », without a Vault read.
 */
async function expireStaleCovers() {
  const cutoff = new Date(Date.now() - COVER_MAX_AGE_MS).toISOString()
  const { data, error } = await sb
    .from('ai_job')
    .update({ status: 'failed', done_at: new Date().toISOString(), error: 'trop tard', result: { log: 'trop tard: la couverture attendait depuis plus de 10 minutes, elle n’a pas été lue' } })
    .eq('kind', 'cover')
    .eq('status', 'waiting')
    .lt('created_at', cutoff)
    .select('id')
  if (error) log('stale covers failed:', error.message)
  else if (data?.length) log(`${data.length} cover(s) waited too long — closed unread`)
}

/**
 * Take the oldest waiting job of a kind this agent runs; null when none (or another agent took it first). Covers come
 * first (a person is waiting on the form for 3 minutes; a voice note ahead of one would make it fail); stream colour
 * guesses come last: twenty of them never hold up a voice note or a scan queued after them.
 */
async function claim() {
  await expireStaleCovers()
  let job = null
  for (const pass of ['cover', 'other', 'stream']) {
    let q = sb.from('ai_job').select('id').eq('status', 'waiting').order('created_at').limit(1)
    q = pass === 'cover' ? q.eq('kind', 'cover') : pass === 'stream' ? q.eq('kind', 'stream') : q.in('kind', KINDS.filter((k) => k !== 'stream' && k !== 'cover'))
    const { data, error } = await q
    if (error) {
      log('read failed:', error.message)
      return null
    }
    job = data?.[0] ?? null
    if (job) break
  }
  if (!job) return null
  const { data: got, error: e2 } = await sb
    .from('ai_job')
    .update({ status: 'running', started_at: new Date().toISOString() })
    .eq('id', job.id)
    .eq('status', 'waiting')
    .select('id, kind, target_id, payload')
  if (e2) log('claim failed:', e2.message)
  return got?.[0] ?? null
}

async function drainQueue() {
  for (;;) {
    const job = await claim()
    if (!job) return
    live = { id: job.id, out: '', dirty: false }
    const timer = setInterval(() => void liveFlush(), 2000)
    log(`job ${job.id} (${job.kind}) started`)
    const r = await runJob(job).catch((e) => ({ code: -1, out: e instanceof Error ? e.message : String(e) }))
    clearInterval(timer)
    live = null
    const ok = r.code === 0
    const { error } = await sb
      .from('ai_job')
      .update({
        status: ok ? 'done' : 'failed',
        done_at: new Date().toISOString(),
        result: r.result ? { ...r.result, log: r.out } : { log: r.out },
        error: ok ? null : `exit ${r.code}`,
        // A job may close itself (web.mjs: a site re-read with nothing new); decided_by stays empty = the PC.
        ...(ok && r.decision ? { decision: r.decision, decided_at: new Date().toISOString() } : {}),
      })
      .eq('id', job.id)
    if (error) log('save failed:', error.message)
    log(`job ${job.id} (${job.kind}) ${ok ? 'done' : `failed (exit ${r.code})`}`)
  }
}

/**
 * Stream colours: queue the guesses of this pass (the queue runs them); a failure there never stops the jobs.
 * Off until Pem says the PC may colour live items: `AI_STREAM_GUESSES=1` in .env.local turns it on.
 */
async function streamStep() {
  if (process.env.AI_STREAM_GUESSES !== '1') return
  try {
    await scheduleStreamGuesses(sb, log)
    // eslint-disable-next-line pem-i18n/no-silent-catch -- logged here; the jobs carry on
  } catch (e) {
    log('stream colours failed:', e instanceof Error ? e.message : String(e))
  }
}

/** The Journal tray (local files only); a failure there never stops the jobs. */
async function trayStep() {
  try {
    await runTray(log)
    // eslint-disable-next-line pem-i18n/no-silent-catch -- logged above; the jobs carry on
  } catch (e) {
    log('tray failed:', e instanceof Error ? e.message : String(e))
  }
}

async function main() {
  if (process.argv.includes('--tray')) {
    await runTray(log)
    return
  }
  const tryAt = process.argv.indexOf('--try')
  if (tryAt > -1) {
    const key = process.argv[tryAt + 1]
    const refused = await checkCardKey(sb, key, null)
    if (refused) throw new Error(refused)
    await ensureOllamaRunning()
    console.log(JSON.stringify(await readCard(key), null, 1))
    return
  }
  const tryScanAt = process.argv.indexOf('--try-scan')
  if (tryScanAt > -1) {
    const key = process.argv[tryScanAt + 1]
    const checked = await checkScanKey(sb, key, null)
    if ('refused' in checked) throw new Error(checked.refused)
    if (!tesseractInstalled()) await ensureOllamaRunning()
    const r = await readScan(key, (p, total) => console.log(`page ${p.n}/${total}: ${p.words} words in ${p.seconds} s${p.failed ? ` — NOT READ (${p.failed})` : ''}`), checked.pageCount)
    const file = path.join(os.tmpdir(), `pem-scan-${Date.now()}.txt`)
    writeFileSync(file, r.text)
    console.log(`${r.model}: ${r.pages.length} page(s), ${r.text.length} characters → ${file}`)
    return
  }
  // T-214: the reminder guess for done stream jobs that predate it. Dry run unless --write; touches done jobs only.
  const backfillAt = process.argv.indexOf('--reminders-backfill')
  if (backfillAt > -1) {
    const days = Number(process.argv[backfillAt + 1])
    if (!Number.isInteger(days) || days < 1) throw new Error('usage: --reminders-backfill <days> [--write]')
    await backfillReminders(sb, days, { write: process.argv.includes('--write'), log: console.log })
    return
  }
  // One agent at a time (T-175: the hourly task may start while a long pass runs; start-hidden.vbs returns at once, so
  // the task's IgnoreNew cannot see it). Before the reset below, which would fail the running pass's jobs.
  const lockFile = path.join(os.tmpdir(), 'pem-ai-agent.lock')
  const alive = (pid) => {
    try {
      process.kill(pid, 0)
      return true
    // eslint-disable-next-line pem-i18n/no-silent-catch -- the answer is the return value: ESRCH = gone, EPERM = alive
    } catch (e) {
      return e?.code === 'EPERM'
    }
  }
  for (let attempt = 0; ; attempt++) {
    try {
      writeFileSync(lockFile, String(process.pid), { flag: 'wx' })
      break
    } catch (e) {
      if (e?.code !== 'EEXIST' || attempt > 3) throw e
      let other = NaN
      try {
        other = parseInt(readFileSync(lockFile, 'utf8'), 10)
      // eslint-disable-next-line pem-i18n/no-silent-catch -- the lock vanished or is unreadable: treated as stale, retried below
      } catch {}
      if (Number.isInteger(other) && other !== process.pid && alive(other)) {
        console.log(`another pass is running (pid ${other}), stopping`)
        process.exit(0)
      }
      try {
        unlinkSync(lockFile)
      // eslint-disable-next-line pem-i18n/no-silent-catch -- another pass removed it first: the next attempt decides
      } catch {}
    }
  }
  const dropLock = () => {
    try {
      if (readFileSync(lockFile, 'utf8').trim() === String(process.pid)) unlinkSync(lockFile)
    // eslint-disable-next-line pem-i18n/no-silent-catch -- at exit: nothing more to do if the lock is already gone
    } catch {}
  }
  process.on('exit', dropLock)
  process.on('SIGINT', () => process.exit(130))
  process.on('SIGTERM', () => process.exit(143))
  // A job left « running » belongs to a previous agent that was stopped: mark it failed so it can be queued again.
  const { error } = await sb
    .from('ai_job')
    .update({ status: 'failed', error: 'agent restarted while running', done_at: new Date().toISOString() })
    .eq('status', 'running')
    .in('kind', KINDS)
  if (error) log('reset failed:', error.message)
  // A card look that failed on an outside refusal (429…) goes back in the queue, spaced and at most 3 times (T-175).
  await requeueCardLooks(sb, log).catch((e) => log('card looks to retry failed:', e instanceof Error ? e.message : String(e)))

  await heartbeat()
  if (!WATCH) {
    // One pass: the desk shows « En cours » from the running job, then « Dernier passage » from this last check-in.
    log(`PEM AI agent « ${AGENT_ID} »: one pass`)
    await drainQueue()
    // The desk starts this pass at the click, before its job is saved — and saving it took 15 s on 2026-11-28
    // (job 16 landed 0.4 s after a 12 s wait had given up: Pem « nothing works on that AI desk »). Look again every
    // 3 s for a full minute, and once more after the photos.
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 3000))
      await drainQueue()
    }
    // After the voice and scan jobs, which make the texts the colours are guessed from.
    await streamStep()
    await drainQueue()
    await heartbeat()
    // After the jobs and the check-in, so a voice note and « Dernier passage » never wait for photos.
    await trayStep()
    // Contacts' sites on their rhythm (web.mjs: yearly, sooner in an active follow-up; two a pass).
    await scheduleSiteRereads(sb, log).catch((e) => log('site re-reads failed:', e instanceof Error ? e.message : String(e)))
    await drainQueue()
    log('nothing left — stopping')
    return
  }
  log(`PEM AI agent « ${AGENT_ID} » running — Ctrl+C to stop`)
  setInterval(() => void heartbeat(), HEARTBEAT_MS)
  let busy = false
  const tick = async () => {
    if (busy) return
    busy = true
    try {
      await drainQueue()
    } catch (e) {
      log('error:', e instanceof Error ? e.message : e)
    } finally {
      busy = false
    }
  }
  await tick()
  setInterval(() => void tick(), POLL_MS)
  // The tray on its own timer (every 10 min), never in the way of the jobs.
  let trayBusy = false
  const trayTick = async () => {
    if (trayBusy) return
    trayBusy = true
    await trayStep()
    await scheduleSiteRereads(sb, log, { daily: true }).catch((e) => log('site re-reads failed:', e instanceof Error ? e.message : String(e)))
    trayBusy = false
  }
  void trayTick()
  setInterval(() => void trayTick(), 10 * 60_000)
  // Stream colours on their own timer (every 5 min): it only queues; the 15 s tick runs the jobs.
  let streamBusy = false
  const streamTick = async () => {
    if (streamBusy) return
    streamBusy = true
    await streamStep()
    streamBusy = false
  }
  setTimeout(() => void streamTick(), 30_000)
  setInterval(() => void streamTick(), 5 * 60_000)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
