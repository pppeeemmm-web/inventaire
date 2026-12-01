// The three streams of the day's page (docs/archive/design/2026-11-29/StreamColours.md, step 1): a stream is a LABEL on an item,
// worked out from its kind when the page is drawn. An item may carry several; an item with none is always shown.
// Step 2 (docs/archive/design/2026-11-30/StreamDecide.md, supabase/sql/stream_mark.sql): a colour guessed by the studio PC or
// set by hand is kept in `stream_mark` and wins over the kind; Pem's colour wins over a guess.
export type Stream = 'creation' | 'business' | 'operations'

export const STREAMS: readonly Stream[] = ['creation', 'business', 'operations']

/** Only the three names, in the fixed order (creation, business, operations), each once. */
export function asStreams(v: unknown): Stream[] {
  const list = Array.isArray(v) ? v : []
  return STREAMS.filter((s) => list.includes(s))
}

/** An item that can carry a colour: a Journal line, a voice note, or a Vault scan / research note (one key). */
export type StreamItemKey = { entry: number } | { voice: string } | { document: string }

export function streamItemKeyId(k: StreamItemKey): string {
  return 'entry' in k ? `entry:${k.entry}` : 'voice' in k ? `voice:${k.voice}` : `document:${k.document}`
}

/** An item's colours from `stream_mark`, as the reader may see them. */
export type StreamMarks = {
  /** The colour shown: set by hand (may be empty: « no colour ») or guessed by the PC; null = its colour by kind. */
  shown: { streams: Stream[]; guessed: boolean } | null
  /** Team members' changes waiting for Pem — Pem sees them all, a team member only their own. */
  waiting: Array<{ markId: number; streams: Stream[]; mine: boolean; author: string }>
}

/** What an item shows: its mark when there is one, else its colour by kind. */
export function streamsOf(byKind: Stream[], marks?: StreamMarks | null): { streams: Stream[]; guessed: boolean } {
  return marks?.shown ? { streams: marks.shown.streams, guessed: marks.shown.guessed } : { streams: byKind, guessed: false }
}

/** Readable on the light and the dark theme. Creation is the hub's own accent. */
export const STREAM_COLOUR: Record<Stream, string> = {
  creation: 'var(--ac)',
  business: '#5f9a6b',
  operations: '#5a8fa6',
}

/** A Journal entry's stream by its kind; a written or spoken note has none until it is given one (step 2). */
export function streamsOfEntryKind(kind: string): Stream[] {
  return kind === 'spark' || kind === 'trigger' || kind === 'reflection' || kind === 'atlas' ? ['creation'] : []
}

/** Shown under the switches: no stream at all, or at least one that is on. */
export function streamShown(streams: readonly Stream[], on: ReadonlySet<Stream>): boolean {
  return !streams.length || streams.some((s) => on.has(s))
}

const KEY = 'pem_journal_streams'

/** The switches left on, kept on this device. All on when nothing was kept or it cannot be read. */
export function readStreamsOn(): Set<Stream> {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (raw == null) return new Set(STREAMS)
    return new Set(raw.split(',').filter((s): s is Stream => (STREAMS as readonly string[]).includes(s)))
  } catch {
    return new Set(STREAMS)
  }
}

export function keepStreamsOn(on: ReadonlySet<Stream>): void {
  try {
    window.localStorage.setItem(KEY, STREAMS.filter((s) => on.has(s)).join(','))
  } catch {
    /* private window: the choice lasts for this visit only */
  }
}

const WHO_KEY = 'pem_journal_who'

/** The person filter kept on this device (Kaizen #43): an auth user id, or null for « Tous ». */
export function readStreamWho(): string | null {
  try {
    const raw = window.localStorage.getItem(WHO_KEY)
    return raw && /^[0-9a-f-]{36}$/i.test(raw) ? raw : null
  // eslint-disable-next-line pem-i18n/no-silent-catch -- storage blocked: « Tous », nothing to tell
  } catch {
    return null
  }
}

export function keepStreamWho(who: string | null): void {
  try {
    if (who) window.localStorage.setItem(WHO_KEY, who)
    else window.localStorage.removeItem(WHO_KEY)
  // eslint-disable-next-line pem-i18n/no-silent-catch -- private window: the choice lasts for this visit only
  } catch {
    /* private window: the choice lasts for this visit only */
  }
}
