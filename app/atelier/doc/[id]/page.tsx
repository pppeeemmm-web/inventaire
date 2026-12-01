import { ResearchNotePage } from '@/components/journal/ResearchNotePage'
import { readResearchNote } from '@/app/atelier/(portal)/journal/research-actions'

// One research note, alone on its page (docs/archive/design/2026-11-29/ResearchEntries.md). Team only: the read door checks.
type Props = { params: Promise<{ id: string }> }

export default async function ResearchDocPage({ params }: Props) {
  const { id } = await params
  const res = /^[0-9a-f-]{36}$/i.test(id) ? await readResearchNote(id) : { error: 'gone' as const }
  return <ResearchNotePage note={'error' in res ? null : res.note} />
}
