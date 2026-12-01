// `node --test scripts/ai-bench/compare.test.mjs` — how the AI bench marks a model's answer (invented samples only).
import test from 'node:test'
import assert from 'node:assert/strict'
import { markCard, markCover, norm, totalOf, wordErrorRate } from './compare.mjs'

test('norm ignores case, accents and punctuation', () => {
  assert.equal(norm('  Le Grand Livre des Pierres — Ouest‑France '), 'le grand livre des pierres ouest france')
  assert.equal(norm('Cézanne'), 'cezanne')
  assert.equal(norm(null), '')
})

test('word error rate: substitutions, deletions, insertions over the words expected', () => {
  assert.deepEqual(wordErrorRate('a b c d', 'a b c d'), { wer: 0, errors: 0, words: 4 })
  assert.equal(wordErrorRate('a b c d', 'a x c d').wer, 0.25) // one substitution
  assert.equal(wordErrorRate('a b c d', 'a b d').wer, 0.25) // one deletion
  assert.equal(wordErrorRate('a b', 'a b c d').wer, 1) // two insertions over two words
  assert.equal(wordErrorRate('', '').wer, 0)
  assert.equal(wordErrorRate('Été, ÉTÉ.', 'ete ete').wer, 0) // case, accents, punctuation do not count
})

test('a cover is marked field by field; only listed fields count; ∅ means nothing printed', () => {
  const sample = { expected: { title: 'Atlas des nuages', authors: ['Jeanne Roux', 'Paul Martin'], publisher: null, year: '1999' } }
  const right = { title: 'ATLAS DES NUAGES', authors: ['Paul Martin', 'Jeanne Roux'], publisher: null, year: '1999', isbn: '9780000000002' }
  assert.deepEqual(totalOf(markCover(sample, right)), { right: 4, total: 4, unsure: 0 }) // isbn not listed → not marked
  const wrong = { title: 'Atlas des nuages', authors: ['Jeanne Roux'], publisher: 'Éditions Inventées', year: null }
  const marks = markCover(sample, wrong)
  assert.deepEqual(marks.filter((m) => !m.ok).map((m) => m.field), ['authors', 'publisher', 'year'])
  assert.equal(marks.find((m) => m.field === 'publisher').expected, '∅')
})

test('an unsure field is shown but left out of the totals', () => {
  const sample = { expected: { title: 'Un titre', year: '2001' }, unsure_fields: ['year'] }
  const marks = markCover(sample, { title: 'Un titre', year: '1999' })
  assert.equal(marks.length, 2)
  assert.deepEqual(totalOf(marks), { right: 1, total: 1, unsure: 1 })
  assert.deepEqual(totalOf(markCover({ ...sample, unsure: true, unsure_fields: undefined }, { title: 'x' })), { right: 0, total: 0, unsure: 2 })
})

test('a card: emails, phones and sites compare as sets, written however the model wrote them', () => {
  const sample = {
    expected: {
      prenom: 'Ada',
      nom: 'Exemple',
      emails: ['ada@exemple.test'],
      phones: ['+33 1 00 00 00 00'],
      websites: ['https://www.exemple.test/'],
      ville: 'Paris',
      code_postal: '75000',
    },
  }
  const contact = {
    prenom: 'ada',
    nom: 'Exemple',
    emails: [{ email: 'Ada@Exemple.test' }],
    phones: [{ phone: '0033100000000' }],
    websites: [{ url: 'exemple.test' }],
    addresses: [{ ville: 'Lyon', code_postal: '75000' }, { ville: 'Paris', code_postal: null }],
  }
  assert.deepEqual(totalOf(markCard(sample, contact)), { right: 7, total: 7, unsure: 0 })
  const bad = markCard(sample, { ...contact, addresses: [{ ville: 'Lyon', code_postal: '69000' }] })
  assert.deepEqual(bad.filter((m) => !m.ok).map((m) => m.field).sort(), ['code_postal', 'ville'])
})

test('manifest.example.json is valid JSON (it is copied as the real manifest)', async () => {
  const { readFileSync } = await import('node:fs')
  const m = JSON.parse(readFileSync(new URL('./manifest.example.json', import.meta.url), 'utf8'))
  for (const kind of ['cover', 'card', 'scan', 'voice', 'embed']) assert.ok(Array.isArray(m[kind]) && m[kind].length, kind)
})
