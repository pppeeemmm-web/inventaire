import 'server-only'

import { logError } from '@/lib/error-reporter/server'
import type { createClient } from '@/lib/supabase/server'

type Supabase = Awaited<ReturnType<typeof createClient>>

/** A target chosen in the shared `#` / `@` picker (components/journal/LinkPicker.tsx). */
export type PickedLink = { kind: 'oeuvre' | 'concept' | 'contact'; id: number | string }

/**
 * Writes the targets picked with `#` / `@` as real links of one Journal entry (principle 13), one row each so a
 * duplicate (23505: already linked) skips only itself. Used by the doors that save typed text: a written note
 * (`createJournalEntry`) and a voice note's subject (`updateVoiceNoteDetails`, `createVoiceNote`).
 * Answers the first failure, never a silent « ok » (principle 3).
 */
export async function insertPickedLinks(
  supabase: Supabase,
  entryId: number,
  userId: string,
  links: ReadonlyArray<PickedLink> | null | undefined,
  source: string,
): Promise<string | undefined> {
  let linkError: string | undefined
  const picked = new Map<string, Record<string, unknown>>()
  for (const l of links ?? []) {
    const id = String(l?.id ?? '')
    if (l?.kind === 'oeuvre' && /^\d{1,9}$/.test(id)) picked.set(`o${id}`, { oeuvre_id: Number(id) })
    else if (l?.kind === 'contact' && /^\d{1,9}$/.test(id)) picked.set(`c${id}`, { contact_id: Number(id) })
    else if (l?.kind === 'concept' && /^[0-9a-f-]{36}$/i.test(id)) picked.set(`i${id}`, { concept_id: id })
    else linkError = 'bad_link'
  }
  const now = new Date().toISOString()
  // `contact_id` is not in the generated types until journal_step_b2.sql is live.
  const loose = supabase as unknown as { from: (t: string) => { insert: (r: unknown) => PromiseLike<{ error: { code?: string; message: string } | null }> } }
  for (const target of picked.values()) {
    const { error } = await loose
      .from('journal_entry_link')
      .insert({ entry_id: entryId, ...target, created_by: userId, proposed_by: 'pem', validated_at: now })
    if (error && error.code !== '23505') {
      linkError = error.message
      await logError('journal entry picked link failed', error, { source, metadata: { entryId } })
    }
  }
  return linkError
}

/** The picker's links as sent in a FormData field (`links`, JSON); anything else is no links. */
export function parsePickedLinks(raw: FormDataEntryValue | null): PickedLink[] {
  if (typeof raw !== 'string' || !raw.trim()) return []
  try {
    const v = JSON.parse(raw) as unknown
    return Array.isArray(v) ? (v.slice(0, 30) as PickedLink[]) : []
  // eslint-disable-next-line pem-i18n/no-silent-catch -- a field the picker did not write is no links; the text still saves
  } catch {
    return []
  }
}
