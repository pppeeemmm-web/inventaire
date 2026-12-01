// `node --test lib/ideas/match.test.mjs` — finding an idea by typing (Kaizen #81).
import test from 'node:test'
import assert from 'node:assert/strict'
import { foldIdeaText, ideaQueryWords, matchIdeaTitle, rankIdeas } from './match.ts'

const SOUTINE = 'Chaïm Soutine et l\'oblique'

test('accents and case do not matter', () => {
  assert.equal(foldIdeaText('Chaïm  SOUTINE’s'), "chaim soutine's")
  assert.equal(matchIdeaTitle(SOUTINE, 'soutine'), true)
  assert.equal(matchIdeaTitle(SOUTINE, 'CHAIM'), true)
  assert.equal(matchIdeaTitle(SOUTINE, 'chaïm'), true)
  assert.equal(matchIdeaTitle('Réfraction dans l’huile', 'refraction'), true)
  assert.equal(matchIdeaTitle('Cœur de bois', 'coeur'), true)
})

test('every typed word is found anywhere in the title, in any order', () => {
  assert.equal(matchIdeaTitle(SOUTINE, 'oblique soutine'), true)
  assert.equal(matchIdeaTitle(SOUTINE, 'l oblique'), true)
  assert.equal(matchIdeaTitle(SOUTINE, "l'oblique"), true)
  assert.equal(matchIdeaTitle(SOUTINE, 'soutine rothko'), false)
  assert.equal(matchIdeaTitle(SOUTINE, 'zzz'), false)
})

test('an empty query matches everything; the query is capped', () => {
  assert.equal(matchIdeaTitle(SOUTINE, ''), true)
  assert.equal(matchIdeaTitle(SOUTINE, '   '), true)
  assert.equal(matchIdeaTitle(null, null), true)
  assert.equal(matchIdeaTitle(null, 'x'), false)
  assert.deepEqual(ideaQueryWords(`${'a'.repeat(100)}`), ['a'.repeat(60)])
})

test('title-start first, then A → Z', () => {
  const items = [{ titre: 'Le soutine rouge' }, { titre: 'Soutine et la chair' }, { titre: 'Chaïm Soutine et l\'oblique' }, { titre: 'Autre' }]
  assert.deepEqual(rankIdeas(items, 'soutine').map((x) => x.titre), ['Soutine et la chair', 'Chaïm Soutine et l\'oblique', 'Le soutine rouge'])
  assert.deepEqual(rankIdeas(items, '').map((x) => x.titre), ['Autre', 'Chaïm Soutine et l\'oblique', 'Le soutine rouge', 'Soutine et la chair'])
  assert.deepEqual(rankIdeas([{ titre: '#2313 : Framework' }, { titre: '#2074. x' }], '').map((x) => x.titre), ['#2074. x', '#2313 : Framework'])
})
