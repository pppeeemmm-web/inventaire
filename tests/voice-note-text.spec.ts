import { test, expect } from '@playwright/test'
import { bestVoiceText, voiceSearchText, type VoiceLineRow } from '../lib/voice-note-text'
import { NOTHING_HEARD, WAITING_TRANSCRIPT } from '../lib/journal/nothing-heard'

// Kaizen #98: which text of a voice note is shown first, and what a search matches.
// Pure check of the shared readers (no browser, no database).

const row = (o: Partial<VoiceLineRow> & Pick<VoiceLineRow, 'id' | 'body' | 'created_at'>): VoiceLineRow => ({ corrects_id: null, ...o })
const ROOT = row({ id: 1, body: 'la ligne', created_at: '2026-12-01T10:00:00Z' })

test('no rows: the phone words when usable, null for a placeholder or nothing', () => {
  expect(bestVoiceText('mes mots', [])).toEqual({ text: 'mes mots', original: null, machine: false, engine: null })
  expect(bestVoiceText(NOTHING_HEARD, [])).toBeNull()
  expect(bestVoiceText(WAITING_TRANSCRIPT, [])).toBeNull()
  expect(bestVoiceText('   ', [])).toBeNull()
  expect(bestVoiceText(null, [])).toBeNull()
  expect(bestVoiceText(undefined, [])).toBeNull()
})

test('root line only: its body; the phone words become the original when they differ', () => {
  expect(bestVoiceText('mes mots', [ROOT])).toMatchObject({ text: 'la ligne', original: 'mes mots' })
  expect(bestVoiceText('la ligne', [ROOT])).toMatchObject({ text: 'la ligne', original: null })
  expect(bestVoiceText(null, [ROOT])).toMatchObject({ text: 'la ligne', original: null })
})

test('a visible correction newer than the root wins; the root body is the original', () => {
  const fix = row({ id: 2, corrects_id: 1, body: 'le texte corrigé', created_at: '2026-12-02T10:00:00Z' })
  expect(bestVoiceText('mes mots', [ROOT, fix])).toMatchObject({ text: 'le texte corrigé', original: 'la ligne' })
})

test('a hidden correction is ignored', () => {
  const hidden = row({ id: 2, corrects_id: 1, body: 'proposition cachée', created_at: '2026-12-02T10:00:00Z', hidden_at: '2026-12-02T11:00:00Z' })
  expect(bestVoiceText(null, [ROOT, hidden])).toMatchObject({ text: 'la ligne' })
  expect(bestVoiceText('mes mots', [hidden])).toMatchObject({ text: 'mes mots' })
})

test('a placeholder row is not usable text', () => {
  const waiting = row({ id: 2, corrects_id: 1, body: WAITING_TRANSCRIPT, created_at: '2026-12-02T10:00:00Z' })
  expect(bestVoiceText(null, [ROOT, waiting])).toMatchObject({ text: 'la ligne' })
})

test('newest by created_at, then by id', () => {
  const a = row({ id: 2, corrects_id: 1, body: 'A', created_at: '2026-12-02T10:00:00Z' })
  const b = row({ id: 3, corrects_id: 1, body: 'B', created_at: '2026-12-03T10:00:00Z' })
  expect(bestVoiceText(null, [ROOT, b, a])?.text).toBe('B')
  expect(bestVoiceText(null, [ROOT, a, b])?.text).toBe('B')
  const c = row({ id: 5, corrects_id: 1, body: 'C', created_at: '2026-12-03T10:00:00Z' })
  expect(bestVoiceText(null, [ROOT, c, b])?.text).toBe('C')
  expect(bestVoiceText(null, [ROOT, b, c])?.text).toBe('C')
})

test("verification 'unverified' → machine, engine carried; anything else is not machine", () => {
  const pc = row({ id: 2, corrects_id: 1, body: 'texte du PC', created_at: '2026-12-02T10:00:00Z', engine: 'whisper', verification: 'unverified' })
  expect(bestVoiceText(null, [ROOT, pc])).toMatchObject({ text: 'texte du PC', machine: true, engine: 'whisper' })
  const checked = { ...pc, verification: 'verified' }
  expect(bestVoiceText(null, [ROOT, checked])).toMatchObject({ machine: false, engine: 'whisper' })
  const typed = { ...pc, engine: null, verification: null }
  expect(bestVoiceText(null, [ROOT, typed])).toMatchObject({ machine: false, engine: null })
})

test('same text in root and correction (spaces aside) → no original', () => {
  const same = row({ id: 2, corrects_id: 1, body: ' la ligne ', created_at: '2026-12-02T10:00:00Z' })
  expect(bestVoiceText('la ligne', [ROOT, same])).toMatchObject({ original: null })
})

test('voiceSearchText: every text once, in order, placeholders left out', () => {
  const fix = row({ id: 2, corrects_id: 1, body: 'corrigé', created_at: '2026-12-02T10:00:00Z' })
  const best = bestVoiceText('mes mots', [ROOT, fix])
  expect(voiceSearchText('mes mots', best)).toBe('corrigé\nla ligne\nmes mots')
  expect(voiceSearchText('corrigé', best)).toBe('corrigé\nla ligne')
  expect(voiceSearchText('mes mots', null)).toBe('mes mots')
  expect(voiceSearchText(NOTHING_HEARD, null)).toBe('')
})
