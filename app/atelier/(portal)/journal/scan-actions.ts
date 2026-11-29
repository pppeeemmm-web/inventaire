'use server'

// A document scan's text in the Journal (Pem 2026-11-29: « the scanned document must carry a linking ability to an
// idea, to create an idea, to submit for review … so that I can use that text »). The PC's reading (ai_job kind
// 'scan', a SUGGESTION) is shown on the scan's card in the stream; « Mettre dans le Journal » makes it a Journal
// entry through the entry door (`createJournalEntry`) — the home that already has `#` / `@` links, ideas, ✦
// suggestions and search. Reading the text: any team member. Putting it in the Journal: admin only.

import { createClient, createServiceClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import { createJournalEntry } from './entry-actions'

/** Same cap as a Journal entry (`createJournalEntry` cuts at 20 000): a longer scan is refused, never cut unseen. */
const MAX_ENTRY = 19_500

export type ScanText = {
  title: string
  markdown: string
  pages: Array<{ n: number; words: number; failed: string | null }>
  model: string | null
}

type Loose = { from: (t: string) => any }

async function admin() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null
  const { data: isAdmin } = await supabase.rpc('is_admin')
  return isAdmin ? { supabase, loose: supabase as unknown as Loose, userId: user.id } : null
}

function textOf(result: unknown): ScanText | null {
  const r = result as { title?: unknown; markdown?: unknown; text?: unknown; pages?: unknown; model?: unknown } | null
  const markdown = typeof r?.markdown === 'string' && r.markdown.trim() ? r.markdown : typeof r?.text === 'string' ? r.text : ''
  if (!markdown.trim()) return null
  const pages = (Array.isArray(r?.pages) ? r.pages : []).map((p: { n?: unknown; words?: unknown; failed?: unknown }) => ({
    n: Number(p?.n) || 0,
    words: Number(p?.words) || 0,
    failed: typeof p?.failed === 'string' ? p.failed : null,
  }))
  return { title: typeof r?.title === 'string' ? r.title : '', markdown, pages, model: typeof r?.model === 'string' ? r.model : null }
}

/** The latest finished reading of one scan. */
async function latestReading(loose: Loose, docId: string) {
  const { data, error } = await loose
    .from('ai_job')
    .select('id, result, decision')
    .eq('kind', 'scan')
    .eq('target_id', docId)
    .eq('status', 'done')
    .order('done_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) await logError('scan reading not read', error, { source: 'journal.scan', metadata: { docId } })
  return (data ?? null) as { id: number; result: unknown; decision: string | null } | null
}

/** The text the PC read from one scan, for its card in the stream. */
export async function readScanText(docId: string): Promise<{ ok: true; scan: ScanText; inJournal: boolean } | { error: 'auth' | 'gone' }> {
  // Any team member reads the text of a scan the Vault shows them: the document is asked with their own rights,
  // then the reading (admin-only by RLS) with the service client.
  const supabase = await createClient()
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'auth' }
  const { data: doc } = await supabase.from('document').select('id').eq('id', String(docId)).eq('kind', 'scan').maybeSingle()
  if (!doc) return { error: 'gone' }
  const job = await latestReading(createServiceClient() as unknown as Loose, String(docId))
  const scan = textOf(job?.result)
  if (!job || !scan) return { error: 'gone' }
  return { ok: true, scan, inJournal: job.decision === 'accepted' }
}

/**
 * Put a scan's text in the Journal: one entry on the day the scan was made, with the name of the scan as its last
 * line. The reading is claimed first (decision « accepted » only if still undecided), so two taps or two screens
 * never write it twice; if the entry is refused the claim is taken back.
 */
export async function putScanInJournal(docId: string): Promise<{ ok: true; entryId: number } | { error: 'auth' | 'gone' | 'already' | 'too_long' | 'journal'; message?: string }> {
  const a = await admin()
  if (!a) return { error: 'auth' }
  const id = String(docId)
  const [{ data: doc }, job] = await Promise.all([
    a.supabase.from('document').select('id, name, created_at').eq('id', id).eq('kind', 'scan').maybeSingle(),
    latestReading(a.loose, id),
  ])
  const scan = textOf(job?.result)
  if (!doc || !job || !scan) return { error: 'gone' }
  if (job.decision === 'accepted') return { error: 'already' }
  const body = `${scan.markdown.trim()}\n\n📄 Scan : « ${String(doc.name ?? '').trim() || '—'} »`
  if (body.length > MAX_ENTRY) return { error: 'too_long' }

  const { data: claimed, error: claimErr } = await a.loose
    .from('ai_job')
    .update({ decision: 'accepted', decided_by: a.userId, decided_at: new Date().toISOString() })
    .eq('id', job.id)
    .is('decision', null)
    .select('id')
  if (claimErr) return { error: 'journal', message: claimErr.message }
  if (!claimed?.length) return { error: 'already' }

  const res = await createJournalEntry({ day: calendarDayInParisFromIso(String(doc.created_at)), kind: 'note', body })
  if ('error' in res) {
    await a.loose.from('ai_job').update({ decision: null, decided_by: null, decided_at: null }).eq('id', job.id)
    return { error: 'journal', message: res.error }
  }
  return { ok: true, entryId: res.id }
}
