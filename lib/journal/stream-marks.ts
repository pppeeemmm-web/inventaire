import 'server-only'
// The colours of the day's items (supabase/sql/stream_mark.sql, design docs/archive/design/2026-11-30/StreamDecide.md §4).
// Read with the reader's own client: the read rule decides (a team member sees guessed and set colours of what they
// can read, and only their own waiting changes; Pem sees all). Live rows only — history stays in the table.
// Never throws: a failed read (or the table not there yet) leaves the items with their colour by kind.
import type { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { asStreams, type StreamMarks } from '@/lib/journal/streams'

type Supabase = Awaited<ReturnType<typeof createClient>>
// `stream_mark` is not in the generated types until `npm run gen:types` runs after the SQL is live.
type Loose = { from: (t: string) => any }

type MarkRow = {
  id: number
  entry_id: number | null
  voice_note_id: string | null
  document_id: string | null
  streams: unknown
  state: 'guessed' | 'set' | 'waiting'
  set_by: string | null
}

export type StreamMarksByItem = {
  entry: Map<number, StreamMarks>
  voice: Map<string, StreamMarks>
  document: Map<string, StreamMarks>
}

const empty = (): StreamMarksByItem => ({ entry: new Map(), voice: new Map(), document: new Map() })
const CHUNK = 200

/**
 * The live colours of these items. `names` (auth user id → name) names the authors of waiting changes; the ones it
 * does not know are read from their contact card.
 */
export async function readStreamMarks(
  supabase: Supabase,
  ids: { entries: number[]; voices: string[]; documents: string[] },
  reader: { userId: string; names?: Record<string, string> },
): Promise<StreamMarksByItem> {
  const out = empty()
  const loose = supabase as unknown as Loose
  // One query per key, in parallel (each bounded by the day window's ids, in chunks).
  const reads: Array<PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>> = []
  for (const [col, list] of [
    ['entry_id', [...new Set(ids.entries)]],
    ['voice_note_id', [...new Set(ids.voices)]],
    ['document_id', [...new Set(ids.documents)]],
  ] as const) {
    for (let i = 0; i < list.length; i += CHUNK) {
      reads.push(
        loose
          .from('stream_mark')
          .select('id, entry_id, voice_note_id, document_id, streams, state, set_by')
          .in(col, list.slice(i, i + CHUNK))
          .is('removed_at', null),
      )
    }
  }
  const rows: MarkRow[] = []
  for (const { data, error } of await Promise.all(reads)) {
    if (error) {
      // Before stream_mark.sql is live the table is missing: the stream keeps its colours by kind.
      if (error.code !== '42P01' && error.code !== 'PGRST205') await logError('stream colours: read failed', error, { source: 'journal.readStreamMarks' })
      return empty()
    }
    rows.push(...((data ?? []) as MarkRow[]))
  }
  if (!rows.length) return out

  const names = { ...(reader.names ?? {}) }
  const missing = [...new Set(rows.filter((r) => r.state === 'waiting' && r.set_by && !names[r.set_by]).map((r) => r.set_by as string))]
  if (missing.length) {
    const { data } = await supabase.from('Contact').select('auth_user_id, "Prénom", "Nom"').in('auth_user_id', missing)
    for (const c of data ?? []) if (c.auth_user_id) names[c.auth_user_id] = [c.Prénom, c.Nom].filter(Boolean).join(' ').trim() || '—'
  }

  const slot = (r: MarkRow): StreamMarks | null => {
    const [map, key] =
      r.entry_id != null ? [out.entry as Map<unknown, StreamMarks>, Number(r.entry_id)] : r.voice_note_id ? [out.voice as Map<unknown, StreamMarks>, r.voice_note_id] : r.document_id ? [out.document as Map<unknown, StreamMarks>, r.document_id] : [null, null]
    if (!map) return null
    let m = map.get(key)
    if (!m) {
      m = { shown: null, waiting: [] }
      map.set(key, m)
    }
    return m
  }
  for (const r of rows) {
    const m = slot(r)
    if (!m) continue
    const streams = asStreams(r.streams)
    if (r.state === 'waiting') {
      m.waiting.push({ markId: Number(r.id), streams, mine: r.set_by === reader.userId, author: (r.set_by && names[r.set_by]) || '—' })
    } else if (!m.shown || r.state === 'set') {
      // One live shown row per item (the database holds it); `set` wins if ever two were read.
      m.shown = { streams, guessed: r.state === 'guessed' }
    }
  }
  return out
}
