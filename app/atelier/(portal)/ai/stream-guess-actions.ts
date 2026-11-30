'use server'

// Bureau IA, « À vérifier » — the stream colours the studio PC guessed (StreamDecide.md §4; ai_job kind 'stream',
// stream_mark.sql). Its own reads, apart from loadAiDesk: the component (components/atelier/ai/StreamGuesses.tsx) asks
// for them itself and is placed by the AI desk. Admin only. Nothing to accept: a guess already counts; « Changer »
// goes through the stream's own door (setStreamMark, journal/stream-mark-actions.ts).

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { readStreamMarks } from '@/lib/journal/stream-marks'
import { describeStreamItems, streamKeyOfTarget, type StreamItemInfo } from '@/lib/journal/stream-items'
import { asStreams, streamItemKeyId, type Stream, type StreamItemKey } from '@/lib/journal/streams'

/** One colour the PC guessed and wrote: the item, what it guessed and why, and the colour it shows now. */
export type StreamGuess = {
  jobId: number
  key: StreamItemKey
  /** Null: the item was deleted since (its colours went with it). */
  item: StreamItemInfo | null
  guessed: Stream[]
  why: string
  doneAt: string
  /** The colour shown now: the guess, or Pem's (set) when he changed it; null = no live colour. */
  now: { streams: Stream[]; guessed: boolean } | null
}
export type StreamGuessPage = { items: StreamGuess[]; next: string | null }

const PAGE = 20

async function adminClient() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null
  const { data: isAdmin } = await supabase.rpc('is_admin')
  return isAdmin ? supabase : null
}

/**
 * A page of the PC's written colour guesses, newest first; `before` (the previous page's `next`: « done_at|id », so two
 * guesses finished in the same instant are never skipped) reads the older ones. Errors: 'auth' | 'read' (logged).
 */
export async function loadStreamGuesses(before: string | null = null): Promise<StreamGuessPage | { error: 'auth' | 'read' }> {
  const cursor = before == null ? null : /^([^|]+)\|(\d+)$/.exec(String(before))
  if (before != null && (!cursor || Number.isNaN(Date.parse(cursor[1])))) return { error: 'read' }
  const supabase = await adminClient()
  if (!supabase) return { error: 'auth' }
  let q = supabase
    .from('ai_job')
    .select('id, target_id, result, done_at')
    .eq('kind', 'stream')
    .eq('status', 'done')
    .eq('result->>mark', 'written')
    .order('done_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(PAGE + 1)
  if (cursor) q = q.or(`done_at.lt."${cursor[1]}",and(done_at.eq."${cursor[1]}",id.lt.${cursor[2]})`)
  const { data, error } = await q
  if (error) {
    await logError('stream colours: guesses read failed', error, { source: 'ai.loadStreamGuesses' })
    return { error: 'read' }
  }
  const rows = (data ?? []).slice(0, PAGE)
  const parsed = rows
    .map((r) => ({ r, key: streamKeyOfTarget(r.target_id) }))
    .filter((x): x is { r: (typeof rows)[number]; key: StreamItemKey } => x.key != null && !!x.r.done_at)
  const keys = parsed.map((x) => x.key)
  const [items, marks] = await Promise.all([
    describeStreamItems(supabase, keys),
    readStreamMarks(
      supabase,
      {
        entries: keys.flatMap((k) => ('entry' in k ? [k.entry] : [])),
        voices: keys.flatMap((k) => ('voice' in k ? [k.voice] : [])),
        documents: keys.flatMap((k) => ('document' in k ? [k.document] : [])),
      },
      { userId: '' },
    ),
  ])
  return {
    items: parsed.map(({ r, key }) => {
      const res = (r.result ?? {}) as { streams?: unknown; why?: unknown }
      const m = 'entry' in key ? marks.entry.get(key.entry) : 'voice' in key ? marks.voice.get(key.voice) : marks.document.get(key.document)
      return {
        jobId: Number(r.id),
        key,
        item: items.get(streamItemKeyId(key)) ?? null,
        guessed: asStreams(res.streams),
        why: typeof res.why === 'string' ? res.why.slice(0, 160) : '',
        doneAt: r.done_at as string,
        now: m?.shown ?? null,
      }
    }),
    next: (data ?? []).length > PAGE && rows.length ? `${rows[rows.length - 1].done_at}|${rows[rows.length - 1].id}` : null,
  }
}
