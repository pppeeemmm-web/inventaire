import 'server-only'

import { createClient } from '@/lib/supabase/server'

/**
 * True when the moment is linked to the idea (validated, or a team member's suggestion waiting for Pem). `createJournalEntry` writes the entry first and only logs a
 * failed link, so a door that promises « written into the idea » checks it (BuildingPrinciples 3: never « ok » when
 * the link is missing).
 */
export async function momentLinkedToIdea(entryId: number, conceptId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('journal_entry_link')
    .select('id')
    .eq('entry_id', entryId)
    .eq('concept_id', conceptId)
    // Validated — or a team member's link (team_inputs.sql): the database makes it a suggestion Pem confirms with the
    // moment itself, so it is there, waiting, not missing.
    .or('validated_at.not.is.null,and(proposed_by.eq.team,rejected_at.is.null)')
    .limit(1)
  return !!data?.length
}
