'use server'

// A document scan's text in the Journal (Pem 2026-11-29: « the scanned document must carry a linking ability to an
// idea, to create an idea, to submit for review … so that I can use that text »). The PC's reading (ai_job kind
// 'scan', a SUGGESTION) is shown on the scan's card in the stream; « Mettre dans le Journal » makes it a Journal
// entry — the home that already has `#` / `@` links, ideas, reminders and search. Reading the text: any team member.
// Putting it in the Journal: admin only.
// The entry is the scan's ONE card (Kaizen, Pem 2026-11-30: « a note that the scan has been done … preview … don't show
// the whole text »; « I don't think I can correct a scan text »): tied to the scan (`document_id`), machine-read
// (`provenance 'ai'`, « non vérifié ») so « Corriger » applies, the full reading as its text, drawn folded in the
// stream with « Ouvrir le PDF » (lib/journal/day-read.ts `scanDoc`); the scan's own card steps aside while it is
// shown (lib/journal/scans.ts). No `#12` is read from the text: a heading's number is not a work Pem typed.

import crypto from 'crypto'
import { revalidatePath } from 'next/cache'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'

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

/** Its Journal entry is there and not hidden (« Mettre dans le Journal » done, and not taken back). */
async function scanShownInJournal(loose: Loose, docId: string): Promise<boolean> {
  const { data } = await loose
    .from('journal_entry')
    .select('id')
    .eq('document_id', docId)
    .eq('provenance', 'ai')
    .is('corrects_id', null)
    .is('hidden_at', null)
    .limit(1)
  return !!(data as unknown[] | null)?.length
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
  const svc = createServiceClient() as unknown as Loose
  const job = await latestReading(svc, String(docId))
  const scan = textOf(job?.result)
  if (!job || !scan) return { error: 'gone' }
  return { ok: true, scan, inJournal: await scanShownInJournal(svc, String(docId)) }
}

/** A UUID from a text (SHA-256): the same scan and the same round always give the same one-time id. */
function uuidOf(text: string): string {
  const h = crypto.createHash('sha256').update(text).digest('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${((parseInt(h[16], 16) & 0x3) | 0x8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`
}

/**
 * Put a scan's text in the Journal: one entry on the day the scan was made, tied to the scan. The reading is claimed
 * first (decision « accepted » only if still undecided); if the entry is refused the claim is taken back. Once its
 * entry is hidden, the scan may be put again (a new round). A one-time id per scan and round (`client_id`) keeps two
 * taps or two screens from writing it twice.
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
  const body = scan.markdown.trim()
  if (body.length > MAX_ENTRY) return { error: 'too_long' }

  // Its entries so far (the first text of each, not its corrections): one still shown = already in the Journal; all
  // hidden = a new round may put it again.
  const { data: earlier, error: earlierErr } = await a.loose
    .from('journal_entry')
    .select('id, hidden_at')
    .eq('document_id', id)
    .eq('provenance', 'ai')
    .is('corrects_id', null)
  if (earlierErr) return { error: 'journal', message: earlierErr.message }
  const rows = (earlier ?? []) as Array<{ id: number; hidden_at: string | null }>
  if (rows.some((r) => !r.hidden_at)) return { error: 'already' }

  // First round: the reading is claimed (undecided → accepted). A later round finds it already accepted: no claim.
  let claimedNow = false
  if (job.decision !== 'accepted') {
    const { data: claimed, error: claimErr } = await a.loose
      .from('ai_job')
      .update({ decision: 'accepted', decided_by: a.userId, decided_at: new Date().toISOString() })
      .eq('id', job.id)
      .is('decision', null)
      .select('id')
    if (claimErr) return { error: 'journal', message: claimErr.message }
    if (!claimed?.length) return { error: 'already' }
    claimedNow = true
  }

  const { data: entry, error: insErr } = await a.loose
    .from('journal_entry')
    .insert({
      kind: 'note',
      body,
      event_on: calendarDayInParisFromIso(String(doc.created_at)),
      event_precision: 'day',
      author_id: a.userId,
      provenance: 'ai',
      verification: 'unverified',
      document_id: id,
      client_id: uuidOf(`scan:${id}:after:${rows.reduce((m, r) => Math.max(m, Number(r.id)), 0)}`),
    })
    .select('id')
    .single()
  if (insErr || !entry) {
    if (claimedNow) await a.loose.from('ai_job').update({ decision: null, decided_by: null, decided_at: null }).eq('id', job.id)
    // The same round written a moment ago by another tap: already in the Journal.
    if (insErr?.code === '23505') return { error: 'already' }
    await logError('scan entry not written', insErr, { source: 'journal.scan', metadata: { docId: id } })
    return { error: 'journal', message: insErr?.message ?? 'insert' }
  }
  revalidatePath('/atelier/journal')
  return { ok: true, entryId: Number((entry as { id: number }).id) }
}
