// `node --test scripts/ai-agent/card-proposals.test.mjs` — what the PC proposes on a person card (T-175): the glued-name
// split and the proposal builder. Pure: nothing is fetched, nothing is read from the database.
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildProposals, refusalKey, refusedFrom, splitGlued } from './card-proposals.mjs'

const card = (o = {}) => ({ prenom: null, nom: null, institution: null, born_on: null, died_on: null, notes: null, other_names: [], websites: [], emails: [], phones: [], ...o })
const WD = 'https://www.wikidata.org/wiki/Q1'
const turrell = (o = {}) => ({
  verdict: 'contact',
  summary: null,
  contact: null,
  sources: [{ url: WD, title: 'Wikidata' }],
  facts: { wikidata: WD, label: 'James Turrell', description: 'artiste américain', human: true, given: 'James', family: 'Turrell', bornAt: { date: '1943-05-06', precision: 'day' }, diedAt: null, aliases: [], ...o },
})

test('a glued name is split before each capital', () => {
  assert.equal(splitGlued('JamesTurrell'), 'James Turrell')
  assert.equal(splitGlued('HenriWard'), 'Henri Ward')
  assert.equal(splitGlued('JaumedePiensa'), 'Jaumede Piensa')
  assert.equal(splitGlued('  James Turrell '), 'James Turrell')
  assert.equal(splitGlued('Rothko'), 'Rothko')
  assert.equal(splitGlued(''), '')
})

test('the glued card name gets a name proposal, dates and source', () => {
  const p = buildProposals(card({ nom: 'JamesTurrell' }), turrell())
  assert.deepEqual(p.map((x) => x.key), ['name', 'born'])
  assert.deepEqual(p[0].value, { prenom: 'James', nom: 'Turrell' })
  assert.equal(p[0].was, 'JamesTurrell')
  assert.equal(p[0].source, WD)
  assert.deepEqual(p[1].value, { date: '1943-05-06', precision: 'day', circa: false })
})

test('the name is split at the last space when Wikidata gives no given / family name', () => {
  const p = buildProposals(card({ nom: 'x' }), turrell({ given: null, family: null, label: 'Jean Michel Basquiat', bornAt: null }))
  assert.deepEqual(p[0].value, { prenom: 'Jean Michel', nom: 'Basquiat' })
})

test('same name (case, space, accent) or an institution card: no name proposal; dates kept when set', () => {
  assert.equal(buildProposals(card({ prenom: 'james', nom: 'TURRELL', born_on: '1943-01-01' }), turrell()).length, 0)
  assert.equal(buildProposals(card({ nom: 'JamesTurrell', institution: 'Atelier' }), turrell({ bornAt: null })).length, 0)
})

test('a misspelt name carries spelled: true and the Wikipedia address', () => {
  const found = { ...turrell({ bornAt: null }), spelled: { name: 'James Turrell', url: 'https://fr.wikipedia.org/w/index.php?search=Jmes' } }
  const p = buildProposals(card({ nom: 'Jmes Turrell' }), found)
  assert.equal(p[0].spelled, true)
  assert.equal(p[0].source, 'https://fr.wikipedia.org/w/index.php?search=Jmes')
})

test('a historical person: description as summary, dates, aliases', () => {
  const found = turrell({ label: 'Mark Rothko', given: 'Mark', family: 'Rothko', description: 'peintre américain', bornAt: { date: '1903-01-01', precision: 'year' }, diedAt: { date: '1970-02-25', precision: 'day' }, aliases: ['Marcus Rothkowitz', 'Mark Rothko', 'Rothko'] })
  const p = buildProposals(card({ prenom: 'Mark', nom: 'Rothko', other_names: ['Rothko'] }), { ...found, verdict: 'historical', summary: 'Mark Rothko — peintre américain' })
  assert.deepEqual(p.map((x) => x.key), ['born', 'died', 'summary', 'other_name:1'])
  assert.equal(p[2].value, 'peintre américain')
  assert.equal(p[3].value, 'Marcus Rothkowitz')
})

test('summary is not proposed when the notes already hold it', () => {
  const found = { ...turrell({ bornAt: null }), summary: 'Artiste américain.' }
  assert.equal(buildProposals(card({ prenom: 'James', nom: 'Turrell', notes: 'Note. artiste américain.' }), found).length, 0)
  assert.equal(buildProposals(card({ prenom: 'James', nom: 'Turrell' }), found)[0].key, 'summary')
})

test('contact values already on the card are left out, at most 3 each', () => {
  const found = {
    ...turrell({ bornAt: null }),
    contact: {
      websites: [{ url: 'https://www.a.com/', source: 'https://a.com/' }, { url: 'https://b.com', source: null }, { url: 'https://c.com' }, { url: 'https://d.com' }, { url: 'https://e.com' }],
      emails: [{ email: 'Hi@a.com', source: 'https://a.com/' }, { email: 'new@a.com', source: 'https://a.com/' }],
      phones: [{ phone: '+34 917 911 370', source: 'https://a.com/' }, { phone: '+33 1 23 45 67 89', source: 'https://a.com/' }],
    },
  }
  const p = buildProposals(card({ prenom: 'James', nom: 'Turrell', websites: ['a.com'], emails: ['hi@a.com'], phones: ['917911370'] }), found)
  assert.deepEqual(p.map((x) => `${x.key}=${x.value}`), ['website:1=https://b.com', 'website:2=https://c.com', 'website:3=https://d.com', 'email:1=new@a.com', 'phone:1=+33 1 23 45 67 89'])
  // A source that is not an address falls back to Wikidata.
  assert.equal(p[0].source, WD)
})

test('other names: not the card name, not already listed, max 4', () => {
  const p = buildProposals(card({ prenom: 'James', nom: 'Turrell', other_names: ['J. Turrell'], born_on: 'x' }), turrell({ bornAt: null, aliases: ['James Turrell', 'J. Turrell', 'A', 'B', 'C', 'D', 'E'] }))
  assert.deepEqual(p.map((x) => x.value), ['A', 'B', 'C', 'D'])
})

test('a refused key|value is never proposed again, whatever its place in the list', () => {
  const refused = refusedFrom([{ 'other_name:2': { taken: false, value: 'B' }, name: { taken: true, value: { prenom: 'x', nom: 'y' } }, born: { taken: false, value: { date: '1943-05-06', precision: 'day', circa: false } } }])
  assert.ok(refused.has('other_name|B'))
  assert.equal(refused.size, 2)
  const p = buildProposals(card({ prenom: 'James', nom: 'Turrell' }), turrell({ aliases: ['A', 'B'] }), refused)
  // born is refused, B is refused: only A stays.
  assert.deepEqual(p.map((x) => `${x.key}=${x.value}`), ['other_name:1=A'])
  assert.equal(refusalKey('website:3', 'https://b.com'), 'website|https://b.com')
  assert.deepEqual(refusedFrom(null), new Set())
})
