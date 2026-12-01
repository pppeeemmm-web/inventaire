import 'server-only'

// The Test stamp, written by each writing door in the same call as its entry (docs/archive/design/2026-11-29/TestStamp.md
// step 1): the label row « test » on the entry just written. The entry stays whatever happens to its stamp; the door
// says `testError` so the screen tells the truth (principle 3) and the stamp can be set by ⋯ → « Marquer comme test ».

import { logError } from '@/lib/error-reporter/server'
import { TEST_LABEL } from '@/lib/journal/labels'

type Loose = { from: (t: string) => any }

/** A form field `test` = « 1 » / « true » / « on » asks for the stamp. */
export function testAsked(v: FormDataEntryValue | boolean | null | undefined): boolean {
  if (typeof v === 'boolean') return v
  return v === '1' || v === 'true' || v === 'on'
}

/** Puts the « test » label on `entryId`. Already stamped counts as done. Answers an error code, or undefined. */
export async function stampEntryAsTest(supabase: unknown, entryId: number | null, userId: string, source: string): Promise<string | undefined> {
  if (entryId == null || !Number.isInteger(entryId) || entryId <= 0) return 'no_entry'
  const { error } = await (supabase as Loose).from('journal_entry_label').insert({ entry_id: entryId, label: TEST_LABEL, created_by: userId })
  if (!error || error.code === '23505') return undefined
  await logError('journal test stamp failed', error, { source, metadata: { entryId } })
  return String(error.message ?? 'test_stamp')
}
