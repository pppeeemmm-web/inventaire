// « Lu · <title> » on the day a book was read (Bibliothèque, docs/archive/design/2026-11-30/ReadingList.md §3.5): a read, like
// other changes — read only, no new store. The book is the Vault paper with `reading_status = 'lu'` and a firm day
// (`read_on` at day precision, not « c. »); a read held to a month, a year or a decade has no day to land on and stays on
// the book page (and in « Dates à préciser »). Never throws: a failed read is empty (the stream goes on).
import type { createClient } from '@/lib/supabase/server'
import { contactListLabel } from '@/lib/contacts/contact-display'

type Supabase = Awaited<ReturnType<typeof createClient>>

export type JournalDayReading = { id: string; title: string; author: string | null }

type Row = { id: string; name: string; read_on: string; contact_id: number | null }

async function authorNames(supabase: Supabase, ids: number[], isAdmin: boolean): Promise<Map<number, string>> {
  const out = new Map<number, string>()
  if (!ids.length) return out
  const { data } = await supabase.from('Contact').select('*').in('ContactID', ids)
  for (const c of (data ?? []) as Array<Record<string, unknown>>) {
    if (!isAdmin && c.is_private === true) continue
    out.set(Number(c.ContactID), contactListLabel(c as Parameters<typeof contactListLabel>[0], { institution: 'none', fallback: `#${c.ContactID}` }))
  }
  return out
}

/** Books read on the days `from`..`to` (inclusive, `YYYY-MM-DD`), by day. */
export async function readReadingsByDay(supabase: Supabase, from: string, to: string, isAdmin: boolean): Promise<Map<string, JournalDayReading[]>> {
  const out = new Map<string, JournalDayReading[]>()
  const { data, error } = await supabase
    .from('document')
    .select('id, name, read_on, contact_id, read_on_precision, read_on_circa')
    .eq('reading_status', 'lu')
    .gte('read_on', from)
    .lte('read_on', to)
    .eq('read_on_circa', false)
    .or('read_on_precision.is.null,read_on_precision.eq.day')
    .order('read_on', { ascending: true })
    .limit(500)
  if (error || !data?.length) return out
  const rows = data as unknown as Row[]
  const names = await authorNames(supabase, [...new Set(rows.map((r) => r.contact_id).filter((x): x is number => x != null))], isAdmin)
  for (const r of rows) {
    const day = String(r.read_on).slice(0, 10)
    const list = out.get(day) ?? []
    list.push({ id: r.id, title: r.name, author: r.contact_id != null ? names.get(r.contact_id) ?? null : null })
    out.set(day, list)
  }
  return out
}

/** Days (before `upper`, newest first, at most `n`) on which a book was read: `journal_scale` does not count them. */
export async function readingDays(supabase: Supabase, upper: string, n: number): Promise<string[]> {
  const { data, error } = await supabase
    .from('document')
    .select('read_on')
    .eq('reading_status', 'lu')
    .eq('read_on_circa', false)
    .or('read_on_precision.is.null,read_on_precision.eq.day')
    .lt('read_on', upper)
    .order('read_on', { ascending: false })
    .limit(200)
  if (error) return []
  const days: string[] = []
  for (const r of data ?? []) {
    const day = String(r.read_on).slice(0, 10)
    if (days.includes(day)) continue
    days.push(day)
    if (days.length >= n) break
  }
  return days
}
