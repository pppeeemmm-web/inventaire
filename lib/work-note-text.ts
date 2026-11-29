import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

// A work's remarks as one text, for the readers that show them in a cell or a row: reports « notes »,
// Export « notes », the selection export cards, the works compare view. The old `Oeuvres."Commentaires"`
// field is retired (supabase/sql/old_comments_retire.sql, 2026-11-18): a work's remarks are its note lines
// (`note_line`, target 'work'), standing ones only (not taken out of the Fil), oldest first, one per line.
// Same table and order as `listWorkNoteLines` (app/atelier/fil/note-lines-actions.ts); RLS decides what
// the caller sees. The weekly archive (scripts/archive-export.mjs) reads the same rule on its own.

/** Ids per query: keeps the `in (…)` list well inside the URL limit. */
const IDS_PER_QUERY = 300
/** PostgREST row cap per request. */
const PAGE = 1000

/**
 * Work id → its standing note lines joined with newlines (works without a line are absent).
 * `ids` null = every work the caller may read (paged); otherwise only those works, a few queries for a long list.
 */
export async function workNoteTexts(
  supabase: SupabaseClient,
  ids: readonly number[] | null,
): Promise<Map<number, string> | { error: string }> {
  const lines = new Map<number, string[]>()
  const readAll = async (only: number[] | null): Promise<string | null> => {
    for (let from = 0; ; from += PAGE) {
      let q = supabase
        .from('note_line')
        .select('oeuvre_id, body')
        .eq('target_kind', 'work')
        .is('discarded_at', null)
        .not('oeuvre_id', 'is', null)
      if (only) q = q.in('oeuvre_id', only)
      const { data, error } = await q
        .order('oeuvre_id', { ascending: true })
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(from, from + PAGE - 1)
      if (error) return error.message
      for (const r of (data ?? []) as { oeuvre_id: number; body: string | null }[]) {
        const body = (r.body ?? '').trim()
        if (!body) continue
        const list = lines.get(r.oeuvre_id)
        if (list) list.push(body)
        else lines.set(r.oeuvre_id, [body])
      }
      if (!data || data.length < PAGE) return null
    }
  }

  if (ids === null) {
    const err = await readAll(null)
    if (err) return { error: err }
  } else {
    const wanted = Array.from(new Set(ids.filter((id) => Number.isInteger(id) && id > 0)))
    const chunks: number[][] = []
    for (let i = 0; i < wanted.length; i += IDS_PER_QUERY) chunks.push(wanted.slice(i, i + IDS_PER_QUERY))
    for (const chunk of chunks) {
      const err = await readAll(chunk)
      if (err) return { error: err }
    }
  }

  const out = new Map<number, string>()
  lines.forEach((list, id) => out.set(id, list.join('\n')))
  return out
}
