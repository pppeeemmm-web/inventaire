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
 */

const DB_NAME = 'pem-voice-recovery-v1'
const META = 'meta'
const CHUNKS = 'chunks'
/** How often the recorder's chunks are written to the phone while recording. */
export const RECOVERY_FLUSH_MS = 5000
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

export const chunkKey = (id: string, seq: number) => `${id}|${String(seq).padStart(6, '0')}`

/** Rows of one recording glued in key order (pure; tested). */
export function assembleChunks(rows: Array<{ key: string; blob: Blob }>, mime: string): Blob {
  const sorted = [...rows].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  return new Blob(sorted.map((r) => r.blob), { type: mime })
}

/** The recording to offer: the newest not too old, not the one in progress, with some sound in it (pure; tested). */
export function pickRecoverable<T extends { meta: RecoveryMeta; size: number }>(items: T[], opts: { now: number; skipId?: string | null; minBytes: number }): T | null {
  const ok = items
    .filter((i) => i.meta.id !== opts.skipId && i.size >= opts.minBytes && opts.now - i.meta.startedAt <= MAX_AGE_MS)
    .sort((a, b) => b.meta.startedAt - a.meta.startedAt)
  return ok[0] ?? null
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
  const db = await openDb()
  try {
    const next: RecoveryMeta = { ...meta, seq: meta.seq + (blobs.length ? 1 : 0) }
    const t = db.transaction([META, CHUNKS], 'readwrite')
    if (blobs.length) t.objectStore(CHUNKS).put({ key: chunkKey(meta.id, meta.seq), blob: new Blob(blobs, { type: meta.mime }) })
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

/** The unfinished recording to offer back (null: none, or this browser has no IndexedDB). Other leftovers stay for the next time. */
export async function findRecoverable(opts: { skipId?: string | null; minBytes: number }): Promise<Recoverable | null> {
  if (typeof indexedDB === 'undefined') return null
  const db = await openDb()
  try {
    const t = db.transaction([META, CHUNKS], 'readonly')
    const metas = await new Promise<RecoveryMeta[]>((resolve, reject) => {
      const r = t.objectStore(META).getAll()
      r.onsuccess = () => resolve(r.result as RecoveryMeta[])
      r.onerror = () => reject(r.error)
    })
    const rows = await new Promise<Array<{ key: string; blob: Blob }>>((resolve, reject) => {
      const r = t.objectStore(CHUNKS).getAll()
      r.onsuccess = () => resolve(r.result as Array<{ key: string; blob: Blob }>)
      r.onerror = () => reject(r.error)
    })
    const items = metas.map((meta) => {
      const mine = rows.filter((x) => x.key.startsWith(`${meta.id}|`))
      return { meta, size: mine.reduce((n, x) => n + x.blob.size, 0), mine }
    })
    const pick = pickRecoverable(items, { now: Date.now(), skipId: opts.skipId, minBytes: opts.minBytes })
    return pick ? { meta: pick.meta, blob: assembleChunks(pick.mine, pick.meta.mime) } : null
  } finally {
    db.close()
  }
}
