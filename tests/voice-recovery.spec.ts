import { test, expect } from '@playwright/test'
import { assembleChunks, chunkKey, pickRecoverable, type RecoveryMeta } from '../lib/voice/recovery-store'

/**
 * T-181 — the pure parts of the voice recovery store (the rows glued in order; which unfinished recording is offered).
 * The IndexedDB reads / writes and the sheet need a browser on the phone: see the hand-over note (not covered here).
 */
const meta = (id: string, startedAt: number): RecoveryMeta => ({ id, mime: 'audio/mp4', startedAt, durationMs: 1000, transcript: '', oeuvreId: '', conceptId: null, test: false, seq: 1 })

test('chunk rows keep their order past 9 and 10 (key padded)', async () => {
  expect(chunkKey('a', 2) < chunkKey('a', 10)).toBe(true)
  const rows = [10, 2, 1].map((n) => ({ key: chunkKey('a', n), blob: new Blob([String(n)]) }))
  const blob = assembleChunks(rows, 'audio/mp4')
  expect(await blob.text()).toBe('1210')
  expect(blob.type).toBe('audio/mp4')
})

test('the newest recording with sound and not too old is offered; the one in progress is skipped', () => {
  const now = 1_000_000_000_000
  const items = [
    { meta: meta('old', now - 8 * 24 * 3600 * 1000), size: 5000 },
    { meta: meta('empty', now - 1000), size: 10 },
    { meta: meta('mine', now - 500), size: 5000 },
    { meta: meta('good1', now - 60_000), size: 5000 },
    { meta: meta('good2', now - 120_000), size: 5000 },
  ]
  expect(pickRecoverable(items, { now, skipId: 'mine', minBytes: 1024 })?.meta.id).toBe('good1')
  expect(pickRecoverable(items.slice(0, 2), { now, minBytes: 1024 })).toBeNull()
})
