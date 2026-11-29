// Document scans on the day they were made (Pem 2026-11-29: « a scan must be mentioned in the journal stream … linked
// to opening and reading the document, even on the phone »). Read only, no new store: the scan is the Vault `document`
// (kind « scan ») the phone's Document screen filed; its text is the PC agent's reading in `ai_job` (kind 'scan',
// target_id = the document id — admin only by RLS, read for the team after the team check).
import { createServiceClient, type createClient } from '@/lib/supabase/server'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'

type Supabase = Awaited<ReturnType<typeof createClient>>

export type JournalDayScan = {
  /** The Vault document id. */
  id: string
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
}

type PageInfo = { n?: number; words?: number; failed?: string | null }

/** Scans made in the UTC window [from, to), by Paris day. Never throws: a failed read is an empty map (the stream goes on). */
export async function readScansByDay(supabase: Supabase, winFrom: string, winTo: string): Promise<Map<string, JournalDayScan[]>> {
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
  // The latest job of each scan decides its state.
  const jobOf = new Map<string, { status: string; decision: string | null; pages: PageInfo[] | null }>()
  for (const j of (jobs ?? []) as Array<{ target_id: string; status: string; decision: string | null; pages: unknown }>) {
    jobOf.set(String(j.target_id), { status: j.status, decision: j.decision, pages: Array.isArray(j.pages) ? (j.pages as PageInfo[]) : null })
  }
  for (const d of docs) {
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
      inJournal: j?.decision === 'accepted',
    }
    const day = calendarDayInParisFromIso(scan.createdAt)
    const list = out.get(day) ?? []
    list.push(scan)
    out.set(day, list)
  }
  return out
}
