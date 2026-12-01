// `node --test scripts/ai-bench/score.test.mjs` — how `npm run ai:score` groups live ai_job rows (invented rows).
import test from 'node:test'
import assert from 'node:assert/strict'
import { render, tally } from './score.mjs'

test('rows are grouped per kind, model and month; decisions and failures counted apart', () => {
  const rows = [
    { kind: 'card', model: 'gemma3:4b', status: 'done', decision: 'accepted', created_at: '2026-11-20T10:00:00Z' },
    { kind: 'card', model: 'gemma3:4b', status: 'done', decision: 'rejected', created_at: '2026-11-21T10:00:00Z' },
    { kind: 'card', model: 'gemma3:4b', status: 'done', decision: null, created_at: '2026-12-01T10:00:00Z' },
    { kind: 'card', model: 'gemma3:4b', status: 'failed', decision: null, created_at: '2026-12-02T10:00:00Z' },
    { kind: 'cover', model: null, status: 'waiting', decision: null, created_at: '2026-12-02T10:00:00Z' },
  ]
  const g = tally(rows)
  assert.equal(g.length, 3)
  const nov = g.find((x) => x.kind === 'card' && x.month === '2026-11')
  assert.deepEqual([nov.jobs, nov.accepted, nov.refused, nov.undecided, nov.failed], [2, 1, 1, 0, 0])
  const dec = g.find((x) => x.kind === 'card' && x.month === '2026-12')
  assert.deepEqual([dec.jobs, dec.accepted, dec.refused, dec.undecided, dec.failed], [2, 0, 0, 1, 1])
  assert.equal(g.find((x) => x.kind === 'cover').model, '—') // a job with no model named
  assert.match(render(g), /gemma3:4b\s+2026-11\s+2\s+1\s+1\s+0\s+0/)
  assert.equal(render([]), 'No ai_job rows for this selection.')
})
