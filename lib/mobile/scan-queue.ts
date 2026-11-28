/**
 * Scans of a tidy-up session held on the phone until the server has answered (QrLabels.md §14): the browser's own
 * storage (IndexedDB), so a cellar without signal loses nothing and a closed page keeps them. A line leaves the list
 * only once `place_works` has answered it (saved, already there, or refused with a reason). Lives in this browser on
 * this phone: lines scanned in Chrome wait in Chrome.
 */
export type QueuedScan = {
  /** Phone-made id: a line sent twice is applied once. */
  line: string
  work_id: number
  /** Target place; null = « Sortir ». */
  place_id: number | null
  /** What the screen showed as the target (code or name), for the list while offline. */
  target: string
  scanned_at: string
}

const DB = 'pem-scan-queue'
const STORE = 'lines'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('no indexedDB')); return }
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'line' }) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open()
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = fn(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req ? req.result : undefined)
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export async function queueAdd(scan: QueuedScan): Promise<void> {
  await run('readwrite', (s) => s.put(scan))
}

export async function queueAll(): Promise<QueuedScan[]> {
  const rows = (await run<QueuedScan[]>('readonly', (s) => s.getAll() as IDBRequest<QueuedScan[]>)) ?? []
  return rows.sort((a, b) => a.scanned_at.localeCompare(b.scanned_at))
}

export async function queueRemove(lines: string[]): Promise<void> {
  if (!lines.length) return
  await run('readwrite', (s) => { for (const l of lines) s.delete(l) })
}
