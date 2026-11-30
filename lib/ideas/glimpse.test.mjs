// `node --test lib/ideas/glimpse.test.mjs` (Node 24 strips the types of the .ts it imports) — an idea's glimpse (Kaizen #68).
import test from 'node:test'
import assert from 'node:assert/strict'
import { IDEA_GLIMPSE_MAX, ideaGlimpse } from './glimpse.ts'

test('the description first line, as plain text', () => {
  assert.equal(ideaGlimpse('## Le **testament** grec\nsecond line', 'notes'), 'Le testament grec')
  assert.equal(ideaGlimpse('> Une [citation](https://x.test) de `Strong`', null), 'Une citation de Strong')
  assert.equal(ideaGlimpse('\n\n---\n- Pierres et lumière', null), 'Pierres et lumière')
})

test('the notes when the description says nothing; null when neither does', () => {
  assert.equal(ideaGlimpse('   \n', 'Réfraction dans l’huile'), 'Réfraction dans l’huile')
  assert.equal(ideaGlimpse(null, '|---|---|\n| Pierre | lumière |'), '| Pierre | lumière |') // the rule line is skipped
  assert.equal(ideaGlimpse(null, null), null)
  assert.equal(ideaGlimpse('', '  '), null)
})

test('a long line is cut at a word, within the limit', () => {
  const long = 'Peindre la lumière qui traverse la couche d’huile et s’absorbe en profondeur, '.repeat(4)
  const g = ideaGlimpse(long, null)
  assert.ok(g.length <= IDEA_GLIMPSE_MAX, `${g.length}`)
  assert.ok(g.endsWith('…'))
  assert.ok(!/\s…$/.test(g))
  assert.ok(long.startsWith(g.slice(0, -1)))
})
