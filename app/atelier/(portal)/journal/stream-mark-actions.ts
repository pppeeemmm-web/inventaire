'use server'

// Stream colours, step 2 — the doors (design docs/archive/design/2026-11-30/StreamDecide.md §4; SQL supabase/sql/stream_mark.sql).
// The database holds every rule (who may read the item, which items carry a colour, Pem's colour wins, a team
// member's change waits): these doors check who asks, pass the choice to set_stream_mark / decide_stream_mark with the
// user's own client, tell the truth (a refusal, or « nothing changed », is never « ok ») and return the one item's
// colours as they stand — no wide refresh.

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { readStreamMarks } from '@/lib/journal/stream-marks'
import { STREAMS, type StreamItemKey, type StreamMarks } from '@/lib/journal/streams'

type Err = { error: string }
// The functions are not in the generated types until `npm run gen:types` runs after the SQL is live.
type Loose = { rpc: (f: string, a: Record<string, unknown>) => any }

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function keyArgs(k: StreamItemKey): { p_entry: number | null; p_voice: string | null; p_document: string | null } | null {
  if (!k || typeof k !== 'object') return null
  if ('entry' in k) return Number.isInteger(k.entry) && k.entry > 0 ? { p_entry: k.entry, p_voice: null, p_document: null } : null
  if ('voice' in k) return typeof k.voice === 'string' && UUID_RE.test(k.voice) ? { p_entry: null, p_voice: k.voice, p_document: null } : null
  if ('document' in k) return typeof k.document === 'string' && UUID_RE.test(k.document) ? { p_entry: null, p_voice: null, p_document: k.document } : null
  return null
}

async function marksOf(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, k: StreamItemKey): Promise<StreamMarks> {
  const m = await readStreamMarks(
    supabase,
    { entries: 'entry' in k ? [k.entry] : [], voices: 'voice' in k ? [k.voice] : [], documents: 'document' in k ? [k.document] : [] },
    { userId },
  )
  return ('entry' in k ? m.entry.get(k.entry) : 'voice' in k ? m.voice.get(k.voice) : m.document.get(k.document)) ?? { shown: null, waiting: [] }
}

/**
 * Sets an item's colours. Pem: the colour is set at once (it replaces a guess; `[]` = « no colour »). A team member:
 * the change waits for Pem; `[]`, or the colour already shown, withdraws their change.
 * Errors: 'auth' | 'key' | 'streams' | the door's refusal ('forbidden' | 'not_found' | 'nothing') | 'db' (logged).
 */
export async function setStreamMark(
  key: StreamItemKey,
  streams: string[],
): Promise<{ ok: true; state: 'set' | 'waiting' | 'withdrawn'; marks: StreamMarks } | Err> {
  const args = keyArgs(key)
  if (!args) return { error: 'key' }
  if (!Array.isArray(streams) || streams.some((s) => !(STREAMS as readonly string[]).includes(s)) || new Set(streams).size !== streams.length) {
    return { error: 'streams' }
  }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data, error } = await (supabase as unknown as Loose).rpc('set_stream_mark', { ...args, p_streams: streams })
  if (error) {
    // The database's own words stay on the server; the screen says « not saved ».
    await logError('stream colours: set_stream_mark failed', error, { source: 'journal.setStreamMark' })
    return { error: 'db' }
  }
  if (!data?.ok) return { error: String(data?.refused ?? 'unknown') }
  return { ok: true, state: data.state, marks: await marksOf(supabase, user.id, key) }
}

/**
 * Pem's answer to a team member's waiting change (« À décider »): accepted = it becomes the item's colour;
 * refused = it is removed. Errors: 'auth' | 'decision' | the door's refusal ('forbidden' | 'gone') | 'db' (logged).
 */
export async function decideStreamMark(markId: number, decision: 'accepted' | 'refused'): Promise<{ ok: true; state: 'set' | 'refused' } | Err> {
  if (!Number.isInteger(markId) || markId <= 0) return { error: 'gone' }
  if (decision !== 'accepted' && decision !== 'refused') return { error: 'decision' }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data, error } = await (supabase as unknown as Loose).rpc('decide_stream_mark', { p_mark: markId, p_decision: decision })
  if (error) {
    await logError('stream colours: decide_stream_mark failed', error, { source: 'journal.decideStreamMark' })
    return { error: 'db' }
  }
  if (!data?.ok) return { error: String(data?.refused ?? 'unknown') }
  return { ok: true, state: data.state }
}
