#!/usr/bin/env node
// The living docs never say what is « not yet pushed » (Pem 2026-11-29: the files are always stale). Docs are
// written at batch end, before the push; a « not pushed » line is wrong a minute later and nobody rewrites it.
// Name the commit instead (« landed in `a759229` »); `git log origin/main..` answers what has not reached origin.
// Runs in ship.ps1 on every commit (also with -NoChecks: docs-only commits are where this slips in) and in CI.
import { readFileSync } from 'node:fs'

const FILES = ['docs/TODO.md', 'docs/agent/STATE.md', 'docs/design/2026-11-20/MasterPlan.md', 'docs/README.md']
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
console.log(`docs:status:check — ${FILES.length} files, no push state`)
