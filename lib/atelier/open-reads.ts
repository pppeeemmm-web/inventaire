'use client'

// One read per screen open (TODO 18, owner GO 2026-11-16). Next.js runs a page's Server Actions one
// at a time, so a work card whose sections each read on mount waited 8–10 round trips in a row; since
// T-188 slice 1 the combined read is a GET (`/api/open/<screen>`), outside that line altogether.
// The screen now "primes" one combined read in a layout effect (layout effects run before any
// section's useEffect); each section `openReadOr`s its slice and falls back to its own action when
// there is none (another screen, a read that failed, a slice already used and expired).
//
// Freshness: a slice is served for 30 s while nobody took it, then for 2 s after its first take
// (React StrictMode runs mount effects twice). Reloads after an edit must call their action
// directly, never `openReadOr` — the slice is the state at open time.

import { afterForeground } from '@/lib/atelier/foreground-gate'
import { fetchOeuvreById } from '@/app/atelier/works/actions'
import { getTeamVoiceCard, type TeamVoiceCard } from '@/app/atelier/team-voice-actions'
import { fetchWorkPreviews, type WorkPreview } from '@/app/atelier/works/preview-actions'
import { loadHubWorkCard, type HubWorkCardPayload } from '@/app/hub/work-card-actions'
import type { Oeuvre } from '@/lib/types/database'
import {
  contactListOpenKeys,
  contactOpenKeys,
  drawerOpenKeys,
  overviewOpenKeys,
  shellOpenKeys,
  type DrawerOpenOptions,
  type OpenReadBundle,
} from '@/lib/atelier/open-read-keys'

/**
 * The screen's combined read as a GET (T-188 slice 1, `app/api/open/[screen]/route.ts`): GETs do not queue
 * behind the page's Server Actions, so the work card no longer waits for the frame's and the list's reads.
 * A refusal (401 / 403 / 404) throws `OpenReadRefused`; a network or server error throws a plain Error.
 */
async function fetchOpenRead(screen: 'work' | 'shell' | 'overview' | 'row' | 'contact' | 'contacts', params: Record<string, string> = {}): Promise<OpenReadBundle> {
  const res = await fetch(`/api/open/${screen}?${new URLSearchParams(params)}`, { cache: 'no-store', credentials: 'same-origin' })
  if (res.status === 401 || res.status === 403 || res.status === 404) throw new OpenReadRefused(res.status)
  if (!res.ok) throw new Error(`open read ${screen}: HTTP ${res.status}`)
  return (await res.json()) as OpenReadBundle
}

/**
 * The door said no (signed out, not team, or a card this person may not read). On a screen primed with
 * `refusalBlocks` (the contact card) every slice then answers this instead of falling back to its action:
 * the screen shows its refused state and asks nothing else. A network or server error still falls back.
 */
export class OpenReadRefused extends Error {
  constructor(readonly status: number) {
    super(`open read refused: HTTP ${status}`)
    this.name = 'OpenReadRefused'
  }
}

const UNTAKEN_MS = 30_000
const AFTER_TAKE_MS = 2_000

type Hit = { v: unknown } | { refused: number } | null
type Entry = { p: Promise<Hit>; primedAt: number; firstTakeAt: number | null }

const entries = new Map<string, Entry>()

function live(key: string, now = Date.now()): Entry | null {
  const e = entries.get(key)
  if (!e) return null
  const until = e.firstTakeAt == null ? e.primedAt + UNTAKEN_MS : e.firstTakeAt + AFTER_TAKE_MS
  if (now > until) {
    entries.delete(key)
    return null
  }
  return e
}

/**
 * Resolves when a primed read has answered (or failed), without taking its slice; at once when nothing is
 * primed for `key`. Lets a screen start a second, less urgent read after the one the person came for.
 */
export async function whenOpenRead(key: string): Promise<void> {
  const e = live(key)
  if (e) await e.p
}

/** True while a slice is waiting for its section (does not take it). */
export function hasOpenRead(key: string): boolean {
  return live(key) != null
}

const sharedReads = new Map<string, { p: Promise<unknown>; at: number }>()

/**
 * One request for a screen's open read even when its mount effect runs twice (React StrictMode, T-188 slice 6: the
 * Journal stream and the phone Journal each went out twice): a second call for `key` within 2 s gets the first
 * call's answer. Initial loads only — a reload after an edit or a retry calls its fetch directly.
 */
export function sharedOpenRead<T>(key: string, load: () => Promise<T>): Promise<T> {
  const now = Date.now()
  const hit = sharedReads.get(key)
  if (hit && now - hit.at < AFTER_TAKE_MS) return hit.p as Promise<T>
  const p = load()
  sharedReads.set(key, { p, at: now })
  return p
}

/**
 * Start one combined read for `keys`. No-op when every key already waits untaken (StrictMode runs
 * layout effects twice on mount); otherwise replaces those keys with a fresh read.
 */
export function primeOpenReads(keys: string[], load: () => Promise<OpenReadBundle>, opts: { refusalBlocks?: boolean } = {}): void {
  const now = Date.now()
  if (keys.length > 0 && keys.every((k) => live(k, now)?.firstTakeAt === null)) return
  const all = load().catch((err: unknown): OpenReadBundle | { refused: number } | null => {
    if (opts.refusalBlocks && err instanceof OpenReadRefused) return { refused: err.status }
    // Sections fall back to their own action and report errors there.
    console.warn('[open-read] combined read failed; sections read on their own', err)
    return null
  })
  for (const key of keys) {
    const p = all.then((bundle): Hit => {
      if (bundle && 'refused' in bundle && typeof bundle.refused === 'number') return { refused: bundle.refused }
      const s = (bundle as OpenReadBundle | null)?.[key]
      return s && s.ok ? { v: s.v } : null
    })
    entries.set(key, { p, primedAt: now, firstTakeAt: null })
  }
}

/**
 * The slice from the screen's combined read, or `read()` when there is none. Initial loads only.
 * When a `refusalBlocks` screen's door refused, `read` is never called: `refused()` answers (the section's own
 * refusal value), else `OpenReadRefused` is thrown.
 */
export async function openReadOr<T>(key: string, read: () => Promise<T>, refused?: () => T): Promise<T> {
  const e = live(key)
  if (e) {
    if (e.firstTakeAt == null) e.firstTakeAt = Date.now()
    const hit = await e.p
    if (hit && 'refused' in hit) {
      if (refused) return refused()
      throw new OpenReadRefused(hit.refused)
    }
    if (hit) return hit.v as T
  }
  return read()
}

/**
 * One work's list row for a link that opens its card (`?work=`, on-top links) — a GET, so the card does not
 * wait behind the frame's and the list's Server Actions (T-188). Any failure: the Server Action, as before.
 */
export async function fetchWorkRowOpen(oeuvreId: number): Promise<Oeuvre | null> {
  try {
    const res = (await fetchOpenRead('row', { id: String(oeuvreId) })) as unknown as { row: Oeuvre | null }
    return res.row
  // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: the Server Action reads it and reports its own error
  } catch {
    return fetchOeuvreById(oeuvreId)
  }
}

/**
 * The phone /hub work card as a GET (T-212), so the tap does not wait behind the page's Server Actions and saves.
 * Same payload and same checks as `loadHubWorkCard` (the route calls it). Any failure, a refusal included: the
 * Server Action, as before — it answers `forbidden` / `not_found` itself.
 */
export async function fetchHubWorkCardOpen(oeuvreId: number, withLookups: boolean): Promise<HubWorkCardPayload> {
  try {
    const res = await fetch(`/api/open/hubwork?${new URLSearchParams({ id: String(oeuvreId), lookups: withLookups ? '1' : '0' })}`, {
      cache: 'no-store',
      credentials: 'same-origin',
    })
    if (!res.ok) throw new Error(`open read hubwork: HTTP ${res.status}`)
    return (await res.json()) as HubWorkCardPayload
  // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: the Server Action reads it and reports its own error
  } catch {
    return loadHubWorkCard(oeuvreId, withLookups)
  }
}

/** /hub's team voice card as a GET (T-212). Any failure or refusal: the Server Action, which answers null itself. */
export async function fetchTeamVoiceCardOpen(): Promise<TeamVoiceCard | null> {
  try {
    const res = await fetch('/api/open/teamvoice', { cache: 'no-store', credentials: 'same-origin' })
    if (!res.ok) throw new Error(`open read teamvoice: HTTP ${res.status}`)
    return ((await res.json()) as { card: TeamVoiceCard | null }).card
  // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: the Server Action reads it and reports its own error
  } catch {
    return getTeamVoiceCard()
  }
}

/** The work chips' previews as a GET (T-212). Any failure or refusal (400 for a list over 500): the Server Action. */
export async function fetchWorkPreviewsOpen(ids: number[]): Promise<WorkPreview[]> {
  try {
    const res = await fetch(`/api/open/workpreviews?${new URLSearchParams({ ids: ids.join(',') })}`, { cache: 'no-store', credentials: 'same-origin' })
    if (!res.ok) throw new Error(`open read workpreviews: HTTP ${res.status}`)
    return ((await res.json()) as { rows: WorkPreview[] }).rows
  // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: the Server Action reads it and reports its own error
  } catch {
    return fetchWorkPreviews(ids)
  }
}

// ── Screens ──────────────────────────────────────────────────────────────────

/** Work card: call from a layout effect when the open work changes. */
export function primeWorkDrawerOpen(oeuvreId: number, opts: DrawerOpenOptions): void {
  if (!Number.isInteger(oeuvreId) || oeuvreId <= 0) return
  primeOpenReads(drawerOpenKeys(oeuvreId, opts), () =>
    fetchOpenRead('work', { id: String(oeuvreId), cost: opts.cost ? '1' : '0', returnHint: opts.returnHint ? '1' : '0' }),
  )
}

/** Atelier frame on page open; waits for the foreground tab like the reads it replaces. */
export function primeAtelierShellOpen(since: string, overview: boolean): void {
  primeOpenReads(shellOpenKeys(since, overview), () =>
    afterForeground().then(() =>
      // The page left the Atelier while waiting (the phone Journal goes on to `/hub`, T-212): no one reads the frame
      // any more, so nothing is asked; a later Atelier open primes its own read.
      window.location.pathname.startsWith('/atelier')
        ? fetchOpenRead('shell', { since, overview: overview ? '1' : '0' })
        : ({} as OpenReadBundle),
    ),
  )
}

/** Overview tab, unless the frame's read already carries its slices. */
export function primeOverviewOpen(): void {
  const keys = overviewOpenKeys()
  if (keys.every((k) => hasOpenRead(k))) return
  primeOpenReads(keys, () => fetchOpenRead('overview'))
}

/** Contact card (person page, T-188 slice 2): call from a layout effect when the open person changes. */
export function primeContactCardOpen(contactId: number): void {
  if (!Number.isInteger(contactId) || contactId <= 0) return
  // A refusal (private card, not team, signed out) blocks every section's fallback: the card asks nothing else.
  primeOpenReads(contactOpenKeys(contactId), () => fetchOpenRead('contact', { id: String(contactId) }), { refusalBlocks: true })
}

/** Contacts list (sphere chips), when the tab mounts. */
export function primeContactListOpen(): void {
  primeOpenReads(contactListOpenKeys(), () => fetchOpenRead('contacts'))
}
