// Research notes on the day they were written (Pem 2026-11-29: « streams of research survey done with you, if they end
// up in MDs, should be included into the hub … a very simple notification and the link to it »). Read only, no new
// store: the note is a Vault `document` of kind « recherche » (its `.md` under `research/` in the Vault bucket), filed
// from the repository by `scripts/research-file.mjs`. Design: docs/archive/design/2026-11-29/ResearchEntries.md.
import type { createClient } from '@/lib/supabase/server'
import type { StreamMarks } from '@/lib/journal/streams'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import { cleanExcerpt, ideaGlimpse } from '@/lib/ideas/glimpse'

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
  /** The ONE day the note sits on: its reading date (`read_on`), else the day it was filed (Pem 2026-12-01, Kaizen #89). */
  day: string
  /** `document.doc_date` — when the paper was published; shown on the card, never used to place it. */
  published: { date: string; precision: string | null; circa: boolean } | null
  /** Its first lines, for the line's preview (kept in `document.notes` by the filing script), import notes left out; '' = no preview. */
  excerpt: string
  /** The idea it hangs from (`document.concept_id`, « → Idée », Pem 30/11), with its title and what it is about (its glimpse, #76); null when none. */
  idea: { id: string; title: string; glimpse?: string | null } | null
}

/** The columns `researchDay` reads. */
export const RESEARCH_DAY_COLUMNS = 'read_on, read_on_precision, read_on_circa, created_at'
type DayFields = { read_on?: string | null; read_on_precision?: string | null; read_on_circa?: boolean | null; created_at?: string | null }

/**
 * The one day a research paper sits on in the Journal (Pem 2026-12-01, Kaizen #89: « only one date for that kind of
 * job, and this will be the reading date »): `read_on` when it is a plain day, else the Paris day it was filed.
 * `doc_date` (the publication date) never places it. Empty string = no usable day.
 */
export function researchDay(d: DayFields): string {
  const plain = !d.read_on_precision || d.read_on_precision === 'day'
  if (d.read_on && plain && !d.read_on_circa) return String(d.read_on)
  return calendarDayInParisFromIso(d.created_at)
}

type Row = DayFields & { id: unknown; name: unknown; doc_date: string | null; doc_date_precision?: string | null; doc_date_circa?: boolean | null; notes: unknown; concept_id: string | null }

/** Every research paper with its placing day (a few dozen rows; the day is computed here, not in SQL: Paris day). */
async function readAllResearch(supabase: Supabase): Promise<Array<Row & { day: string }>> {
  const { data, error } = await supabase
    .from('document')
    .select(`id, name, doc_date, doc_date_precision, doc_date_circa, notes, concept_id, ${RESEARCH_DAY_COLUMNS}`)
    .eq('kind', RESEARCH_KIND)
    .order('created_at', { ascending: false })
    .limit(1000)
  if (error || !data?.length) return []
  return (data as unknown as Row[]).map((r) => ({ ...r, day: researchDay(r) })).filter((r) => r.day)
}

/** Notes sitting in [fromDay, toDay], by day. Never throws: a failed read is an empty map (the stream goes on). */
export async function readResearchByDay(supabase: Supabase, fromDay: string, toDay: string): Promise<Map<string, JournalDayResearch[]>> {
  const out = new Map<string, JournalDayResearch[]>()
  const data = (await readAllResearch(supabase)).filter((r) => r.day >= fromDay && r.day <= toDay).sort((a, b) => String(a.name).localeCompare(String(b.name)))
  if (!data.length) return out
  // The ideas' titles, with the reader's own rights (an idea the reader cannot read shows no chip).
  const ideaIds = [...new Set(data.map((d) => d.concept_id).filter((x): x is string => !!x))]
  const titles = new Map<string, string>()
  const glimpses = new Map<string, string | null>()
  if (ideaIds.length) {
    const { data: ideas } = await supabase.from('concept').select('id, titre, description, notes').in('id', ideaIds)
    for (const c of ideas ?? []) {
      if (!(c.titre ?? '').trim()) continue
      titles.set(String(c.id), String(c.titre).trim())
      glimpses.set(String(c.id), ideaGlimpse(c.description, c.notes))
    }
  }
  for (const d of data) {
    const list = out.get(d.day) ?? []
    const ideaTitle = d.concept_id ? titles.get(String(d.concept_id)) : undefined
    list.push({
      id: String(d.id),
      name: String(d.name ?? ''),
      day: d.day,
      published: d.doc_date ? { date: String(d.doc_date), precision: d.doc_date_precision ?? null, circa: !!d.doc_date_circa } : null,
      // An import note (« Copy of … imported … ») is not what the paper says: it never shows as the preview (Kaizen #76).
      excerpt: cleanExcerpt(String(d.notes ?? '')),
      idea: d.concept_id && ideaTitle ? { id: String(d.concept_id), title: ideaTitle, glimpse: glimpses.get(String(d.concept_id)) ?? null } : null,
    })
    out.set(d.day, list)
  }
  return out
}

/** Days (before `upper`, newest first) that carry a research note. */
export async function researchDays(supabase: Supabase, upper: string, n: number): Promise<string[]> {
  const days = [...new Set((await readAllResearch(supabase)).map((r) => r.day).filter((d) => d < upper))].sort().reverse()
  return days.slice(0, n)
}
