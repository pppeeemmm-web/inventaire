/**
 * AI score — `npm run ai:score` (read only). From the live `ai_job` table: per job kind, per model, per month, how many
 * proposals Pem accepted, refused, or left undecided, and how many jobs failed — the live counterpart of `npm run ai:bench`.
 * Reads with the scripts' own admin client (`supabaseAdmin`, .env.local on the studio PC), selects ONLY `kind`, `status`,
 * `decision`, `created_at` and the model's NAME (`result->>model`): no payload, no result text, nothing is printed but counts.
 *
 * « Corrected » (accepted but changed afterwards) is not in `ai_job`: `decision` holds accepted / rejected only, and a cover
 * reading is never decided at all (the book form fills its empty fields; Enregistrer saves them). So the page says
 * « undecided » where nothing was recorded, and never guesses a correction.
 *
 *   npm run ai:score                       every kind, every month
 *   npm run ai:score -- --kinds cover,scan   some kinds
 *   npm run ai:score -- --since 2026-11    from that month on
 */
import { pathToFileURL } from 'node:url'
import { supabaseAdmin } from '../embed-worker/supabase-admin.mjs'

function arg(name) {
  const i = process.argv.indexOf(name)
  return i > -1 ? process.argv[i + 1] : undefined
}
const kinds = arg('--kinds')?.split(',').map((s) => s.trim()).filter(Boolean) ?? null
const since = arg('--since') ?? null

/** Rows → { kind, model, month } groups of counts. Pure (score.test.mjs). */
export function tally(rows) {
  const groups = new Map()
  for (const r of rows) {
    const month = String(r.created_at ?? '').slice(0, 7) || '?'
    const model = r.model || '—'
    const key = `${r.kind}\u0000${model}\u0000${month}`
    if (!groups.has(key)) groups.set(key, { kind: r.kind, model, month, jobs: 0, failed: 0, accepted: 0, refused: 0, undecided: 0, waiting: 0 })
    const g = groups.get(key)
    g.jobs++
    if (r.status === 'failed') g.failed++
    else if (r.status === 'done') {
      if (r.decision === 'accepted') g.accepted++
      else if (r.decision === 'rejected') g.refused++
      else g.undecided++
    } else g.waiting++
  }
  return [...groups.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.model.localeCompare(b.model) || a.month.localeCompare(b.month))
}

export function render(groups) {
  if (!groups.length) return 'No ai_job rows for this selection.'
  const head = ['kind', 'model', 'month', 'jobs', 'accepted', 'refused', 'undecided', 'failed']
  const rows = groups.map((g) => [g.kind, g.model, g.month, g.jobs, g.accepted, g.refused, g.undecided, g.failed].map(String))
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)))
  const line = (r) => r.map((c, i) => (i < 3 ? c.padEnd(w[i]) : c.padStart(w[i]))).join('  ')
  return [line(head), line(w.map((n) => '-'.repeat(n))), ...rows.map(line)].join('\n')
}

async function main() {
  const sb = supabaseAdmin()
  const rows = []
  for (let from = 0; ; from += 1000) {
    let q = sb
      .from('ai_job')
      .select('kind, status, decision, created_at, model:result->>model')
      .order('id', { ascending: true })
      .range(from, from + 999)
    if (kinds) q = q.in('kind', kinds)
    if (since) q = q.gte('created_at', since.length === 7 ? `${since}-01` : since)
    const { data, error } = await q
    if (error) throw new Error(`ai_job read failed: ${error.message}`)
    rows.push(...(data ?? []))
    if ((data?.length ?? 0) < 1000) break
  }
  console.log(`AI score — live ai_job, ${rows.length} job(s) — counts only, ${new Date().toISOString().slice(0, 10)}`)
  console.log(render(tally(rows)))
  console.log('\naccepted / refused = Pem\'s decision in Bureau IA or the Journal; undecided = done, no decision recorded (a cover reading is never decided); a correction made after accepting is not recorded.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
