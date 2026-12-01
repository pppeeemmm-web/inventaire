// SessionStart hook (owner GO 2026-11-18; Node since 2026-11-28 — `pwsh` is not installed in cloud sessions, so the
// PowerShell version never ran there). Every session opens knowing: the git state, every branch with work not on
// main (Pem 2026-11-28: a design left on an unmerged branch was missed by the next session), the read order and
// « now »: TODO « Now », the lines marked ▶, open Kaizen, the PC's last pass. Read only; one `git fetch`. stdout goes into the session's context: keep it short.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const git = (...args) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', timeout: 20_000, stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}
const read = (p) => {
  try {
    return readFileSync(join(root, p), 'utf8')
  } catch {
    return ''
  }
}
const out = []

git('fetch', '--quiet', '--prune', 'origin')
out.push('## Session start (auto: .claude/hooks/session-start.mjs)', '```', ...git('status', '--short', '--branch').split('\n').slice(0, 25), '```')
const ahead = git('log', '--oneline', 'origin/main..HEAD').split('\n').filter(Boolean)
out.push(ahead.length ? `This checkout: ${ahead.length} commit(s) not on origin/main.` : 'This checkout: HEAD == origin/main.')

// Every remote branch holding commits that are not on main — unmerged work the next session must know about.
const here = git('rev-parse', '--abbrev-ref', 'HEAD')
const branches = git('for-each-ref', '--format=%(refname:short)', 'refs/remotes/origin').split('\n')
  .filter((b) => b && b !== 'origin/main' && b !== 'origin/HEAD' && b !== 'origin')
const open = []
for (const b of branches) {
  const n = Number(git('rev-list', '--count', `origin/main..${b}`)) || 0
  if (!n) continue
  const last = git('log', '-1', '--format=%cs %s', b)
  const docs = git('diff', '--name-only', `origin/main...${b}`, '--', 'docs/agent', 'docs/TODO.md', 'docs/design').split('\n').filter(Boolean)
  const mark = b === `origin/${here}` ? ' (this checkout)' : ''
  open.push(`- ${b}${mark}: ${n} commit(s), last ${last}${docs.length ? ` — touches ${docs.slice(0, 4).join(', ')}${docs.length > 4 ? ` +${docs.length - 4}` : ''}` : ''}`)
}
if (open.length) out.push('', `**Unmerged branches (${open.length}) — read their STATE / LOG / design changes before planning:**`, ...open.slice(0, 15))
else out.push('No unmerged branches on origin.')

const readOrder = read('docs/README.md').split('\n').find((l) => l.startsWith('**Read order'))
if (readOrder) out.push('', `docs/README.md: ${readOrder}`)

// « Now » from TODO (METHOD §2–3, PLAN step 2 — generated, so it cannot go stale; STATE keeps no next actions):
// the « Now » section, cut short, and every line marked ▶ <session> <day> (being worked on).
const todo = read('docs/TODO.md').split(/\r?\n/)
const short = (l) => l.replace(/\s+/g, ' ').slice(0, 150)
const nowAt = todo.findIndex((l) => l.startsWith('## Now'))
if (nowAt >= 0) {
  const end = todo.findIndex((l, i) => i > nowAt && l.startsWith('## '))
  const now = todo.slice(nowAt + 1, end < 0 ? undefined : end).filter((l) => l.startsWith('- '))
  out.push('', `**Now (TODO « Now », ${now.length} lines):**`, ...now.slice(0, 12).map(short))
}
const working = todo.filter((l) => l.startsWith('- ') && l.includes('▶'))
out.push(working.length ? '**Being worked on (▶):**' : 'No TODO line marked ▶ (being worked on).', ...working.map(short))

// Pem's open reports (⚑ Revue → Kaizen « App », not yet verified): every session sees them (Pem 2026-11-28 « are you
// not supposed to catch the Kaizen review things »). Read only; the key stays on this PC (.env.local). A cloud session
// has no .env.local: it is told to read them with SQL.
const KAIZEN_SQL = "select id, title, approved_at, done_at from kaizen_item where section = 'app' and verified_at is null order by id"
async function openKaizen() {
  const env = Object.fromEntries(read('.env.local').split('\n').map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*"?([^"\r]*)"?/)).filter(Boolean).map((m) => [m[1], m[2].trim()]))
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return [`Kaizen « App »: not read here (no .env.local) — read them first: \`${KAIZEN_SQL}\``]
  try {
    const r = await fetch(`${url}/rest/v1/kaizen_item?select=id,title,approved_at,done_at&section=eq.app&verified_at=is.null&order=id`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) return [`Kaizen « App »: read failed (${r.status}) — read them with SQL: \`${KAIZEN_SQL}\``]
    const rows = await r.json()
    if (!rows.length) return ['Kaizen « App »: nothing open.']
    const state = (k) => (k.done_at ? 'fixed, to verify' : k.approved_at ? 'open' : 'waits for Pem’s OK')
    return [`**Kaizen « App » — Pem's open reports (${rows.length}), handle or carry them:**`, ...rows.slice(0, 15).map((k) => `- #${k.id} (${state(k)}): ${String(k.title ?? '').replace(/\s+/g, ' ').slice(0, 110)}`)]
  } catch {
    return [`Kaizen « App »: read failed (network) — read them with SQL: \`${KAIZEN_SQL}\``]
  }
}
out.push('', ...(await openKaizen()))

// The PC's last pass (table ai_agent, « Dernier passage » on the desk); older than 3 days is said loudly.
async function pcLastPass() {
  const env = Object.fromEntries(read('.env.local').split('\n').map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*"?([^"\r]*)"?/)).filter(Boolean).map((m) => [m[1], m[2].trim()]))
  const url = env.NEXT_PUBLIC_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return "PC's last pass: not read here (no .env.local)."
  try {
    const r = await fetch(`${url}/rest/v1/ai_agent?select=seen_at&order=seen_at.desc.nullslast&limit=1`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8000),
    })
    if (!r.ok) return `PC's last pass: read failed (${r.status}).`
    const seen = (await r.json())[0]?.seen_at
    if (!seen) return "PC's last pass: none recorded."
    const days = (Date.now() - Date.parse(seen)) / 86_400_000
    return `${days > 3 ? '**PC LAST PASS IS OLD** — ' : ''}PC's last pass: ${String(seen).slice(0, 16).replace('T', ' ')} UTC (${days < 1 ? 'within a day' : `${Math.floor(days)} day(s) ago`}).`
  } catch {
    return "PC's last pass: read failed (network)."
  }
}
out.push('', await pcLastPass())

process.stdout.write(out.join('\n') + '\n')
