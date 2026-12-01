#!/usr/bin/env node
// TODO stamps (METHOD §3, PLAN step 2). Every open TODO line carries an identity `[T-nnn]`, given once, never reused;
// a commit whose message says `Closes: T-nnn` moves that line to DONE with the commit. No « batch end » step to forget.
//
//   node scripts/todo-stamp.mjs                       stamp every open line that has none (a second run changes nothing)
//   node scripts/todo-stamp.mjs --check-closes ["<msg>"] exit 1 (message from the argument or TODO_CLOSES_MSG) if the message closes a stamp that is not open in TODO
//   node scripts/todo-stamp.mjs --close <rev>         move the lines the commit <rev> closes from TODO to DONE, with its sha
//
// Open line = a top-level bullet (`- ` or `- [ ] `) under a `## ` heading of TODO, the « Rules (not tasks) » section
// left out. The stamp goes right after the bullet and is followed by a space (never `(`: it would read as a link).
// A line being worked on carries `▶ <session> <day>` (day 2026-12-01 or 01/12) after its stamp; the session-start hook lists those lines.
import { readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const TODO = join(root, 'docs/TODO.md')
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
  for (const t of [read(TODO), read(DONE), read(REFUSED)]) for (const m of t.matchAll(STAMP)) max = Math.max(max, Number(m[1]))
  return max
}

const closesIn = (msg) => [...String(msg).matchAll(/^Closes:\s*(.+)$/gim)].flatMap((m) => [...m[1].matchAll(/T-(\d+)/g)].map((x) => `T-${x[1]}`))
const stampOf = (line) => /\[(T-\d+)\]/.exec(line)?.[1]

const [cmd, arg] = process.argv.slice(2)

if (!cmd) {
  const text = read(TODO)
  const eol = nl(text)
  const lines = text.split(/\r?\n/)
  let next = maxStamp()
  let n = 0
  for (const i of openLines(lines)) {
    if (stampOf(lines[i])) continue
    const id = `T-${String(++next).padStart(3, '0')}`
    lines[i] = lines[i].replace(BULLET, (b) => `${b}[${id}] `)
    n++
  }
  if (n) writeFileSync(TODO, lines.join(eol))
  console.log(n ? `Stamped ${n} TODO line(s); last ${`T-${String(next).padStart(3, '0')}`}.` : 'TODO: every open line already has a stamp (0 stamped).')
  process.exit(0)
}

if (cmd === '--check-closes') {
  const lines = read(TODO).split(/\r?\n/)
  const open = new Set(openLines(lines).map((i) => stampOf(lines[i])).filter(Boolean))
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
  const tText = read(TODO)
  const lines = tText.split(/\r?\n/)
  const moved = []
  for (const id of ids) {
    const i = openLines(lines).find((k) => stampOf(lines[k]) === id)
    if (i === undefined) { console.log(`${id}: not open in TODO (already closed?) — left as it is.`); continue }
    const text = lines[i].replace(BULLET, '').replace(/\s*▶ \S+ (\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2})/, '')
    moved.push(`- ${text} — closed by \`${sha}\``)
    lines.splice(i, 1)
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
  writeFileSync(TODO, lines.join(nl(tText)))
  console.log(`Moved to DONE: ${moved.length} line(s) closed by ${sha} (${ids.join(', ')}).`)
  process.exit(0)
}

console.log('Usage: node scripts/todo-stamp.mjs [--check-closes "<message>" | --close <rev>]')
process.exit(1)
