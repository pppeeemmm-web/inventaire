'use client'

/**
 * A voice note being recorded is written to the phone every few seconds (IndexedDB), so a crash, a dead battery or a
 * killed page loses at most the last few seconds (T-181). On the next opening of the voice sheet an unfinished recording
 * is offered back. The entry is removed the moment the note is saved or kept in the capture outbox, or thrown away.
 *
 * Layout: store `meta` (one row per recording, key = the note's one-time id, which is also its `client_id` on save, so a
 * resend after a lost answer never writes a second note) and store `chunks` (key `id|000001`, one row per flush: the
 * blobs the recorder produced since the last flush, in order). MediaRecorder's first chunk holds the file header, so the
 * rows glued in key order are the recording.
 *
 * A row holds the sound as plain bytes (`buf`), not as a Blob: iPhone WebKit has a history of Blobs in IndexedDB that
 * cannot be written (bugs.webkit.org 268037) or cannot be read back after the app restarted (235687). Rows written
 * before 03/12 hold a `blob` and are still read.
 *
 * A recording in progress holds a lock named after its id (Web Locks; the browser frees it when the page dies), so a
 * second tab or the opening check never offers a recording that is still being made.
 */

const DB_NAME = 'pem-voice-recovery-v1'
const META = 'meta'
const CHUNKS = 'chunks'
/** How often the recorder's chunks are written to the phone while recording. */
export const RECOVERY_FLUSH_MS = 5000
/** Below this the recorder caught no sound (20/11: 5 bytes saved as a note). Same floor on the server (createVoiceNote). */
export const MIN_AUDIO_BYTES = 1024
/** Entries older than this are not offered (a stale half-note from weeks ago is dropped). */
const MAX_AGE_MS = 7 * 24 * 3600 * 1000

export type RecoveryMeta = {
  id: string
  mime: string
  /** When the recording started (ms) — the note's date. */
  startedAt: number
  /** Recorded length so far (ms, pauses not counted), as of the last flush. */
  durationMs: number
  /** Words heard live so far. */
  transcript: string
  oeuvreId: string
  conceptId: string | null
  test: boolean
  /** Next chunk row number. */
  seq: number
}

export type Recoverable = { meta: RecoveryMeta; blob: Blob }

/** One flush as stored: `buf` (bytes) today, `blob` on rows written before 03/12. */
export type ChunkRow = { key: string; buf?: ArrayBuffer; blob?: Blob }

const rowPart = (r: ChunkRow): BlobPart | null => r.buf ?? r.blob ?? null
const rowSize = (r: ChunkRow): number => r.buf?.byteLength ?? r.blob?.size ?? 0

export const chunkKey = (id: string, seq: number) => `${id}|${String(seq).padStart(6, '0')}`

/** Rows of one recording glued in key order (pure; tested). */
export function assembleChunks(rows: ChunkRow[], mime: string): Blob {
  const sorted = [...rows].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  return new Blob(sorted.map(rowPart).filter((p): p is BlobPart => p != null), { type: mime })
}

/** The recording to offer: the newest not too old, not the one in progress, with some sound in it (pure; tested). */
export function pickRecoverable<T extends { meta: RecoveryMeta; size: number }>(items: T[], opts: { now: number; skipId?: string | null; minBytes: number }): T | null {
  const ok = items
    .filter((i) => i.meta.id !== opts.skipId && i.size >= opts.minBytes && opts.now - i.meta.startedAt <= MAX_AGE_MS)
    .sort((a, b) => b.meta.startedAt - a.meta.startedAt)
  return ok[0] ?? null
}

const LOCK_PREFIX = 'pem-voice-recording:'

type LocksLike = {
  request: (name: string, cb: () => Promise<void>) => Promise<unknown>
  query: () => Promise<{ held?: Array<{ name?: string }> }>
}
const locksApi = (): LocksLike | null =>
  typeof navigator === 'undefined' ? null : ((navigator as Navigator & { locks?: LocksLike }).locks ?? null)

/** Marks the recording `id` as being made by this page until the returned function is called (or the page dies). */
export function holdRecordingLock(id: string): () => void {
  const locks = locksApi()
  if (!locks) return () => {}
  let release: () => void = () => {}
  const until = new Promise<void>((resolve) => {
    release = resolve
  })
  void locks.request(LOCK_PREFIX + id, () => until).catch(() => {})
  return release
}

/** Ids of the recordings a live page is still making (empty where the browser has no Web Locks). */
async function recordingIdsInProgress(): Promise<Set<string>> {
  const locks = locksApi()
  if (!locks) return new Set()
  try {
    const state = await locks.query()
    return new Set((state.held ?? []).map((l) => l.name ?? '').filter((n) => n.startsWith(LOCK_PREFIX)).map((n) => n.slice(LOCK_PREFIX.length)))
  // eslint-disable-next-line pem-i18n/no-silent-catch -- answered as « none in progress »: the offer is then made as before this check existed
  } catch {
    return new Set()
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(CHUNKS)) db.createObjectStore(CHUNKS, { keyPath: 'key' })
    }
  })
}

function done(t: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve()
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
  })
}

/** Writes the chunks gathered since the last flush and the meta (length, words) in ONE transaction: all or nothing. */
export async function writeRecoveryFlush(meta: RecoveryMeta, blobs: Blob[]): Promise<RecoveryMeta> {
  // Read to bytes BEFORE the transaction opens (a transaction closes itself while anything else is awaited).
  const buf = blobs.length ? await new Blob(blobs).arrayBuffer() : null
  const db = await openDb()
  try {
    const next: RecoveryMeta = { ...meta, seq: meta.seq + (buf ? 1 : 0) }
    const t = db.transaction([META, CHUNKS], 'readwrite')
    if (buf) t.objectStore(CHUNKS).put({ key: chunkKey(meta.id, meta.seq), buf } satisfies ChunkRow)
    t.objectStore(META).put(next)
    await done(t)
    return next
  } finally {
    db.close()
  }
}

export async function clearRecovery(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return
  const db = await openDb()
  try {
    const t = db.transaction([META, CHUNKS], 'readwrite')
    t.objectStore(META).delete(id)
    t.objectStore(CHUNKS).delete(IDBKeyRange.bound(`${id}|`, `${id}|￿`))
    await done(t)
  } finally {
    db.close()
  }
}

/** The unfinished recording to offer back (null: none, or this browser has no IndexedDB). Other leftovers stay for the next
 *  time; one a live page is still recording is never offered. */
export async function findRecoverable(opts: { skipId?: string | null; minBytes: number }): Promise<Recoverable | null> {
  if (typeof indexedDB === 'undefined') return null
  const inProgress = await recordingIdsInProgress()
  const db = await openDb()
  try {
    const t = db.transaction([META, CHUNKS], 'readonly')
    const metas = await new Promise<RecoveryMeta[]>((resolve, reject) => {
      const r = t.objectStore(META).getAll()
      r.onsuccess = () => resolve(r.result as RecoveryMeta[])
      r.onerror = () => reject(r.error)
    })
    const rows = await new Promise<ChunkRow[]>((resolve, reject) => {
      const r = t.objectStore(CHUNKS).getAll()
      r.onsuccess = () => resolve(r.result as ChunkRow[])
      r.onerror = () => reject(r.error)
    })
    const items = metas
      .filter((meta) => !inProgress.has(meta.id))
      .map((meta) => {
        const mine = rows.filter((x) => x.key.startsWith(`${meta.id}|`))
        return { meta, size: mine.reduce((n, x) => n + rowSize(x), 0), mine }
      })
    const pick = pickRecoverable(items, { now: Date.now(), skipId: opts.skipId, minBytes: opts.minBytes })
    return pick ? { meta: pick.meta, blob: assembleChunks(pick.mine, pick.meta.mime) } : null
  } finally {
    db.close()
  }
}
