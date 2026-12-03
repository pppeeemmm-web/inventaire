#!/usr/bin/env node
// The living docs never say what is « not yet pushed » (Pem 2026-11-29: the files are always stale). Docs are
// written at batch end, before the push; a « not pushed » line is wrong a minute later and nobody rewrites it.
// Name the commit instead (« landed in `a759229` »); `git log origin/main..` answers what has not reached origin.
// Runs in ship.ps1 on every commit (also with -NoChecks: docs-only commits are where this slips in) and in CI.
import { readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const FILES = ['docs/TODO.md', 'docs/TODO_PARKED.md', 'docs/agent/STATE.md', 'docs/PLAN.md', 'docs/README.md']
const WORDS = /\b(not (yet )?pushed|nothing (is )?pushed|unpushed|committed locally|local draft|push on pem's word)\b/i

const hits = []
for (const f of FILES) {
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    const m = line.match(WORDS)
    if (m) hits.push(`${f}:${i + 1}: « ${m[0]} » — ${line.trim().slice(0, 120)}`)
  })
}
if (hits.length) {
  console.error('docs:status:check — a push state in a living doc goes stale at the next push. Name the commit instead:')
  for (const h of hits) console.error('  ' + h)
  process.exit(1)
}
// Every open TODO line carries its dials after the stamp (TODO.md intro).
const dials = spawnSync(process.execPath, ['scripts/todo-stamp.mjs', '--check-dials'], { encoding: 'utf8' })
if (dials.status !== 0) {
  console.error('docs:status:check — ' + (dials.stdout || dials.stderr).trim())
  process.exit(1)
}
console.log(`docs:status:check — ${FILES.length} files, no push state`)
