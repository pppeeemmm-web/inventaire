'use client'

/**
 * Captures kept on the phone while there is no network (Journal design 2026-11-22 §3, Pem: « part of this
 * build »). A voice note or an inspiration photo that cannot be sent is stored here (IndexedDB, with its
 * audio / image), shown on today's page as « en attente d'envoi », and sent when the network returns.
 * Each capture carries a one-time id (`client_id`): the server makes it the record's id, so a resend after
 * a lost answer finds the record already there and never writes a second one.
 *
 * The outbox (design 2026-11-29 PhoneOutbox.md): written Journal lines wait here too (`kind: 'entry'`, no blob), and
 * « Garder les envois jusqu'au Wi-Fi » (this phone only) keeps every capture here until « Envoyer » — an iPhone page
 * cannot tell Wi-Fi from mobile data, so the switch is Pem's.
 */

import { createVoiceNote } from '@/app/atelier/(portal)/notes/actions'
import { addInspirationPhoto } from '@/app/atelier/capture/inspiration-actions'
import { createJournalEntry } from '@/app/atelier/(portal)/journal/entry-actions'

const DB_NAME = 'pem-capture-queue-v1'
const STORE = 'captures'
export const CAPTURE_QUEUE_EVENT = 'pem-capture-queue'

export type QueuedCapture = {
  /** The one-time id; also the voice note's / photo's id once saved. */
  id: string
  kind: 'voice' | 'photo' | 'entry'
  fields: Record<string, string>
  /** The audio / image; null for a written entry. */
  blob: Blob | null
  blobName: string
  /** When it was recorded / taken (ms). */
  createdAt: number
  tries: number
  /** Last refusal from the server (kept, shown; network failures are not stored). */
  error: string | null
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
    }
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode)
      const req = fn(t.objectStore(STORE))
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  } finally {
    db.close()
  }
}

function announce() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CAPTURE_QUEUE_EVENT))
}

const HOLD_KEY = 'pem-outbox-hold'

/** « Garder les envois jusqu'au Wi-Fi » is on (this phone, this browser). */
export function outboxHolding(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(HOLD_KEY) === '1'
  // eslint-disable-next-line pem-i18n/no-silent-catch -- storage blocked (private window): the switch is off
  } catch {
    return false
  }
}

export function setOutboxHolding(on: boolean): void {
  try {
    if (on) localStorage.setItem(HOLD_KEY, '1')
    else localStorage.removeItem(HOLD_KEY)
  // eslint-disable-next-line pem-i18n/no-silent-catch -- storage blocked: the switch cannot stay on; the bar shows it off
  } catch {
    /* nothing kept */
  }
  announce()
}

/** A capture goes straight to the outbox: no network, or the switch is on. */
export function keepCaptureOnPhone(): boolean {
  return outboxHolding() || (typeof navigator !== 'undefined' && navigator.onLine === false)
}

export function newCaptureId(): string {
  return crypto.randomUUID()
}

export async function enqueueCapture(c: Omit<QueuedCapture, 'tries' | 'error'>): Promise<void> {
  await tx('readwrite', (s) => s.put({ ...c, tries: 0, error: null } satisfies QueuedCapture))
  announce()
}

export async function listCaptures(): Promise<QueuedCapture[]> {
  if (typeof indexedDB === 'undefined') return []
  const rows = await tx<QueuedCapture[]>('readonly', (s) => s.getAll() as IDBRequest<QueuedCapture[]>)
  return rows.sort((a, b) => a.createdAt - b.createdAt)
}

export async function removeCapture(id: string): Promise<void> {
  await tx('readwrite', (s) => s.delete(id))
  announce()
}

/** A failure that means « no network / no answer » (try again later), not a refusal by the server. */
export function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true
  const msg = err instanceof Error ? err.message : String(err)
  return /fetch|network|load failed|offline|timed? ?out|aborted/i.test(msg)
}

/**
 * A photo that was saved but whose text was not (`textError` from addInspirationPhoto). The photo counts as sent
 * (a resend would only answer « already »); the failure waits here until the screen takes it and says it.
 */
const textFailures: Array<{ id: string; why: string; what: 'text' | 'links' }> = []
/** `what`: a photo's text that was not saved, or a written entry's `#` / `@` links that were not. */
export function takeCaptureTextFailures(): Array<{ id: string; why: string; what: 'text' | 'links' }> {
  return textFailures.splice(0)
}

/** Same for the Test stamp (`testError` from a door): the capture is saved, the stamp is not. */
const testFailures: Array<{ id: string; why: string }> = []
export function takeCaptureTestFailures(): Array<{ id: string; why: string }> {
  return testFailures.splice(0)
}

async function sendOne(c: QueuedCapture): Promise<{ ok: true; day?: string; textError?: string; linkError?: string; testError?: string } | { error: string }> {
  const fd = new FormData()
  for (const [k, v] of Object.entries(c.fields)) fd.set(k, v)
  fd.set('client_id', c.id)
  if (c.kind === 'entry') {
    let links: Array<{ kind: 'oeuvre' | 'concept' | 'contact' | 'name' | 'document'; id: number | string }> | undefined
    try {
      links = c.fields.links ? JSON.parse(c.fields.links) : undefined
    // eslint-disable-next-line pem-i18n/no-silent-catch -- links were written by this phone; unreadable = sent without them
    } catch {
      links = undefined
    }
    // `test` (TestStamp.md): a line kept in the outbox keeps its stamp when sent.
    const res = await createJournalEntry({ day: c.fields.day, kind: c.fields.kind, body: c.fields.body, links, clientId: c.id, test: c.fields.test === '1' })
    // `already`: the other send of this one-time id wrote it — sent.
    if ('error' in res) return res.error === 'already' ? { ok: true, day: c.fields.day } : { error: res.error }
    return { ok: true, day: c.fields.day, ...(res.linkError ? { linkError: res.linkError } : {}), ...(res.testError ? { testError: res.testError } : {}) }
  }
  if (!c.blob) return { error: 'empty' }
  if (c.kind === 'voice') {
    fd.set('audio', c.blob, c.blobName)
    const res = await createVoiceNote(fd)
    return 'error' in res ? { error: res.error } : { ok: true, ...(res.testError ? { testError: res.testError } : {}) }
  }
  fd.set('photo', c.blob, c.blobName)
  const res = await addInspirationPhoto(fd)
  return 'error' in res ? { error: res.error } : { ok: true, day: res.day, ...(res.textError ? { textError: res.textError } : {}), ...(res.linkError ? { linkError: res.linkError } : {}), ...(res.testError ? { testError: res.testError } : {}) }
}

/** The days the photos sent in the last flushes landed on (read once by the screen that re-reads them). */
const sentDays: string[] = []
export function takeCaptureSentDays(): string[] {
  return [...new Set(sentDays.splice(0))]
}

let flushing: Promise<number> | null = null

/**
 * Sends what waits, oldest first. Stops at the first network failure (still offline); a refusal is kept
 * on the capture (shown, never dropped silently). Returns how many were sent.
 */
export function flushCaptures(opts: { force?: boolean } = {}): Promise<number> {
  if (flushing) return flushing
  // Cleared after the run settles, outside it: an early `return` inside ran its own `finally` before `flushing` was
  // assigned, which left a finished run in `flushing` and made every later send answer 0 until the page reloaded.
  flushing = (async () => {
    let sent = 0
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0
    // Held until Wi-Fi: only « Envoyer » (force) sends.
    if (outboxHolding() && !opts.force) return 0
    for (const c of await listCaptures()) {
      let res: Awaited<ReturnType<typeof sendOne>>
      try {
        res = await sendOne(c)
      // eslint-disable-next-line pem-i18n/no-silent-catch -- network → retried later; otherwise stored on the capture and shown
      } catch (err) {
        if (isNetworkFailure(err)) break
        res = { error: err instanceof Error ? err.message : String(err) }
      }
      if ('ok' in res) {
        if (res.textError) textFailures.push({ id: c.id, why: res.textError, what: 'text' })
        if (res.linkError) textFailures.push({ id: c.id, why: res.linkError, what: 'links' })
        if (res.testError) testFailures.push({ id: c.id, why: res.testError })
        if (res.day) sentDays.push(res.day)
        await removeCapture(c.id)
        sent++
      } else {
        await tx('readwrite', (s) => s.put({ ...c, tries: c.tries + 1, error: res.error } satisfies QueuedCapture))
        announce()
      }
    }
    return sent
  })().finally(() => {
    flushing = null
  })
  return flushing
}
