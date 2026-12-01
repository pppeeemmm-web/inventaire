// `node --test scripts/ai-agent/stream.test.mjs` — the check of the local model's stream answer (StreamDecide §2) and
// what happens when it is not usable: the packed list the 4B model sometimes gives (live jobs 56, 57, 79, 80, 85, 102,
// 103 on 30/11 failed with « model streams not usable »), one more ask with a JSON schema, then « ? » — never a failed
// job unless Ollama itself fails. The model is never called: fetch is replaced.
import test from 'node:test'
import assert from 'node:assert/strict'
import { AnswerNotUsable, checkAnswer, fromPackedList, loadItem, suggestStreams } from './stream.mjs'

test('the object answer reads as before', () => {
  assert.deepEqual(checkAnswer('{"streams":["creation","business"],"sure":0.8,"why":"a show"}'), { streams: ['creation', 'business'], sure: 0.8, why: 'a show' })
  assert.deepEqual(checkAnswer('{"streams":[],"sure":0.3,"why":"news"}'), { streams: [], sure: 0.3, why: 'news' })
})

test('the packed list the model gave live reads as the object', () => {
  // As « streams » (the live answers), with the field name « sure » inside or not.
  assert.deepEqual(checkAnswer('{"streams": ["creation", "sure", 0.95, "Diderot discusses Chardin\'s struggle and the difficulty of art."]}'), {
    streams: ['creation'], sure: 0.95, why: "Diderot discusses Chardin's struggle and the difficulty of art.",
  })
  assert.deepEqual(checkAnswer('{"streams": ["business", 0.95, "Analyzing market prices and sales data for the artist\'s work."]}'), {
    streams: ['business'], sure: 0.95, why: "Analyzing market prices and sales data for the artist's work.",
  })
  // As the whole answer.
  assert.deepEqual(checkAnswer('["creation", "operations", 0.7, "why", "a chore and a study"]'), { streams: ['creation', 'operations'], sure: 0.7, why: 'a chore and a study' })
  assert.deepEqual(fromPackedList(['creation', 0.9]), { streams: ['creation'], sure: 0.9, why: '' })
  // A stream name in another case is still that stream (never taken as the sentence).
  assert.deepEqual(checkAnswer('{"streams": ["Business", 0.95]}'), { streams: ['business'], sure: 0.95, why: '' })
  assert.deepEqual(fromPackedList([' Creation ', 'Operations', 0.8, 'x']), { streams: ['creation', 'operations'], sure: 0.8, why: 'x' })
})

test('anything else in the list is not usable', () => {
  for (const raw of [
    '{"streams": ["creation", "maybe", 0.9, "two sentences", "second one"]}', // a second sentence
    '{"streams": ["creation", 0.9, 0.8, "x"]}', // two numbers
    '{"streams": ["creation", 1.5, "x"]}', // not 0–1
    '{"streams": ["creation", "creation", 0.9, "x"]}', // a stream twice
    '{"streams": ["creation", "Creation", 0.9, "x"]}', // the same stream twice, in two cases
    '{"streams": ["creation", "business", "operations", 0.9, "x"]}', // three streams
    '{"streams": ["creation", "a sentence"]}', // no number
    '["creation", {"sure": 0.9}]', // an object inside
    '{"streams": ["Creation"], "sure": 0.9, "why": "x"}', // not a stream name, « sure » beside: the plain check
    'not json',
  ]) {
    assert.throws(() => checkAnswer(raw), AnswerNotUsable, raw)
  }
})

/** Replaces fetch with the given model answers (a string = message content, a number = an HTTP error). */
function fakeModel(answers) {
  const asks = []
  const real = globalThis.fetch
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body)
    asks.push(typeof body.format === 'object' ? 'schema' : body.format)
    const a = answers[asks.length - 1]
    if (typeof a === 'number') return new Response('boom', { status: a })
    return new Response(JSON.stringify({ message: { content: a } }), { status: 200 })
  }
  return { asks, restore: () => { globalThis.fetch = real } }
}

// No signal of its own: the model is asked.
const PLAIN = 'Quelque chose à penser demain matin'

test('a packed answer is read on the first ask', async () => {
  const m = fakeModel(['{"streams": ["creation", "sure", 0.95, "a study"]}'])
  try {
    const r = await suggestStreams(PLAIN)
    assert.deepEqual(r.streams, ['creation'])
    assert.equal(r.unusable, undefined)
    assert.deepEqual(m.asks, ['json'])
  } finally { m.restore() }
})

test('an unusable answer is asked once more, with the schema', async () => {
  const m = fakeModel(['{"streams": ["creation", "maybe", "x", "y"]}', '{"streams":["operations"],"sure":0.9,"why":"the app"}'])
  try {
    const r = await suggestStreams(PLAIN)
    assert.deepEqual(r.streams, ['operations'])
    assert.equal(r.why, 'the app')
    assert.deepEqual(m.asks, ['json', 'schema'])
  } finally { m.restore() }
})

test('twice unusable: « ? », done — not a failure; a #work link still gives Création', async () => {
  let m = fakeModel(['nope', '{"streams": ["x"]}'])
  try {
    const r = await suggestStreams(PLAIN)
    assert.deepEqual(r.streams, [])
    assert.equal(r.sure, 0)
    assert.match(r.unusable, /not usable/)
    assert.equal(r.why, 'model answer not usable (asked twice)')
    assert.deepEqual(m.asks, ['json', 'schema'])
  } finally { m.restore() }
  // « prix » (business) beside the work link: not settled by the rules alone, so the model is asked.
  m = fakeModel(['nope', 'nope'])
  try {
    const r = await suggestStreams('Le prix de la toile', { work: true })
    assert.deepEqual(r.streams, ['creation'])
    assert.ok(r.unusable)
  } finally { m.restore() }
})

test('Ollama itself failing still fails the job (asked again on a later pass)', async () => {
  let m = fakeModel([500])
  try {
    await assert.rejects(() => suggestStreams(PLAIN), (e) => !(e instanceof AnswerNotUsable) && /Ollama 500/.test(e.message))
  } finally { m.restore() }
  m = fakeModel(['nope', 503])
  try {
    await assert.rejects(() => suggestStreams(PLAIN), /Ollama 503/)
  } finally { m.restore() }
})

// Kaizen #43 slice 2: a row locked by its author is never read (the fake answers every query with that one row).
function fakeRow(row) {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: row }) }
  return { from: () => q }
}

test('a voice note locked by its author is not read', async () => {
  const sb = fakeRow({ subject: 'x', transcript: 'secret words here', oeuvre_id: null, concept_id: null, private_by: 'u1' })
  assert.equal(await loadItem(sb, { p_entry: null, p_voice: 'a'.repeat(8) + '-' + 'b'.repeat(4) + '-' + 'c'.repeat(4) + '-' + 'd'.repeat(4) + '-' + 'e'.repeat(12), p_document: null }), null)
})

test('a document locked by its author is not read', async () => {
  const sb = fakeRow({ kind: 'recherche', name: 'x', notes: 'secret', folder: null, oeuvre_id: null, concept_id: null, private_by: 'u1' })
  assert.equal(await loadItem(sb, { p_entry: null, p_voice: null, p_document: 'a'.repeat(8) + '-' + 'b'.repeat(4) + '-' + 'c'.repeat(4) + '-' + 'd'.repeat(4) + '-' + 'e'.repeat(12) }), null)
})
