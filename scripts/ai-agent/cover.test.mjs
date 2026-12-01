// `node --test scripts/ai-agent/cover.test.mjs` — which keys a cover job may name, how a model answer is shaped, and that the
// copies of the cover-key pattern agree: lib/library/cover-reading.ts (the app), cover.mjs (this PC agent), the two SQL files.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { COVER_KEY_RE, checkCoverKey, shapeReading } from './cover.mjs'

const root = new URL('../../', import.meta.url)
const source = (rel) => readFileSync(new URL(rel, root), 'utf8')
const UUID = '0b7f6c1e-5d1c-4a39-9a3e-3f1d2c4b5a69'

test('a cover job may name covers/<its own uuid>.avif, nothing else', () => {
  assert.equal(checkCoverKey(`covers/${UUID}.avif`, UUID), null)
  assert.equal(checkCoverKey(`covers/${UUID}.avif`, null), null)
  for (const no of [
    'cards/K_12_abcdef12.avif', // a business card
    'scans/2026-11-30_Lettre_866b5ee1/p01.avif', // a scan
    `covers/${UUID}.png`,
    `covers/${UUID}.avif/../../x`,
    `covers/../${UUID}.avif`,
    `covers/${UUID.slice(0, 20)}.avif`,
    `recycle/2026-12-01/covers/${UUID}.avif`,
    '',
    null,
    undefined,
    { key: 1 },
  ]) assert.notEqual(checkCoverKey(no, null), null, String(no))
  // The job's target is the key's own uuid: another job's key is refused.
  assert.notEqual(checkCoverKey(`covers/${UUID}.avif`, '11111111-1111-1111-1111-111111111111'), null)
})

test('the model answer is shaped: known keys only, capped, an ISBN or a year that is not one is dropped', () => {
  const r = shapeReading({
    title: '  Le Grand Livre   des Pierres ', subtitle: null, authors: ['Walter Schumann', '', 'B', 'C', 'D', 'E'], publisher: 'Delachaux',
    year: 'printed 1988', isbn: '978-2-603-01234-5', text: 'x'.repeat(5000), junk: 'ignored',
  })
  assert.equal(r.title, 'Le Grand Livre des Pierres')
  assert.equal(r.subtitle, null)
  assert.deepEqual(r.authors, ['Walter Schumann', 'B', 'C', 'D'])
  assert.equal(r.year, '1988')
  assert.equal(r.isbn, '9782603012345')
  assert.equal(r.text.length, 4000)
  assert.equal('junk' in r, false)
  const bad = shapeReading({ title: 7, authors: 'A et B', isbn: '123', year: '12' })
  assert.equal(bad.title, null)
  assert.deepEqual(bad.authors, ['A', 'B'])
  assert.equal(bad.isbn, null)
  assert.equal(bad.year, null)
  assert.equal(shapeReading('nonsense').title, null)
  assert.equal(shapeReading({ isbn: '0-306-40615-X' }).isbn, '030640615X')
})

test('the cover-key pattern is the same in the app, the robot and both SQL files', () => {
  const bs = String.fromCharCode(92)
  const tsPattern = `/^covers${bs}/[0-9a-f-]{36}${bs}.avif$/`
  const sqlPattern = `^covers/[0-9a-f-]{36}${bs}.avif$`
  assert.ok(source('lib/library/cover-reading.ts').includes(tsPattern), 'lib/library/cover-reading.ts')
  assert.ok(source('scripts/ai-agent/cover.mjs').includes(tsPattern), 'cover.mjs')
  assert.ok(source('supabase/sql/ai_job_cover.sql').includes(sqlPattern), 'ai_job_cover.sql')
  assert.ok(source('supabase/sql/bibliotheque_cover.sql').includes(sqlPattern), 'bibliotheque_cover.sql')
})

test('the agent knows the cover kind, claims covers first and closes stale ones unread', () => {
  const idx = source('scripts/ai-agent/index.mjs')
  assert.match(idx, /const KINDS = \[[^\]]*'cover'/)
  assert.match(idx, /if \(kind === 'cover'\) return runCoverJob\(job\)/)
  assert.match(idx, /for \(const pass of \['cover', 'other', 'stream'\]\)/)
  assert.match(idx, /async function expireStaleCovers/)
  assert.match(idx, /const MODELS = \[[^\]]*COVER_MODEL/)
})
