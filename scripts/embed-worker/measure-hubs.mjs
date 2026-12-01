// Kaizen #95 — « the ✦ work guess repeats the same works ». READ ONLY measurement: replays candidate rules of
// `journal_propose_links` on Pem's decided AI work proposals and on the last embedded Journal lines.
// Prints ids, scores and counts only — never Journal text (the SQL below does not select any).
//
// Usage: node scripts/embed-worker/measure-hubs.mjs [--save file.json] [--from file.json]
//   --save  keep the fetched numbers (ids + scores) in a file; --from replays from that file without touching live.
// Live read goes through the Management API read-only endpoint, same token as scripts/scope.mjs / live-checks.mjs
// (PEM_ENV_FILE overrides the .env.local path; worktrees read the main checkout's).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const arg = (k) => (args.includes(k) ? args[args.indexOf(k) + 1] : null)

const TOP = 60 // raw-closest works kept per entry (enough to rank by an adjusted score too)

async function live(sql) {
  const candidates = [process.env.PEM_ENV_FILE, path.join(root, '.env.local'), path.join(root, '..', '..', 'app', '.env.local')]
  const envFile = candidates.find((f) => f && fs.existsSync(f))
  if (!envFile) throw new Error('no .env.local')
  const env = fs.readFileSync(envFile, 'utf8')
  const val = (k) => (new RegExp(`^${k}\\s*=\\s*(.*)$`, 'm').exec(env)?.[1] ?? '').trim().replace(/^["']|["']$/g, '')
  const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(val('NEXT_PUBLIC_SUPABASE_URL'))?.[1]
  const token = val('SUPABASE_ACCESS_TOKEN')
  if (!ref || !token) throw new Error('token or URL missing')
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query/read-only`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: "set search_path to public, extensions; " + sql }),
    signal: AbortSignal.timeout(170_000),
  })
  const t = await r.text()
  if (!r.ok) throw new Error(`live read failed ${r.status}: ${t.slice(0, 200)}`)
  return JSON.parse(t)
}

async function fetchData() {
  // Works: id + hub measures. rJ = mean closeness to all embedded Journal lines (today's correction);
  // rW10 / rW50 = mean closeness to the 10 / 50 nearest OTHER works; rA10 = to the 10 nearest other embedded nodes of any kind.
  const hubs = await live(`
    with w as (
      select o."OeuvreID" as id, n.embedding as emb, n.source_pk
      from public.nodes n join public."Oeuvres" o on o."OeuvreID"::text = n.source_pk and o.deleted_at is null
      where n.node_type = 'oeuvre' and n.embedding is not null)
    select w.id,
      (select avg(1 - (w.emb <=> e.embedding)) from public.nodes e where e.node_type = 'journal_entry' and e.embedding is not null)::float8 as "rJ",
      (select stddev_pop(1 - (w.emb <=> e.embedding)) from public.nodes e where e.node_type = 'journal_entry' and e.embedding is not null)::float8 as "sJ",
      (select avg(c) filter (where rn <= 10) from (select 1 - (w.emb <=> x.embedding) c, row_number() over (order by w.emb <=> x.embedding) rn
         from public.nodes x where x.node_type = 'oeuvre' and x.embedding is not null and x.source_pk <> w.source_pk order by w.emb <=> x.embedding limit 10) q)::float8 as "rW10",
      (select avg(c) from (select 1 - (w.emb <=> x.embedding) c
         from public.nodes x where x.node_type = 'oeuvre' and x.embedding is not null and x.source_pk <> w.source_pk order by w.emb <=> x.embedding limit 50) q)::float8 as "rW50",
      (select avg(c) from (select 1 - (w.emb <=> x.embedding) c
         from public.nodes x where x.embedding is not null and not (x.node_type = 'oeuvre' and x.source_pk = w.source_pk) order by w.emb <=> x.embedding limit 10) q)::float8 as "rA10"
    from w order by w.id`)
  // Entries: embedded Journal lines (id + time only).
  const entries = await live(`
    select je.id, extract(epoch from je.created_at)::float8 * 1000 as t
    from public.journal_entry je join public.nodes n on n.node_type = 'journal_entry' and n.source_pk = je.id::text
    where n.embedding is not null order by je.id`)
  // Candidates: per entry the TOP raw-closest live works + every decided pair.
  const cand = await live(`
    with e as (select je.id, n.embedding emb from public.journal_entry je join public.nodes n on n.node_type = 'journal_entry' and n.source_pk = je.id::text where n.embedding is not null),
    w as (select o."OeuvreID" as id, n.embedding emb from public.nodes n join public."Oeuvres" o on o."OeuvreID"::text = n.source_pk and o.deleted_at is null where n.node_type = 'oeuvre' and n.embedding is not null),
    top as (select e.id e, x.id w, x.c from e cross join lateral (select w.id, (1 - (w.emb <=> e.emb))::float8 c from w order by w.emb <=> e.emb limit ${TOP}) x),
    dec as (select l.entry_id e, l.oeuvre_id w from public.journal_entry_link l join e on e.id = l.entry_id where l.proposed_by = 'ai' and l.oeuvre_id is not null),
    pairs as (select e, w, c, true as intop from top union all select d.e, d.w, (1 - (w.emb <=> e.emb))::float8, false from dec d join e on e.id = d.e join w on w.id = d.w where not exists (select 1 from top t where t.e = d.e and t.w = d.w))
    -- r = rank of this Journal line among ALL embedded lines by closeness to the work (1 = the work's closest line)
    select p.e, p.w, p.c, p.intop, 1 + (select count(*) from e e2 where 1 - (w.emb <=> e2.emb) > p.c) as r
    from pairs p join w on w.id = p.w order by 1, 3 desc`)
  // Decisions on AI work proposals: yes = validated, no = refused by a person (rejected_by set), sys = retired by the 2026-11-12 rule
  // (rejected_by null), open = not decided. at = decision time.
  const decided = await live(`
    select l.entry_id e, l.oeuvre_id w,
      case when l.validated_at is not null then 'yes' when l.rejected_at is not null and l.rejected_by is not null then 'no'
           when l.rejected_at is not null then 'sys' else 'open' end as d,
      extract(epoch from coalesce(l.validated_at, l.rejected_at))::float8 * 1000 as at
    from public.journal_entry_link l where l.proposed_by = 'ai' and l.oeuvre_id is not null order by l.id`)
  return { hubs, entries, cand, decided }
}

const mean = (a) => a.reduce((sum, x) => sum + x, 0) / (a.length || 1)
const DAY = 86400000

// A rule = {
//   min      cosine floor (0.60 today)
//   hubs     [{m, margin}] closeness minus a hub measure must reach margin (today: rJ 0.05)
//   z        per-work standard score over the Journal lines: (cos - rJ) / sJ >= z
//   rankR    mutual neighbour: the line must be among the work's R closest Journal lines (r <= R)
//   mode     'today' = take the raw-closest work, then test it; 'best' = test every candidate, keep the best by adjusted score
//   rest     {n, days|null} a work refused by a person n times (in the last `days`, or ever) before this line is skipped
//   cap      {n, days} a work this replay already proposed n times in the last `days` is skipped
// }
// Replay: every embedded Journal line in time order, K = 1 work per line (the worker's K).
function proposals(D, rule) {
  const H = new Map(D.hubs.map((h) => [h.id, h]))
  const tOf = new Map(D.entries.map((x) => [x.id, x.t]))
  const byEntry = new Map()
  for (const c of D.cand) byEntry.set(c.e, [...(byEntry.get(c.e) ?? []), c])
  const refusals = D.decided.filter((x) => x.d === 'no')
  const passes = (c, h, r) =>
    c >= rule.min &&
    (rule.hubs ?? []).every(({ m, margin }) => c - h[m] >= margin) &&
    (rule.z == null || (c - h.rJ) / h.sJ >= rule.z) &&
    (rule.rankR == null || r <= rule.rankR)
  const adj = (c, h) => (rule.z != null ? (c - h.rJ) / h.sJ : c - (rule.hubs?.[0] ? h[rule.hubs[0].m] : 0))
  const rested = (w, t) => {
    if (!rule.rest) return false
    const lim = rule.rest.days == null ? -Infinity : t - rule.rest.days * DAY
    return refusals.filter((x) => x.w === w && x.at < t && x.at >= lim).length >= rule.rest.n
  }
  const out = new Map() // entry -> work
  const given = [] // {w, t}
  const capped = (w, t) => rule.cap && given.filter((g) => g.w === w && g.t >= t - rule.cap.days * DAY).length >= rule.cap.n
  const order = [...byEntry.keys()].sort((a, b) => (tOf.get(a) ?? 0) - (tOf.get(b) ?? 0))
  for (const e of order) {
    const t = tOf.get(e) ?? 0
    const list = byEntry.get(e).filter((x) => x.intop && H.has(x.w) && !rested(x.w, t) && !capped(x.w, t))
    let pick = null
    if (rule.mode === 'best') {
      const ok = list.filter((x) => passes(x.c, H.get(x.w), x.r)).sort((a, b) => adj(b.c, H.get(b.w)) - adj(a.c, H.get(a.w)))
      pick = ok[0] ?? null
    } else {
      const top = [...list].sort((a, b) => b.c - a.c)[0]
      pick = top && passes(top.c, H.get(top.w), top.r) ? top : null
    }
    if (pick) { out.set(e, pick.w); given.push({ e, w: pick.w, t }) }
  }
  // Decided pairs: kept as proposed (the pair is the replay's pick) / kept by the tests alone (any rank)
  const pairOf = new Map(D.cand.map((x) => [`${x.e}:${x.w}`, x]))
  const keep = { yes: [0, 0, 0], no: [0, 0, 0], sys: [0, 0, 0] } // [total, picked, passes the tests]
  for (const x of D.decided) {
    if (!keep[x.d]) continue
    const t = tOf.get(x.e)
    const pair = pairOf.get(`${x.e}:${x.w}`)
    if (t == null || !pair || !H.has(x.w)) continue
    keep[x.d][0]++
    if (out.get(x.e) === x.w) keep[x.d][1]++
    // the cap counts what the replay had already given this work in the window before this line (not the line's own pick)
    const capHit = rule.cap && given.filter((g) => g.e !== x.e && g.w === x.w && g.t <= t && g.t >= t - rule.cap.days * DAY).length >= rule.cap.n
    if (!rested(x.w, t) && !capHit && passes(pair.c, H.get(x.w), pair.r)) keep[x.d][2]++
  }
  const counts = new Map()
  for (const w of out.values()) counts.set(w, (counts.get(w) ?? 0) + 1)
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w, n]) => `#${w}x${n}`)
  return { n: out.size, distinct: counts.size, max: Math.max(0, ...counts.values()), top, keep }
}

function line(name, r) {
  const k = r.keep
  return `${name.padEnd(44)} yes ${String(k.yes[2]).padStart(2)}/${k.yes[0]} pick ${String(k.yes[1]).padStart(2)} | pem-no ${String(k.no[2]).padStart(2)}/${k.no[0]} pick ${String(k.no[1]).padStart(2)} | proposals ${String(r.n).padStart(2)} distinct ${String(r.distinct).padStart(2)} max x${r.max} ${r.top.join(' ')}`
}

function replay(D) {
  const base = { min: 0.6, mode: 'today', hubs: [{ m: 'rJ', margin: 0.05 }] }
  const tally = {}
  for (const x of D.decided) tally[x.d] = (tally[x.d] ?? 0) + 1
  console.log(`embedded Journal lines ${D.entries.length}; works with hub row ${D.hubs.length}; AI work links ${D.decided.length} ${JSON.stringify(tally)}`)
  console.log('yes/no columns: pairs the rule lets through by its tests / of pairs scorable; pick = pairs that are also the replay chosen work for that line')
  for (const m of ['rJ', 'sJ', 'rW10', 'rA10']) {
    const v = D.hubs.map((h) => h[m]).sort((a, b) => a - b)
    console.log(`hub ${m}: min ${v[0].toFixed(3)} median ${v[v.length >> 1].toFixed(3)} max ${v.at(-1).toFixed(3)}`)
  }
  const rows = []
  const add = (name, rule) => rows.push([name, rule])
  add('A0 today (0.60, rJ+0.05, raw top-1)', base)
  add('A0b same, no hub margin', { ...base, hubs: [] })
  for (const margin of [0.075, 0.1, 0.125]) add(`a1 rJ margin ${margin} (today mode)`, { ...base, hubs: [{ m: 'rJ', margin }] })
  for (const m of ['rW10', 'rA10']) for (const margin of [-0.3, -0.25, -0.2]) add(`a3 CSLS ${m} margin ${margin}`, { ...base, hubs: [{ m, margin }] })
  for (const z of [1, 1.5, 2, 2.5, 3]) add(`a2 z>=${z} (today mode)`, { ...base, hubs: [], z })
  for (const z of [1, 1.5, 2, 2.5, 3]) add(`a2 z>=${z} best-passing`, { ...base, hubs: [], z, mode: 'best' })
  for (const R of [3, 5, 8, 12]) add(`a4 mutual rank<=${R} (today mode)`, { ...base, hubs: [], rankR: R })
  for (const R of [3, 5, 8, 12]) add(`a4 mutual rank<=${R} best-passing`, { ...base, hubs: [], rankR: R, mode: 'best' })
  for (const n of [1, 2, 3]) add(`b rest after ${n} refusal(s), for good`, { ...base, rest: { n, days: null } })
  for (const n of [1, 2]) add(`b rest after ${n} refusal(s), 30 days`, { ...base, rest: { n, days: 30 } })
  for (const n of [2, 3]) add(`d cap ${n} proposals per 14 days`, { ...base, cap: { n, days: 14 } })
  for (const [name, rule] of rows) console.log(line(name, proposals(D, rule)))
  return rows
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const from = arg('--from')
  const D = from ? JSON.parse(fs.readFileSync(from, 'utf8')) : await fetchData()
  if (arg('--save')) fs.writeFileSync(arg('--save'), JSON.stringify(D))
  if (!args.includes('--no-replay')) replay(D)
}
export { proposals, line, replay }
