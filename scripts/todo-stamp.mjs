#!/usr/bin/env node
// TODO stamps (METHOD §3, PLAN step 2). Every open TODO line carries an identity `[T-nnn]`, given once, never reused;
// a commit whose message says `Closes: T-nnn` moves that line to DONE with the commit. No « batch end » step to forget.
//
//   node scripts/todo-stamp.mjs                       stamp every open line that has none (a second run changes nothing)
//   node scripts/todo-stamp.mjs --check-closes ["<msg>"] exit 1 (message from the argument or TODO_CLOSES_MSG) if the message closes a stamp that is not open in TODO
//   node scripts/todo-stamp.mjs --close <rev>         move the lines the commit <rev> closes from TODO / TODO_PARKED to DONE, with its sha
//   node scripts/todo-stamp.mjs --check-dials         exit 1 if an open line's stamp is not followed by its dials ` S[1-3]·P[1-3]` (a `?` after is allowed)
//
// Open line = a top-level bullet (`- ` or `- [ ] `) under a `## ` heading of TODO or TODO_PARKED, the « Rules (not tasks) » section
// left out. The stamp goes right after the bullet and is followed by a space (never `(`: it would read as a link).
// A line being worked on carries `▶ <session> <day>` (day 2026-12-01 or 01/12) after its stamp; the session-start hook lists those lines.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const TODO = join(root, 'docs/TODO.md')
const PARKED = join(root, 'docs/TODO_PARKED.md')
const OPEN_FILES = [TODO, PARKED] // open lines live in both
const DONE = join(root, 'docs/DONE.md')
const REFUSED = join(root, 'docs/TODO_REFUSED.md')
const read = (p) => { try { return readFileSync(p, 'utf8') } catch { return '' } }
const nl = (t) => (t.includes('\r\n') ? '\r\n' : '\n')
const STAMP = /\[T-(\d+)\]/g
const BULLET = /^- (\[ \] )?/

/** Indexes of the open lines in TODO (lines array). */
function openLines(lines) {
  const at = []
  let section = null
  lines.forEach((l, i) => {
    if (l.startsWith('## ')) section = l
    else if (section && !/^## Rules\b/.test(section) && BULLET.test(l)) at.push(i)
  })
  return at
}

/** Stamps used anywhere (TODO, DONE, refused): numbers are never reused. */
function maxStamp() {
  let max = 0
  for (const t of [read(TODO), read(PARKED), read(DONE), read(REFUSED)]) for (const m of t.matchAll(STAMP)) max = Math.max(max, Number(m[1]))
  return max
}

const closesIn = (msg) => [...String(msg).matchAll(/^Closes:\s*(.+)$/gim)].flatMap((m) => [...m[1].matchAll(/T-(\d+)/g)].map((x) => `T-${x[1]}`))
const stampOf = (line) => /\[(T-\d+)\]/.exec(line)?.[1]

const [cmd, arg] = process.argv.slice(2)

if (!cmd) {
  let next = maxStamp()
  let n = 0
  for (const f of OPEN_FILES) {
    const text = read(f)
    if (!text) continue
    const eol = nl(text)
    const lines = text.split(/\r?\n/)
    let k = 0
    for (const i of openLines(lines)) {
      if (stampOf(lines[i])) continue
      const id = `T-${String(++next).padStart(3, '0')}`
      lines[i] = lines[i].replace(BULLET, (b) => `${b}[${id}] `)
      k++
    }
    if (k) writeFileSync(f, lines.join(eol))
    n += k
  }
  console.log(n ? `Stamped ${n} TODO line(s); last ${`T-${String(next).padStart(3, '0')}`}.` : 'TODO: every open line already has a stamp (0 stamped).')
  process.exit(0)
}

if (cmd === '--check-dials') {
  const files = arg ? [arg] : OPEN_FILES // an optional path, for a scratch copy
  const bad = []
  for (const f of files) {
    const lines = read(f).split(/\r?\n/)
    for (const i of openLines(lines)) {
      if (!/\[T-\d+\] S[1-3]·P[1-3]\??(?!\d)/.test(lines[i])) bad.push(stampOf(lines[i]) ?? `(no stamp) ${lines[i].slice(0, 60)}`)
    }
  }
  if (bad.length) {
    console.log(`Refusing: open TODO line(s) without dials S[1-3]·P[1-3] after the stamp: ${bad.join(', ')}.`)
    process.exit(1)
  }
  process.exit(0)
}

if (cmd === '--check-closes') {
  const open = new Set(OPEN_FILES.flatMap((f) => { const lines = read(f).split(/\r?\n/); return openLines(lines).map((i) => stampOf(lines[i])).filter(Boolean) }))
  const bad = closesIn(arg ?? process.env.TODO_CLOSES_MSG ?? '').filter((s) => !open.has(s))
  if (bad.length) {
    const done = read(DONE)
    console.log(`Refusing: Closes: names ${bad.map((s) => `${s}${done.includes(`[${s}]`) ? ' (already in DONE)' : ' (no such open line in TODO)'}`).join(', ')}.`)
    process.exit(1)
  }
  process.exit(0)
}

if (cmd === '--close') {
  const rev = arg || 'HEAD'
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim()
  const sha = git('rev-parse', '--short', rev)
  const ids = closesIn(git('log', '-1', '--format=%B', rev))
  if (!ids.length) process.exit(0)
  const docs = OPEN_FILES.map((f) => { const t = read(f); return { f, t, lines: t.split(/\r?\n/), changed: false } })
  const moved = []
  for (const id of ids) {
    let hit = null
    for (const d of docs) { const k = openLines(d.lines).find((j) => stampOf(d.lines[j]) === id); if (k !== undefined) { hit = { d, k }; break } }
    if (!hit) { console.log(`${id}: not open in TODO (already closed?) — left as it is.`); continue }
    const text = hit.d.lines[hit.k].replace(BULLET, '').replace(/\s*▶ \S+ (\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2})/, '')
    moved.push(`- ${text} — closed by \`${sha}\``)
    hit.d.lines.splice(hit.k, 1)
    hit.d.changed = true
  }
  if (!moved.length) process.exit(0)
  const dText = read(DONE)
  const eol = nl(dText)
  const d = dText.split(/\r?\n/)
  const day = new Date().toLocaleDateString('sv-SE')
  const head = `## ${day} — closed by commits`
  let h = d.indexOf(head)
  if (h < 0) {
    h = d.findIndex((l) => l.startsWith('## '))
    if (h < 0) h = d.length
    d.splice(h, 0, head, '')
  }
  d.splice(h + 1, 0, ...moved)
  writeFileSync(DONE, d.join(eol))
  for (const d of docs) if (d.changed) writeFileSync(d.f, d.lines.join(nl(d.t)))
  console.log(`Moved to DONE: ${moved.length} line(s) closed by ${sha} (${ids.join(', ')}).`)
  process.exit(0)
}

console.log('Usage: node scripts/todo-stamp.mjs [--check-closes "<message>" | --close <rev> | --check-dials]')
process.exit(1)
