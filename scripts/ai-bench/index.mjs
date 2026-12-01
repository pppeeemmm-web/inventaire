/**
 * AI bench — `npm run ai:bench`. Runs every INSTALLED candidate model of each AI job on a fixed sample set and prints one page:
 * per model, per sample, fields right / wrong (word error rate for scan text and voice), seconds per item, a total per job.
 * It calls the robot's own reading code (scripts/ai-agent: cover.mjs, card.mjs, scan.mjs, the voice batch's `transcribe_audio`),
 * so it measures what production runs. Why: models were picked once per job; nothing said when a newer model is better or an
 * installed one gets worse (Pem 2026-12-01). README.md in this folder.
 *
 * The samples are NOT in the repository: a manifest outside it (default %USERPROFILE%\PEM-AI-bench\manifest.json) lists each
 * sample's local file and its expected answer. Private photos, voice notes and papers stay where they are; the bench only
 * READS them. Nothing is written to the database, the Vault or the web; no model is downloaded (a candidate is pulled by hand,
 * on Pem's OK).
 *
 *   npm run ai:bench                          every job in the manifest, every installed candidate
 *   npm run ai:bench -- --kinds cover,card    some jobs only (cover, scan, card, voice, embed)
 *   npm run ai:bench -- --models qwen2.5vl:7b,gemma3:4b   only these candidates (an Ollama name, a Whisper folder suffix, `tesseract`)
 *   npm run ai:bench -- --samples cover-1,cover-3         only these sample ids
 *   npm run ai:bench -- --manifest D:\somewhere\manifest.json   (or AI_BENCH_MANIFEST)
 *   npm run ai:bench -- --no-save             do not keep this run in <manifest folder>\runs\
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { ollamaBaseUrl, embedText } from '../embed-worker/ollama-client.mjs'
import { EMBEDDING_MODEL } from '../embed-worker/config.mjs'
import { COVER_MODEL, readCoverFile } from '../ai-agent/cover.mjs'
import { CARD_MODEL, readCardFile } from '../ai-agent/card.mjs'
import { SCAN_MODEL_ORDER, TESSERACT_ENGINE, readScanPictures, tesseractInstalled } from '../ai-agent/scan.mjs'
import { markCard, markCover, totalOf, wordErrorRate } from './compare.mjs'

const KINDS = ['cover', 'scan', 'card', 'voice', 'embed']
const VOICE_PRODUCTION = 'large-v3' // scripts/transcribe/voice_batch.py --model default
const PYTHON = process.env.TRANSCRIBE_PYTHON?.trim() || path.join(os.homedir(), '.venvs', 'transcribe', 'Scripts', 'python.exe')
const WHISPER_DIR = process.env.TRANSCRIBE_MODELS?.trim() || path.join(os.homedir(), '.venvs', 'models')

// ── arguments ─────────────────────────────────────────────────────────────────────────────────────────────────
function arg(name) {
  const i = process.argv.indexOf(name)
  return i > -1 ? process.argv[i + 1] : undefined
}
const csv = (v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : null)
const only = { kinds: csv(arg('--kinds')), models: csv(arg('--models')), samples: csv(arg('--samples')) }
const SAVE = !process.argv.includes('--no-save')
const MANIFEST = path.resolve(arg('--manifest') || process.env.AI_BENCH_MANIFEST?.trim() || path.join(os.homedir(), 'PEM-AI-bench', 'manifest.json'))

if (process.argv.includes('--help')) {
  console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').match(/\/\*\*([\s\S]*?)\*\//)[1].replace(/^ \* ?/gm, ''))
  process.exit(0)
}

// ── manifest ──────────────────────────────────────────────────────────────────────────────────────────────────
function loadManifest() {
  if (!existsSync(MANIFEST)) {
    console.error(`No manifest at ${MANIFEST}\nCopy scripts/ai-bench/manifest.example.json there and list your samples (README.md), or pass --manifest <file>.`)
    process.exit(2)
  }
  let m
  try {
    m = JSON.parse(readFileSync(MANIFEST, 'utf8'))
  // eslint-disable-next-line pem-i18n/no-silent-catch -- the manifest error is printed and the run stops
  } catch (e) {
    console.error(`Manifest is not valid JSON: ${e instanceof Error ? e.message : e}`)
    process.exit(2)
  }
  return m
}
const dir = path.dirname(MANIFEST)
const resolveFile = (f) => (path.isAbsolute(f) ? f : path.join(dir, f))
const expectedText = (s) => s.expected_text ?? (s.expected_file ? readFileSync(resolveFile(s.expected_file), 'utf8') : '')
const samplesOf = (m, kind) => (Array.isArray(m[kind]) ? m[kind] : []).filter((s) => !only.samples || only.samples.includes(s.id))

// ── Ollama ────────────────────────────────────────────────────────────────────────────────────────────────────
async function installed() {
  const res = await fetch(`${ollamaBaseUrl()}/api/tags`, { signal: AbortSignal.timeout(5000) })
  if (!res.ok) throw new Error(`Ollama ${res.status} on /api/tags`)
  return ((await res.json()).models ?? []).map((m) => ({ name: String(m.name ?? ''), caps: Array.isArray(m.capabilities) ? m.capabilities : null }))
}
const hasName = (tags, want) => tags.some((t) => t.name === want || t.name === `${want}:latest`)
const tagCaps = (t, cap) => (t.caps ? t.caps.includes(cap) : cap === 'embedding' ? /embed/i.test(t.name) : !/embed/i.test(t.name))

/** Load a model before it is timed: « seconds per item » is the work, not the loading of 6 GB (Ollama answers an empty prompt by loading). */
async function preload(model) {
  try {
    await fetch(`${ollamaBaseUrl()}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(300_000),
      body: JSON.stringify({ model, keep_alive: '10m' }),
    })
    // eslint-disable-next-line pem-i18n/no-silent-catch -- a failed preload only means the first item carries the load time; the item itself reports a real failure
  } catch {}
}

function candidates(kind, tags) {
  const want = only.models
  if (kind === 'voice') {
    const have = existsSync(WHISPER_DIR) ? readdirSync(WHISPER_DIR).filter((d) => d.startsWith('faster-whisper-') && existsSync(path.join(WHISPER_DIR, d, 'model.bin'))).map((d) => d.slice('faster-whisper-'.length)) : []
    return want ? have.filter((n) => want.includes(n)) : have
  }
  if (kind === 'scan') {
    const names = [...(tesseractInstalled() ? [TESSERACT_ENGINE] : []), ...tags.filter((t) => tagCaps(t, 'vision')).map((t) => t.name)]
    return want ? names.filter((n) => want.includes(n)) : names
  }
  if (kind === 'embed') {
    const names = tags.filter((t) => tagCaps(t, 'embedding')).map((t) => t.name)
    return want ? names.filter((n) => want.includes(n) || want.includes(n.replace(/:latest$/, ''))) : names
  }
  // cover, card: vision models
  const names = tags.filter((t) => tagCaps(t, 'vision')).map((t) => t.name)
  return want ? tags.map((t) => t.name).filter((n) => want.includes(n)) : names
}

const productionOf = (kind) => ({ cover: COVER_MODEL, card: CARD_MODEL, scan: tesseractInstalled() ? TESSERACT_ENGINE : SCAN_MODEL_ORDER[0], voice: VOICE_PRODUCTION, embed: EMBEDDING_MODEL })[kind]
const isProd = (kind, model) => model === productionOf(kind) || model === `${productionOf(kind)}:latest`

// ── one item per kind ─────────────────────────────────────────────────────────────────────────────────────────
const clip = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s))
const secs = (t0) => Math.round((Date.now() - t0) / 100) / 10

async function timed(fn) {
  const t0 = Date.now()
  try {
    return { ...(await fn()), seconds: secs(t0) }
  // eslint-disable-next-line pem-i18n/no-silent-catch -- the error is kept on the item and printed in the page
  } catch (e) {
    return { error: clip(e instanceof Error ? e.message : String(e), 120), seconds: secs(t0) }
  }
}

function needFile(s) {
  const gone = (s.files ?? [s.file ?? '']).map(resolveFile).find((f) => !existsSync(f))
  return gone ? `sample file missing: ${clip(gone, 80)}` : null
}

const itemRunners = {
  cover: (model, s) => timed(async () => ({ marks: markCover(s, await readCoverFile(resolveFile(s.file), model)) })),
  card: (model, s) => timed(async () => ({ marks: markCard(s, (await readCardFile(resolveFile(s.file), model)).contact) })),
  scan: (model, s) =>
    timed(async () => {
      const pics = (s.files ?? [s.file]).map((f) => readFileSync(resolveFile(f)))
      const r = await readScanPictures(pics, () => {}, model)
      const failed = r.pages.filter((p) => p.failed).length
      return { wer: wordErrorRate(expectedText(s), r.text), words: r.pages.reduce((n, p) => n + p.words, 0), note: failed ? `${failed} page(s) not read` : undefined }
    }),
  embed: (model, s) =>
    timed(async () => {
      const [q, ...docs] = await Promise.all([s.query, ...s.documents].map((t) => embedText(t, { model })))
      const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0)
      const cos = (a, b) => dot(a, b) / Math.sqrt(dot(a, a) * dot(b, b))
      const best = docs.map((d, i) => [cos(q, d), i]).sort((a, b) => b[0] - a[0])[0][1]
      return { marks: [{ field: 'top-1', ok: best === s.expected, unsure: s.unsure === true, expected: `#${s.expected}`, got: `#${best}` }] }
    }),
}

/** Voice: one Python process per model (it loads the model once), its BENCH lines read as they come. */
function voiceModel(model, samples) {
  const list = path.join(os.tmpdir(), `pem-ai-bench-voice-${process.pid}.json`)
  writeFileSync(list, JSON.stringify(samples.map((s) => ({ id: s.id, file: resolveFile(s.file), language: s.language ?? null }))))
  return new Promise((resolve) => {
    const got = new Map()
    let loaded = null
    let buf = ''
    let stderr = ''
    const p = spawn(PYTHON, [path.join(path.dirname(fileURLToPath(import.meta.url)), 'voice_bench.py'), '--model', model, '--files', list], {
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      windowsHide: true,
    })
    p.stdout.on('data', (b) => {
      buf += b.toString()
      let nl
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim()
        buf = buf.slice(nl + 1)
        if (!line.startsWith('BENCH ')) continue
        let j
        try {
          j = JSON.parse(line.slice(6))
        // eslint-disable-next-line pem-i18n/no-silent-catch -- a garbled BENCH line is skipped; its sample then reports « no answer »
        } catch {
          continue
        }
        if ('loaded' in j) loaded = j.loaded
        else got.set(j.id, j)
      }
    })
    p.stderr.on('data', (b) => (stderr = (stderr + b.toString()).slice(-300)))
    p.on('error', (e) => resolve({ loaded, got, fatal: e.message }))
    p.on('close', (code) => {
      rmSync(list, { force: true })
      resolve({ loaded, got, fatal: code === 0 ? null : clip(stderr.trim().split('\n').pop() || `exit ${code}`, 120) })
    })
  })
}

async function runVoice(model, samples) {
  const ready = samples.filter((s) => !needFile(s))
  const r = ready.length ? await voiceModel(model, ready) : { got: new Map(), fatal: null }
  return samples.map((s) => {
    const missing = needFile(s)
    if (missing) return { id: s.id, error: missing, seconds: 0 }
    const j = r.got.get(s.id)
    if (!j) return { id: s.id, error: r.fatal ?? 'no answer', seconds: 0 }
    if (j.error) return { id: s.id, error: clip(j.error, 120), seconds: 0 }
    return { id: s.id, wer: wordErrorRate(expectedText(s), j.text), seconds: j.seconds, audio: j.audio_seconds }
  })
}

// ── run ───────────────────────────────────────────────────────────────────────────────────────────────────────
async function main() {
  const manifest = loadManifest()
  let tags = []
  try {
    tags = await installed()
  // eslint-disable-next-line pem-i18n/no-silent-catch -- said on stderr; Tesseract and voice still run
  } catch (e) {
    console.error(`Ollama is not reachable at ${ollamaBaseUrl()} (${e instanceof Error ? e.message : e}). Cover, card, scan (vision) and embed jobs need it; Tesseract and voice do not.`)
  }
  const kinds = KINDS.filter((k) => (!only.kinds || only.kinds.includes(k)) && samplesOf(manifest, k).length)
  const run = { at: new Date().toISOString(), manifest: MANIFEST, kinds: {} }
  const lines = []
  const out = (s = '') => lines.push(s)
  const t0 = Date.now()
  console.error(`AI bench: ${kinds.join(', ') || '(nothing in the manifest)'} — ${MANIFEST}`)

  for (const kind of kinds) {
    const samples = samplesOf(manifest, kind)
    const models = candidates(kind, tags)
    run.kinds[kind] = { samples: samples.map((s) => s.id), models: {} }
    out(`${kind.toUpperCase()} — ${samples.length} sample(s)`)
    if (!models.length) {
      out(`  no installed candidate${only.models ? ` among ${only.models.join(', ')}` : ''} (the bench never downloads a model)`)
      out()
      continue
    }
    for (const model of models) {
      console.error(`  ${kind} · ${model} …`)
      const visionOrEmbed = kind !== 'voice' && !(kind === 'scan' && model === TESSERACT_ENGINE)
      if (visionOrEmbed) await preload(model)
      let items
      if (kind === 'voice') items = await runVoice(model, samples)
      else {
        items = []
        for (const s of samples) {
          const missing = needFile(s)
          const r = kind === 'embed' ? await itemRunners.embed(model, s) : missing ? { error: missing, seconds: 0 } : await itemRunners[kind](model, s)
          items.push({ id: s.id, ...r })
        }
      }
      out(`  ${model}${isProd(kind, model) ? '  ← production' : ''}`)
      let right = 0
      let total = 0
      let unsure = 0
      let rightAll = 0
      let totalAll = 0
      let errs = 0
      let words = 0
      let wrongWords = 0
      let seconds = 0
      for (const it of items) {
        seconds += it.seconds ?? 0
        const idc = clip(it.id, 22).padEnd(22)
        if (it.error) {
          errs++
          out(`    ${idc}  ERROR  ${it.error}`)
        } else if (it.marks) {
          const t = totalOf(it.marks)
          right += t.right
          total += t.total
          unsure += t.unsure
          rightAll += it.marks.filter((f) => f.ok).length
          totalAll += it.marks.length
          const bad = it.marks.filter((f) => !f.ok)
          const detail = bad.map((f) => `${f.unsure ? '~' : ''}${f.field} (got « ${clip(f.got, 28)} », want « ${clip(f.expected, 28)} »)`).join('; ')
          out(`    ${idc}  ${it.marks.filter((f) => f.ok && !f.unsure).length}/${t.total}${t.unsure ? ` +${t.unsure}~` : ''}  ${(it.seconds ?? 0).toFixed(1).padStart(5)} s  ${bad.length ? `wrong: ${detail}` : 'all right'}`)
        } else if (it.wer) {
          words += it.wer.words
          wrongWords += it.wer.errors
          out(`    ${idc}  WER ${(it.wer.wer * 100).toFixed(1).padStart(5)} %  (${it.wer.errors}/${it.wer.words} words)  ${(it.seconds ?? 0).toFixed(1).padStart(5)} s${it.audio ? `  (audio ${it.audio} s)` : ''}${it.note ? `  ${it.note}` : ''}`)
        }
      }
      const n = items.length
      const tot = total ? `${right}/${total} fields right (${Math.round((right / total) * 100)} %)${unsure ? `, ${unsure} unsure left out (counting them: ${rightAll}/${totalAll})` : ''}` : words ? `WER ${((wrongWords / words) * 100).toFixed(1)} % (${wrongWords}/${words} words)` : 'nothing scored'
      out(`    ${'TOTAL'.padEnd(22)}  ${tot} · ${n ? (seconds / n).toFixed(1) : '0'} s/item · ${seconds.toFixed(0)} s${errs ? ` · ${errs} ERROR` : ''}`)
      run.kinds[kind].models[model] = { items, total: { right, total, unsure, words, wrongWords, seconds: Math.round(seconds * 10) / 10, errors: errs, items: n } }
    }
    out()
  }
  if (only.models) {
    const known = new Set(Object.values(run.kinds).flatMap((k) => Object.keys(k.models)))
    const miss = only.models.filter((m) => ![...known].some((k) => k === m || k === `${m}:latest`))
    if (miss.length) out(`Not run (not installed for any job here — the bench never downloads): ${miss.join(', ')}`)
  }
  const prev = previousRun()
  const diff = prev ? deltas(prev, run) : []
  if (diff.length) {
    out(`Since the last run (${prev.at.slice(0, 16).replace('T', ' ')} UTC):`)
    for (const d of diff) out(`  ${d}`)
    out()
  }
  out(`Done in ${Math.round((Date.now() - t0) / 1000)} s.`)
  console.log(lines.join('\n'))
  if (SAVE && kinds.length) {
    const file = path.join(dir, 'runs', `${run.at.replace(/[:.]/g, '-')}.json`)
    mkdirSync(path.dirname(file), { recursive: true })
    writeFileSync(file, JSON.stringify(run, null, 1))
    console.log(`Run kept: ${file}`)
  }
}

// ── history: what moved since the last kept run ──────────────────────────────────────────────────────────────
function previousRun() {
  const d = path.join(dir, 'runs')
  if (!existsSync(d)) return null
  const files = readdirSync(d).filter((f) => f.endsWith('.json')).sort()
  if (!files.length) return null
  try {
    return JSON.parse(readFileSync(path.join(d, files[files.length - 1]), 'utf8'))
    // eslint-disable-next-line pem-i18n/no-silent-catch -- an unreadable old run only means no « since the last run » lines
  } catch {
    return null
  }
}

const pct = (t) => (t.total ? (t.right / t.total) * 100 : t.words ? 100 - (t.wrongWords / t.words) * 100 : null)
function deltas(prev, now) {
  const out = []
  for (const [kind, k] of Object.entries(now.kinds)) {
    for (const [model, entry] of Object.entries(k.models)) {
      const before = prev.kinds?.[kind]?.models?.[model]?.total
      const after = entry.total
      if (!before || !after || before.items !== after.items) continue // another sample set: not comparable
      const a = pct(before)
      const b = pct(after)
      if (a == null || b == null) continue
      const d = b - a
      out.push(`${kind} · ${model}: ${a.toFixed(0)} % → ${b.toFixed(0)} % ${Math.abs(d) < 0.5 ? '(same)' : d > 0 ? '(better)' : '(WORSE)'}`)
    }
  }
  return out
}

main().catch((e) => {
  console.error(e instanceof Error ? e.stack : e)
  process.exit(1)
})
