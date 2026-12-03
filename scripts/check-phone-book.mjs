/**
 * « Reading the whole phone book » (Pem 02/12, T-188 slice 7) — Building principles 5 and 6 (docs/PRINCIPLES.md).
 * WARN-ONLY for now (an inventory of today's cases); `--strict` makes it fail like principles:check.
 *
 * Rule A (principle 5, « a screen fetches what it shows »): under app/, components/, hooks/, lib/, a Supabase chain
 *   `.from('t') … .select(…)` with no narrowing step (eq / in / match / single / maybeSingle / limit / range / ilike /
 *   like / textSearch / filter / or / contains / gt / gte / lt / lte) reads the whole table. A count
 *   (`{ head: true }`) is not a read of rows. Small reference lists (techniques, statuses…) are allowed by name in
 *   scripts/phone-book-allow.json with their reason.
 * Rule B (principle 6, « reading is not saving »): in a 'use client' file, a call inside useEffect / useLayoutEffect
 *   to a function imported from a 'use server' module whose name reads (read / list / fetch / load / get / count /
 *   find / search) — a read in the Server Action line, one after the other, behind saves. Taken through
 *   `openReadOr(…)` (the screen's one GET read, lib/atelier/open-reads.ts) it is not counted. The effect body is
 *   scanned whole, so `.then(() => x())` and `afterForeground().then(() => x())` count too. Not seen: a read inside
 *   a useCallback the effect calls (the callback's body is outside the effect).
 *
 * Today's cases live in scripts/phone-book-debt.json { wholeTable: {file: n}, mountActions: {file: n} }: a file not
 * listed, or a count that grows, is reported (WARN, or FAIL with --strict); a count that drops gets « shrink the
 * list ». `--update` rewrites the debt file from the tree (only after shrinking). `--list` prints every hit with
 * its line (the inventory). `--self-test` checks the detector on a sample that must be flagged and one that must not.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const debtPath = path.join(root, 'scripts', 'phone-book-debt.json')
const allowPath = path.join(root, 'scripts', 'phone-book-allow.json')
const DIRS = ['app', 'components', 'hooks', 'lib']
const NARROW = /\.(eq|in|match|single|maybeSingle|limit|range|ilike|like|textSearch|filter|or|contains|containedBy|gt|gte|lt|lte|overlaps)\s*\(/
const READ_NAME = /^(read|list|fetch|load|get|count|find|search)[A-Z_]/
const args = new Set(process.argv.slice(2))

async function walk(dir) {
  const out = []
  let entries
  try {
    entries = await fs.readdir(path.join(root, dir), { withFileTypes: true })
  // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: a folder absent from this checkout has nothing to scan
  } catch {
    return out
  }
  for (const e of entries) {
    const rel = `${dir}/${e.name}`
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === '.next') continue
      out.push(...(await walk(rel)))
    } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(e.name) && !/\.d\.ts$/.test(e.name)) out.push(rel)
  }
  return out
}

/** Comments blanked, line breaks kept (so offsets still give line numbers). */
const stripComments = (s) =>
  s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:'"`])\/\/[^\n]*/g, (m, p) => p + ' '.repeat(m.length - p.length))
const directive = (raw, word) => {
  const s = stripComments(raw).trimStart()
  return s.startsWith(`'${word}'`) || s.startsWith(`"${word}"`)
}
const lineOf = (src, i) => src.slice(0, i).split('\n').length

/** From `start` (just after an opening paren), the index of the matching closing paren. */
function closeParen(src, start) {
  let depth = 1
  for (let i = start; i < src.length; i++) {
    const c = src[i]
    if (c === '(') depth++
    else if (c === ')' && --depth === 0) return i
  }
  return src.length
}

/** The method chain that starts at index `i` (`.from(`): up to the first `,` `;` or unmatched `)` at depth 0. */
function chainAt(src, i) {
  let depth = 0
  let j = i
  for (; j < src.length; j++) {
    const c = src[j]
    if (c === '(' || c === '[' || c === '{') depth++
    else if (c === ')' || c === ']' || c === '}') {
      if (depth === 0) break
      depth--
    } else if (depth === 0 && (c === ',' || c === ';')) break
    else if (depth === 0 && c === '\n' && !/^\s*[.?]/.test(src.slice(j + 1, j + 80))) break
  }
  return src.slice(i, j)
}

/** Rule A hits: [{ line, table }]. */
function wholeTableReads(raw, allow) {
  const src = stripComments(raw)
  const hits = []
  for (const m of src.matchAll(/\.from\(\s*['"`]([^'"`]+)['"`]\s*\)/g)) {
    const chain = chainAt(src, m.index)
    if (!/\.select\s*\(/.test(chain)) continue
    if (/head\s*:\s*true/.test(chain)) continue
    if (NARROW.test(chain)) continue
    if (allow.has(m[1])) continue
    // `let q = sb.from('t').select(…)` then `q = q.lt(…)` / `q.limit(…)` further down: narrowed later.
    const held = /(?:let|const|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:await\s+)?[\w$.]*\s*$/.exec(src.slice(Math.max(0, m.index - 120), m.index))
    if (held) {
      const later = src.slice(m.index + chain.length, m.index + chain.length + 1500)
      const v = held[1].replace(/\$/g, '\\$')
      if (new RegExp(`\\b${v}\\s*(?:=\\s*${v}\\s*)?\\.\\s*(?:eq|in|match|single|maybeSingle|limit|range|ilike|like|textSearch|filter|or|contains|containedBy|gt|gte|lt|lte|overlaps)\\s*\\(`).test(later)) continue
    }
    hits.push({ line: lineOf(src, m.index), table: m[1] })
  }
  return hits
}

/** Imported names (local binding) per module specifier. */
function imports(src) {
  const out = []
  for (const m of src.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s+from\s+['"]([^'"]+)['"]/g)) {
    if (/^import\s+type/.test(m[0])) continue
    const names = m[1]
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith('type '))
      .map((s) => (s.includes(' as ') ? s.split(' as ')[1].trim() : s))
    out.push({ spec: m[2], names })
  }
  return out
}

const serverCache = new Map()
async function isServerModule(fromFile, spec) {
  let base
  if (spec.startsWith('@/')) base = path.join(root, spec.slice(2))
  else if (spec.startsWith('.')) base = path.join(root, path.dirname(fromFile), spec)
  else return false
  if (serverCache.has(base)) return serverCache.get(base)
  let yes = false
  for (const ext of ['.ts', '.tsx', '.js', '/index.ts']) {
    try {
      yes = directive(await fs.readFile(base + ext, 'utf8'), 'use server')
      break
    // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: a missing extension, try the next
    } catch {
      /* try the next extension */
    }
  }
  serverCache.set(base, yes)
  return yes
}

/** Rule B hits: [{ line, name }]. `serverNames`: the read-named imports from 'use server' modules. */
function mountActionReads(raw, serverNames) {
  if (serverNames.size === 0) return []
  const src = stripComments(raw)
  const hits = []
  for (const m of src.matchAll(/\buse(?:Layout)?Effect\s*\(/g)) {
    const open = m.index + m[0].length
    const body = src.slice(open, closeParen(src, open))
    for (const c of body.matchAll(/\b([A-Za-z_$][\w$]*)\s*\(/g)) {
      if (!serverNames.has(c[1])) continue
      // Taken through the screen's one read: `openReadOr(key, () => readX(…))`.
      if (/openReadOr\s*\([^;]{0,200}$/.test(body.slice(Math.max(0, c.index - 200), c.index))) continue
      hits.push({ line: lineOf(src, open + c.index), name: c[1] })
    }
  }
  return hits
}

async function scanFile(file, raw, allow) {
  const res = { wholeTable: wholeTableReads(raw, allow), mountActions: [] }
  if (!directive(raw, 'use client')) return res
  const names = new Set()
  for (const imp of imports(stripComments(raw))) {
    const reads = imp.names.filter((n) => READ_NAME.test(n))
    if (reads.length && (await isServerModule(file, imp.spec))) reads.forEach((n) => names.add(n))
  }
  res.mountActions = mountActionReads(raw, names)
  return res
}

// ── self-test: one sample that must be flagged, one that must not ──
if (args.has('--self-test')) {
  const allow = new Set(['Technique'])
  const flagged = wholeTableReads(`const r = await sb.from('contact_place_lines').select('*').order('position')`, allow)
  const notFlagged = [
    `await sb.from('contact_place_lines').select('*').eq('contact_id', id)`,
    `await sb.from('Oeuvres').select('OeuvreID', { count: 'exact', head: true })`,
    `await sb.from('Technique').select('TechniqueID, Technique').order('TechniqueID')`,
    `await sb.from('note').select('id')\n      .in('id', ids)`,
  ].flatMap((s) => wholeTableReads(s, allow))
  const names = new Set(['listThings'])
  const mountFlagged = mountActionReads(`useEffect(() => { void afterForeground().then(() => listThings(1)) }, [])`, names)
  const mountNot = mountActionReads(`useEffect(() => { void openReadOr(k(1), () => listThings(1)).then(set) }, [])`, names)
  const ok = flagged.length === 1 && notFlagged.length === 0 && mountFlagged.length === 1 && mountNot.length === 0
  console.log(`phonebook:check self-test — ${ok ? 'OK' : 'FAILED'} (A: ${flagged.length}/1 flagged, ${notFlagged.length}/0 false; B: ${mountFlagged.length}/1 flagged, ${mountNot.length}/0 false)`)
  process.exit(ok ? 0 : 1)
}

let allowList = {}
try {
  allowList = JSON.parse(await fs.readFile(allowPath, 'utf8')).tables ?? {}
// eslint-disable-next-line pem-i18n/no-silent-catch -- reported and exits
} catch {
  console.error('phonebook:check — scripts/phone-book-allow.json missing or invalid')
  process.exit(1)
}
const allow = new Set(Object.keys(allowList))

const current = { wholeTable: {}, mountActions: {} }
const listing = []
for (const dir of DIRS) {
  for (const file of await walk(dir)) {
    const r = await scanFile(file, await fs.readFile(path.join(root, file), 'utf8'), allow)
    if (r.wholeTable.length) current.wholeTable[file] = r.wholeTable.length
    if (r.mountActions.length) current.mountActions[file] = r.mountActions.length
    for (const h of r.wholeTable) listing.push(`A ${file}:${h.line}  whole table ${h.table}`)
    for (const h of r.mountActions) listing.push(`B ${file}:${h.line}  Server Action read on open ${h.name}()`)
  }
}

if (args.has('--list')) for (const l of listing) console.log(l)

if (args.has('--update')) {
  await fs.writeFile(debtPath, JSON.stringify(current, null, 2) + '\n')
  console.log('phonebook:check — debt file rewritten from the tree')
  process.exit(0)
}

let debt = { wholeTable: {}, mountActions: {} }
try {
  debt = JSON.parse(await fs.readFile(debtPath, 'utf8'))
// eslint-disable-next-line pem-i18n/no-silent-catch -- reported and exits
} catch {
  console.error('phonebook:check — scripts/phone-book-debt.json missing or invalid (run with --update once)')
  process.exit(1)
}

const over = []
const shrunk = []
for (const key of ['wholeTable', 'mountActions']) {
  for (const [file, n] of Object.entries(current[key])) {
    const was = debt[key]?.[file] ?? 0
    if (n > was) over.push(`${key} ${file}: ${n} (debt ${was})`)
  }
  for (const [file, was] of Object.entries(debt[key] ?? {})) {
    const n = current[key][file] ?? 0
    if (n < was) shrunk.push(`${key} ${file}: ${was} → ${n}`)
  }
}
// ── rule C (blocking, holds today): every key a screen primes is served by its one read, and back ──
// A primed key the read never serves leaves that section without its slice (it then reads alone); a served key
// nobody primes is a read for nothing. Work card, contact card and contacts list (T-188 slice 2), Overview (slice 3).
{
  const keysSrc = await fs.readFile(path.join(root, 'lib', 'atelier', 'open-read-keys.ts'), 'utf8')
  const fnBody = (src, name) => {
    const at = src.indexOf(`function ${name}(`)
    return at < 0 ? '' : src.slice(at, src.indexOf('\n}', at))
  }
  const names = (body) => [...new Set([...body.matchAll(/\bk\.(\w+)\b/g)].map((m) => m[1]))].sort()
  const screens = [
    ['work card', 'drawerOpenKeys', ['app', 'atelier', 'works', 'drawer-open-actions.ts'], 'loadWorkDrawerOpen'],
    ['contact card', 'contactOpenKeys', ['lib', 'atelier', 'contact-open-read.ts'], 'loadContactCardOpen'],
    ['contacts list', 'contactListOpenKeys', ['lib', 'atelier', 'contact-open-read.ts'], 'loadContactListOpen'],
    ['Overview', 'overviewOpenKeys', ['app', 'atelier', 'atelier-open-actions.ts'], 'overviewJobs'],
  ]
  for (const [label, keysFn, jobsFile, jobsFn] of screens) {
    const jobsSrc = await fs.readFile(path.join(root, ...jobsFile), 'utf8')
    const primed = names(fnBody(keysSrc, keysFn))
    const served = names(fnBody(jobsSrc, jobsFn))
    const missing = primed.filter((n) => !served.includes(n))
    const extra = served.filter((n) => !primed.includes(n))
    if (!primed.length || !served.length || missing.length || extra.length) {
      console.error(`phonebook:check — FAIL ${label} open-read keys: primed but not served [${missing}], served but not primed [${extra}]${primed.length && served.length ? '' : ` (${keysFn} / ${jobsFn} not found)`}`)
      process.exit(1)
    }
  }
}

const total = (o) => Object.values(o).reduce((a, b) => a + b, 0)
const strict = args.has('--strict')
console.log(
  `phonebook:check — ${total(current.wholeTable)} whole-table reads in ${Object.keys(current.wholeTable).length} files, ` +
    `${total(current.mountActions)} Server Action reads on open in ${Object.keys(current.mountActions).length} files` +
    (strict ? '' : ' (warn only)'),
)
for (const o of over) console.log(`  ${strict ? 'FAIL' : 'WARN'} new or grown: ${o} — fetch what the screen shows (PRINCIPLES 5) / read through the screen's one GET read (PRINCIPLES 6), or list it in scripts/phone-book-allow.json with its reason and Pem's OK`)
if (shrunk.length) console.log(`  shrink the list (npm run phonebook:check -- --update): ${shrunk.join('; ')}`)
process.exit(strict && over.length ? 1 : 0)
