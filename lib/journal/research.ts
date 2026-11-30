// Research notes on the day they were written (Pem 2026-11-29: « streams of research survey done with you, if they end
// up in MDs, should be included into the hub … a very simple notification and the link to it »). Read only, no new
// store: the note is a Vault `document` of kind « recherche » (its `.md` under `research/` in the Vault bucket), filed
// from the repository by `scripts/research-file.mjs`. Design: docs/design/2026-11-29/ResearchEntries.md.
import type { createClient } from '@/lib/supabase/server'
import type { StreamMarks } from '@/lib/journal/streams'

type Supabase = Awaited<ReturnType<typeof createClient>>

export const RESEARCH_KIND = 'recherche'
/** Only keys the filing script writes are ever read as a note. */
export const RESEARCH_KEY_RE = /^research\/[A-Za-z0-9._-]{1,120}\.md$/

export type JournalDayResearch = {
  /** The Vault document id. */
  id: string
  /** Its stream colours from `stream_mark` (keyed by the document); absent = « Opérations » by kind. */
  marks?: StreamMarks
  name: string
  /** The day of the note (`document.doc_date`). */
  day: string
  /** Its first lines, for the line's preview (kept in `document.notes` by the filing script). */
  excerpt: string
  /** The idea it hangs from (`document.concept_id`, « → Idée », Pem 30/11), with its title; null when none. */
  idea: { id: string; title: string } | null
}

/** Notes dated in [fromDay, toDay], by day. Never throws: a failed read is an empty map (the stream goes on). */
export async function readResearchByDay(supabase: Supabase, fromDay: string, toDay: string): Promise<Map<string, JournalDayResearch[]>> {
  const out = new Map<string, JournalDayResearch[]>()
  const { data, error } = await supabase
    .from('document')
    .select('id, name, doc_date, notes, concept_id')
    .eq('kind', RESEARCH_KIND)
    // The stream is by day: a paper dated to a month / year / decade has no day to sit on (« c. » dates, Pem §6).
    .or('doc_date_precision.is.null,doc_date_precision.eq.day')
    .gte('doc_date', fromDay)
    .lte('doc_date', toDay)
    .order('name', { ascending: true })
    .limit(200)
  if (error || !data?.length) return out
  // The ideas' titles, with the reader's own rights (an idea the reader cannot read shows no chip).
  const ideaIds = [...new Set(data.map((d) => d.concept_id).filter((x): x is string => !!x))]
  const titles = new Map<string, string>()
  if (ideaIds.length) {
    const { data: ideas } = await supabase.from('concept').select('id, titre').in('id', ideaIds)
    for (const c of ideas ?? []) if ((c.titre ?? '').trim()) titles.set(String(c.id), String(c.titre).trim())
  }
  for (const d of data) {
    const day = String(d.doc_date ?? '')
    if (!day) continue
    const list = out.get(day) ?? []
    const ideaTitle = d.concept_id ? titles.get(String(d.concept_id)) : undefined
    list.push({ id: String(d.id), name: String(d.name ?? ''), day, excerpt: String(d.notes ?? ''), idea: d.concept_id && ideaTitle ? { id: String(d.concept_id), title: ideaTitle } : null })
    out.set(day, list)
  }
  return out
}

/** Days (before `upper`, newest first) that carry a research note. */
export async function researchDays(supabase: Supabase, upper: string, n: number): Promise<string[]> {
  const { data, error } = await supabase
    .from('document')
    .select('doc_date')
    .eq('kind', RESEARCH_KIND)
    .or('doc_date_precision.is.null,doc_date_precision.eq.day')
    .lt('doc_date', upper)
    .order('doc_date', { ascending: false })
    .limit(200)
  if (error) return []
  const days: string[] = []
  for (const r of data ?? []) {
    const day = String(r.doc_date ?? '')
    if (!day || days.includes(day)) continue
    days.push(day)
    if (days.length >= n) break
  }
  return days
}
