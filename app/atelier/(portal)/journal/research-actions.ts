'use server'

// The text of one research note (docs/archive/design/2026-11-29/ResearchEntries.md): any team member reads it. The document is
// asked with the reader's own rights; the file is then read from the Vault on the server.
import { createClient } from '@/lib/supabase/server'
import { vaultR2GetText } from '@/lib/vault-r2-get'
import { RESEARCH_DAY_COLUMNS, RESEARCH_KEY_RE, RESEARCH_KIND, researchDay } from '@/lib/journal/research'

export type ResearchNote = { id: string; name: string; day: string | null; markdown: string }

export async function readResearchNote(docId: string): Promise<{ ok: true; note: ResearchNote } | { error: 'auth' | 'gone' }> {
  const supabase = await createClient()
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'auth' }
  const { data: doc } = await supabase
    .from('document')
    .select(`id, name, storage_path, ${RESEARCH_DAY_COLUMNS}`)
    .eq('id', String(docId))
    .eq('kind', RESEARCH_KIND)
    .maybeSingle()
  const key = String(doc?.storage_path ?? '')
  if (!doc || !RESEARCH_KEY_RE.test(key)) return { error: 'gone' }
  const markdown = await vaultR2GetText(key)
  if (!markdown?.trim()) return { error: 'gone' }
  return { ok: true, note: { id: String(doc.id), name: String(doc.name ?? ''), day: researchDay(doc as Parameters<typeof researchDay>[0]) || null, markdown } }
}
