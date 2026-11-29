// The three streams of the day's page (docs/design/2026-11-29/StreamColours.md, step 1): a stream is a LABEL on an item,
// worked out from its kind when the page is drawn — nothing is stored, nothing is written. An item may carry several;
// an item with none is always shown. Step 2 (colours set, suggested and confirmed) will keep them in the database.
export type Stream = 'creation' | 'business' | 'operations'

export const STREAMS: readonly Stream[] = ['creation', 'business', 'operations']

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
