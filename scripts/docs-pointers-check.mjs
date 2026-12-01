/**
 * A page named by path must exist (Pem GO 2026-12-01: « a check that fails when a page name leads nowhere »).
 * The docs were reorganised (docs/reference/, docs/legal/, docs/RUNBOOK.md, docs/archive/); comments in code and
 * lines in the docs name pages by path, and nothing stopped a path from pointing at a moved file.
 * Run by `npm run docs:routes:check`, so ship.ps1 and CI block on it.
 *

 * 1. Every mention « docs/…md » or « docs/….html » in app lib components hooks scripts supabase tests .claude
 *    docs, plus CLAUDE.md and SITE_MAP.md, must exist from the repo root (a trailing #anchor / § / punctuation is
 *    dropped). Skipped: node_modules, .next, docs/archive/, docs/DONE.md, docs/agent/LOG.md (history keeps its words), .claude/settings.local.json (local).
 * Also skipped, each with its reason:
 *   - lib/whats-new.ts, lib/i18n/messages/whats-new*: past release notes, which are history.
 *   - scripts/build-guide-html.mjs, scripts/build-guide-pdf.mjs: guide tooling retired 2026-11-18; its examples
 *     name the old guide files.
 * scripts/docs-pointers-check.mjs itself (its allow-list names a path).
 * Allow-list (ALLOW below): a { file, path, reason } hit is not reported.
 *
 * 2. Every relative markdown link [text](path) in docs/reference/, docs/legal/, docs/agent/ (not LOG.md) and
 *    docs/*.md must exist, resolved from the linking file's folder.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const DIRS = ['app', 'lib', 'components', 'hooks', 'scripts', 'supabase', 'tests', '.claude', 'docs']
const EXT = /\.(ts|tsx|js|mjs|sql|ps1|py|sh|md|json|yml)$/
const SKIP_DIRS = new Set(['node_modules', '.next'])
const SKIP_FILES = new Set(['docs/DONE.md', 'docs/agent/LOG.md', '.claude/settings.local.json']) // local, untracked
const SKIP_PREFIXES = ['scripts/docs-pointers-check.mjs', 'lib/whats-new.ts', 'lib/i18n/messages/whats-new', 'scripts/build-guide-html.mjs', 'scripts/build-guide-pdf.mjs']
const ALLOW = [
  {
    file: 'supabase/sql/work_order.sql',
    path: 'docs/WORK_CUSTODY_MODEL.md',
    reason: 'the text of a `comment on` statement, kept equal to the live database comment',
  },
  {
    file: 'supabase/sql/journal_link_hubs.sql',
    path: 'docs/design/2026-12-01/WorkGuessHubs.scope.md',
    reason: 'the text of a `comment on function` statement, kept equal to the live database comment',
  },
  {
    file: 'supabase/sql/places_phase_b_switch.sql',
    path: 'docs/design/2026-11-23/Places.md',
    reason: 'a value written into the database by a migration already applied, kept equal to live',
  },
]

async function walk(dir) {
  const out = []
  let entries
  try {
    entries = await fs.readdir(path.join(root, dir), { withFileTypes: true })
  } catch {
    return out
  }
  for (const e of entries) {
    const rel = `${dir}/${e.name}`
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name) || rel === 'docs/archive') continue
      out.push(...(await walk(rel)))
    } else if (EXT.test(e.name) && !SKIP_FILES.has(rel) && !SKIP_PREFIXES.some((p) => rel.startsWith(p))) out.push(rel)
  }
  return out
}

const exists = (abs) => fs.access(abs).then(() => true, () => false)
const lineOf = (text, index) => text.slice(0, index).split('\n').length

// docs/<segments>.md|html — not part of a longer path (no word, /, . or - right before).
const pathRe = /(?<![\w/.\-])docs\/[\w\-./]*?\.(?:md|html)(?![\w\-])/g
const linkRe = /\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g

const files = ['CLAUDE.md', 'SITE_MAP.md']
for (const d of DIRS) files.push(...(await walk(d)))

const linkDoc = (f) =>
  f.endsWith('.md') &&
  f !== 'docs/agent/LOG.md' &&
  (/^docs\/(reference|legal|agent)\//.test(f) || /^docs\/[^/]+\.md$/.test(f))

const dead = []
let count = 0
for (const f of new Set(files)) {
  if (!(await exists(path.join(root, f)))) continue
  const text = await fs.readFile(path.join(root, f), 'utf8')
  for (const m of text.matchAll(pathRe)) {
    if (ALLOW.some((a) => a.file === f && a.path === m[0])) continue
    count++
    if (!(await exists(path.join(root, m[0])))) dead.push(`${f}:${lineOf(text, m.index)}  ${m[0]}`)
  }
  if (linkDoc(f)) {
    for (const m of text.matchAll(linkRe)) {
      const target = m[1].split('#')[0]
      if (!target || /^(https?:|mailto:)/.test(target)) continue
      count++
      let abs
      try {
        abs = path.resolve(root, path.dirname(f), decodeURI(target))
      } catch {
        abs = path.resolve(root, path.dirname(f), target)
      }
      if (!(await exists(abs))) dead.push(`${f}:${lineOf(text, m.index)}  ${m[1]}`)
    }
  }
}

if (dead.length) {
  console.error(`docs:pointers:check — ${dead.length} pointer(s) lead nowhere:`)
  for (const d of dead) console.error(`  ${d}`)
  console.error('Point each to the page where it lives now, or drop it.')
  process.exit(1)
}
console.log(`docs:pointers:check — ${count} pointers in ${new Set(files).size} files, none dead`)
