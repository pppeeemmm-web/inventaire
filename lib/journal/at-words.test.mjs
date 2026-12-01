// `node --test lib/journal/at-words.test.mjs` — the left-over `@words` asked about at save (Kaizen #92 b).
import test from 'node:test'
import assert from 'node:assert/strict'
import { leftoverAtWords, lookupWord } from './at-words.ts'

test('a typed @word not picked is left over; a picked person or a lookup is not', () => {
  assert.deepEqual(leftoverAtWords('vu au @Prado hier', []), ['Prado'])
  assert.deepEqual(leftoverAtWords('vu au @Prado, hier', []), ['Prado'])
  assert.deepEqual(leftoverAtWords('@TRAQUANDI Gérard et lui', [{ kind: 'contact', id: 21, label: 'TRAQUANDI Gérard' }]), [])
  assert.deepEqual(leftoverAtWords('chez @Thyssen', [{ kind: 'name', id: 'Thyssen', label: 'Thyssen' }]), [])
  assert.deepEqual(leftoverAtWords('@Prado et @prado', []), ['Prado'])
})

test('not an @word: an e-mail address, a lone @, a one-letter word', () => {
  assert.deepEqual(leftoverAtWords('écrire à pem@example.test', []), [])
  assert.deepEqual(leftoverAtWords('@ et @a', []), [])
})

test('a pick covers its own word only', () => {
  assert.deepEqual(leftoverAtWords('@TRAQUANDI Gérard et @Zarpa', [{ kind: 'contact', id: 21, label: 'TRAQUANDI Gérard' }]), ['Zarpa'])
  assert.equal(lookupWord('Thyssen»'), 'Thyssen')
})
