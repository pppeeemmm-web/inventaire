// `node --test lib/ideas/glimpse.test.mjs` (Node 24 strips the types of the .ts it imports) — an idea's glimpse (Kaizen #68).
import test from 'node:test'
import assert from 'node:assert/strict'
import { IDEA_GLIMPSE_MAX, cleanExcerpt, ideaGlimpse, isProvenanceLine } from './glimpse.ts'

// The real strings of Kaizen #76 (live data 2026-12-01).
const CLAUDE_DOC =
  'Copy of Pem\'s Claude Doc, imported 2026-11-28 for future reference (Pem: « add a note in the journal plus a link to that doc (import it somewhere) »). Living version: https://claude.ai/artifact/0e8d1bac-39c1-470c-99c6-74865f478cb4 — the doc may move on; this copy is its state on 2026-11-28.'
const RAPPEL = 'Venue d\'un rappel du 2026-08-09 (rappels → Idées, 2026-11-18)'
const KAIZEN = 'Venue de Kaizen Création #15 — Terena Gill, 2026-07-11'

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

test('a provenance line is not what the idea is about (Kaizen #76)', () => {
  assert.equal(isProvenanceLine(CLAUDE_DOC), true)
  assert.equal(isProvenanceLine(RAPPEL), true)
  assert.equal(isProvenanceLine(KAIZEN), true)
  assert.equal(isProvenanceLine('Living version: https://claude.ai/artifact/0e8d1bac-39c1-470c-99c6-74865f478cb4'), true)
  assert.equal(isProvenanceLine('https://example.test/a/very/long/path/to/something'), true)
  assert.equal(isProvenanceLine('Oil steals chroma twice: its refractive index makes pigments transparent'), false)
  assert.equal(isProvenanceLine(''), false)
})

test('a real note that cites a link is never hidden', () => {
  const cites = 'Voir https://x.test/a pour la lumière rasante chez Soutine et son oblique'
  assert.equal(isProvenanceLine(cites), false)
  assert.equal(ideaGlimpse(null, cites), cites)
  // Mostly a link, but a sentence of its own around it.
  const sentence = 'La source complète est ici : https://example.test/a/very/long/path/to/something/else/entirely/again'
  assert.equal(isProvenanceLine(sentence), false)
})

test('the glimpse skips provenance and takes the next real line, from description then notes', () => {
  assert.equal(ideaGlimpse('', RAPPEL), null)
  assert.equal(ideaGlimpse(null, KAIZEN), null)
  assert.equal(ideaGlimpse(null, CLAUDE_DOC), null)
  assert.equal(ideaGlimpse('', `${RAPPEL}\nBlocs de paysage, pierres posées`), 'Blocs de paysage, pierres posées')
  assert.equal(ideaGlimpse(`${CLAUDE_DOC}\n\nPeindre la réfraction`, 'notes'), 'Peindre la réfraction')
  // The description wins when it has a real line; the origin line in the notes never shows.
  assert.equal(ideaGlimpse('\n\nFR Cultural Icons\n\n#2074', KAIZEN), 'FR Cultural Icons')
  // Description only provenance, notes real.
  assert.equal(ideaGlimpse(RAPPEL, 'Réfraction dans l’huile'), 'Réfraction dans l’huile')
})

test('cleanExcerpt drops provenance and keeps real text', () => {
  assert.equal(cleanExcerpt(CLAUDE_DOC), '')
  assert.equal(cleanExcerpt(null), '')
  assert.equal(cleanExcerpt('Oil darkens as light is trapped.\nSecond line.'), 'Oil darkens as light is trapped. Second line.')
  assert.equal(cleanExcerpt(`${KAIZEN}\nUn vrai résumé`), 'Un vrai résumé')
})

test('a Markdown link-only line is provenance too, judged on the raw line', () => {
  const md = 'Living version: [https://claude.ai/artifact/0e8d1bac-39c1-470c-99c6-74865f478cb4](https://claude.ai/artifact/0e8d1bac-39c1-470c-99c6-74865f478cb4)'
  assert.equal(ideaGlimpse(null, md), null)
  assert.equal(ideaGlimpse(md, 'Réfraction'), 'Réfraction')
  // A Markdown link inside a real sentence stays.
  assert.equal(ideaGlimpse('Lire [le lexique de Strong](https://x.test/lexique) avant de peindre', null), 'Lire le lexique de Strong avant de peindre')
})

test('cleanExcerpt keeps a real sentence that contains a URL, and judges a flattened one-line excerpt whole', () => {
  const real = 'Oil darkens because light paths lengthen; see https://example.test/oil-darkening for the optics behind it.'
  assert.equal(cleanExcerpt(real), real)
  // The filing script flattens an excerpt to ONE line: an import note on it is dropped whole.
  assert.equal(cleanExcerpt(CLAUDE_DOC), '')
})
