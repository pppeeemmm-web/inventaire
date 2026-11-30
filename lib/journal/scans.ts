// Document scans on the day they were made (Pem 2026-11-29: « a scan must be mentioned in the journal stream … linked
// to opening and reading the document, even on the phone »). Read only, no new store: the scan is the Vault `document`
// (kind « scan ») the phone's Document screen filed; its text is the PC agent's reading in `ai_job` (kind 'scan',
// target_id = the document id — admin only by RLS, read for the team after the team check).
import { createServiceClient, type createClient } from '@/lib/supabase/server'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import type { StreamMarks } from '@/lib/journal/streams'

type Supabase = Awaited<ReturnType<typeof createClient>>

export type JournalDayScan = {
  /** The Vault document id. */
  id: string
  /** Its stream colours from `stream_mark` (keyed by the document); absent = none yet. */
  marks?: StreamMarks
  name: string
  createdAt: string
  storagePath: string | null
  pages: number | null
  /** waiting / reading = on the PC's list; read = its text is there; failed = the PC could not; none = never queued, or not shown to this reader. */
  state: 'waiting' | 'reading' | 'read' | 'failed' | 'none'
  words: number | null
  /** Pages the PC did not read (most often a page lying on its side). */
  notRead: number[]
  /** Its text was put in the Journal as an entry. */
  inJournal: boolean
  /** A team member's scan waiting for Pem (team_inputs.sql): shown marked to its author, greyed when parked. */
  review?: 'pending' | 'parked' | 'refused' | null
}

type PageInfo = { n?: number; words?: number; failed?: string | null }

/** Scans made in the UTC window [from, to), by Paris day. Never throws: a failed read is an empty map (the stream goes on). */
export async function readScansByDay(
  supabase: Supabase,
  winFrom: string,
  winTo: string,
  reader: { userId: string; isAdmin: boolean },
): Promise<Map<string, JournalDayScan[]>> {
  const out = new Map<string, JournalDayScan[]>()
  const { data: docs, error } = await supabase
    .from('document')
    .select('id, name, created_at, storage_path, notes')
    .eq('kind', 'scan')
    .gte('created_at', winFrom)
    .lt('created_at', winTo)
    .order('created_at', { ascending: true })
    .limit(200)
  if (error || !docs?.length) return out
  const ids = docs.map((d) => String(d.id))
  // `ai_job` is admin-only by RLS; a team member reads the state of the scans the Vault already shows them (the ids
  // above came through their own rights) with the service client, after the team check.
  const { data: isTeam } = await supabase.rpc('is_team')
  const loose = (isTeam ? createServiceClient() : supabase) as unknown as { from: (t: string) => any }
  const { data: jobs } = await loose
    .from('ai_job')
    .select('target_id, status, decision, created_at, pages:result->pages')
    .eq('kind', 'scan')
    .in('target_id', ids)
    .order('created_at', { ascending: true })
    .limit(400)
  // A team member's scan has a held entry (team_inputs.sql, `document_id`); RLS hides it from the other readers, so its
  // mark is read with the same client as the jobs. Waiting or refused: only its author sees the scan (Pem decides it in
  // « À décider »); parked: Pem and its author, greyed.
  const { data: held } = await loose
    .from('journal_entry')
    .select('document_id, review, author_id')
    .in('document_id', ids)
    .is('corrects_id', null)
    .not('review', 'is', null)
  const markOf = new Map<string, { review: 'pending' | 'parked' | 'refused'; mine: boolean }>()
  for (const h of (held ?? []) as Array<{ document_id: string; review: 'pending' | 'parked' | 'refused'; author_id: string | null }>) {
    markOf.set(String(h.document_id), { review: h.review, mine: h.author_id === reader.userId })
  }
  // A scan put in the Journal is drawn as its entry (lib/journal/day-read.ts `scanDoc`): while that entry is shown to
  // this reader, its own card steps aside — one card per scan. Hidden again (admin), the card comes back.
  const { data: put } = await supabase
    .from('journal_entry')
    .select('document_id')
    .in('document_id', ids)
    .eq('provenance', 'ai')
    .is('corrects_id', null)
    .is('hidden_at', null)
  const asEntry = new Set(((put ?? []) as Array<{ document_id: string | null }>).map((p) => String(p.document_id)))
  // The latest job of each scan decides its state.
  const jobOf = new Map<string, { status: string; decision: string | null; pages: PageInfo[] | null }>()
  for (const j of (jobs ?? []) as Array<{ target_id: string; status: string; decision: string | null; pages: unknown }>) {
    jobOf.set(String(j.target_id), { status: j.status, decision: j.decision, pages: Array.isArray(j.pages) ? (j.pages as PageInfo[]) : null })
  }
  for (const d of docs) {
    const mark = markOf.get(String(d.id))
    if (mark && !mark.mine && (mark.review !== 'parked' || !reader.isAdmin)) continue
    if (asEntry.has(String(d.id))) continue
    const j = jobOf.get(String(d.id))
    const pageCount = /(\d+)\s*page/.exec(String(d.notes ?? ''))
    const state: JournalDayScan['state'] = !j ? 'none' : j.status === 'done' ? 'read' : j.status === 'failed' ? 'failed' : j.status === 'running' ? 'reading' : 'waiting'
    const scan: JournalDayScan = {
      id: String(d.id),
      name: String(d.name ?? ''),
      createdAt: String(d.created_at),
      storagePath: d.storage_path ?? null,
      pages: j?.pages?.length ?? (pageCount ? Number(pageCount[1]) : null),
      state,
      words: j?.pages ? j.pages.reduce((n, p) => n + (Number(p.words) || 0), 0) : null,
      notRead: (j?.pages ?? []).filter((p) => p.failed).map((p) => Number(p.n)),
      // Its entry is shown in its place (above); here only when that entry was hidden: not in the Journal any more.
      inJournal: false,
      review: mark?.review ?? null,
    }
    const day = calendarDayInParisFromIso(scan.createdAt)
    const list = out.get(day) ?? []
    list.push(scan)
    out.set(day, list)
  }
  return out
}
