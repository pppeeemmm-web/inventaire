'use server'

// Bureau IA, « À vérifier » — the stream colours the studio PC guessed (StreamDecide.md §4; ai_job kind 'stream',
// stream_mark.sql). Its own reads, apart from loadAiDesk: the component (components/atelier/ai/StreamGuesses.tsx) asks
// for them itself and is placed by the AI desk. Admin only. Nothing to accept: a guess already counts; « Changer »
// goes through the stream's own door (setStreamMark, journal/stream-mark-actions.ts). « Vu » (Kaizen #70, Pem 2026-11-30:
// « I confirm, change, and it's done, we forget about it ») marks a guess reviewed (`ai_job.decision`): it leaves this list,
// its colour stays, and the Journal's own picker can still change it.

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
    .is('decision', null)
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

/**
 * « Vu » / « Tout est vu » and a « Changer » that saved: these guesses are reviewed and leave the list (`decision =
 * 'accepted'`, by whom, when). Only done stream jobs whose colour was written (the list's rows) and not yet reviewed; at most one page and a half at once. Answers the
 * ids it marked: none = 'gone' (already reviewed, in another tab, or not a guess). Nothing else changes: the colour stays.
 */
export async function markStreamGuessesSeen(jobIds: number[]): Promise<{ ok: true; ids: number[] } | { error: 'auth' | 'input' | 'gone' | 'update' }> {
  const ids = [...new Set((Array.isArray(jobIds) ? jobIds : []).map(Number))].filter((n) => Number.isSafeInteger(n) && n > 0)
  if (!ids.length || ids.length > 60) return { error: 'input' }
  const supabase = await adminClient()
  if (!supabase) return { error: 'auth' }
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { data, error } = await supabase
    .from('ai_job')
    .update({ decision: 'accepted', decided_by: user?.id ?? null, decided_at: new Date().toISOString() })
    .in('id', ids)
    .eq('kind', 'stream')
    .eq('status', 'done')
    .eq('result->>mark', 'written')
    .is('decision', null)
    .select('id')
  if (error) {
    await logError('stream colours: mark seen failed', error, { source: 'ai.markStreamGuessesSeen', metadata: { n: ids.length } })
    return { error: 'update' }
  }
  const done = (data ?? []).map((r) => Number(r.id))
  return done.length ? { ok: true, ids: done } : { error: 'gone' }
}
