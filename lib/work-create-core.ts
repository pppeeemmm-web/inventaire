import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/types/supabase.generated'
import { PEM_CONTACT_ID } from '@/lib/data'
import { logError } from '@/lib/error-reporter/server'
import { createServiceClient } from '@/lib/supabase/server'

// Single source for Oeuvres creation (new-work insert path).
// Callers: saveWork (app/atelier/works/actions.ts), session workflow, share-triage.

type OeuvreInsert = Database['public']['Tables']['Oeuvres']['Insert']

/** Origin of a work at creation (owner 2026-11-23): stated 'new' / 'found' wins; not stated → 'new', unless a year earlier than the current Paris year was typed (an old work: nothing invented). */
export function creationOrigin(stated: string | null | undefined, year: number | null | undefined, todayParisYear: number): 'new' | 'found' | null {
  const s = (stated ?? '').trim()
  if (s === 'new' || s === 'found') return s
  if (year != null && Number.isFinite(year) && year < todayParisYear) return null
  return 'new'
}

/** Column payload for a new Oeuvres row — provenance stamps are added by insertOeuvreRow. */
export type OeuvreCreateColumns = Partial<
  // The retired remarks field is never written: a note given at creation is `provenance.note` (a note line).
  Omit<OeuvreInsert, 'OeuvreID' | 'created_by' | 'edited_by' | 'edited_at' | 'Commentaires'>
>

/**
 * Compute the next OeuvreID (no DB sequence — max(OeuvreID)+1 pattern).
 * Note: race condition possible if two inserts run simultaneously; acceptable
 * for single-artist studio usage. A unique constraint on OeuvreID surfaces as
 * a Postgres error from the subsequent insert if it happens.
 * Returns { error } if the max(OeuvreID) SELECT itself fails.
 */
export async function allocateOeuvreId(
  svc: SupabaseClient,
): Promise<number | { error: string }> {
  const { data: maxRow, error } = await svc
    .from('Oeuvres')
    .select('OeuvreID')
    .order('OeuvreID', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) return { error: `OeuvreID alloc: ${error.message}` }
  return ((maxRow?.OeuvreID as number | undefined) ?? 2337) + 1
}

/**
 * Insert a new Oeuvres row with the given OeuvreID and columns, stamping
 * provenance fields (created_by, edited_by, edited_at) exactly as the
 * saveWork insert branch does.
 */
export async function insertOeuvreRow(
  svc: SupabaseClient,
  oid: number,
  columns: OeuvreCreateColumns,
  provenance: {
    actorId: string | null
    editedAt: string
    /** A note given at creation (work form, session, share sheet, an approved proposal): the work's first note line. */
    note?: string | null
  },
): Promise<{ error: string; code?: string } | { ok: true; noteError?: string }> {
  // Studio rule: the artist is the producer, so a new work is owned by the artist
  // unless the caller names another holder — ownership moves only by explicit transfer.
  // A work then lives wherever its owner is, so location follows ownership; an explicit
  // location still wins, for the case where a holder stores a work somewhere else.
  // Session and share-triage supply neither, so their works land with the artist.
  // This mirrors WorkForm, which already submits contact_id and localisation_id as the
  // same contact. Which of that contact's addresses is `place_id`.
  const contactId = columns.ContactID ?? PEM_CONTACT_ID
  const localisationId = columns.LocalisationID ?? contactId

  // The old remarks field is retired (old_comments_retire.sql, 2026-11-18): a note given at creation (work form,
  // session, share sheet, an approved proposal) becomes the work's first note line, never a column.
  const { error: insertErr } = await svc.from('Oeuvres').insert({
    OeuvreID: oid,
    ...columns,
    ContactID: contactId,
    LocalisationID: localisationId,
    created_by: provenance.actorId,
    edited_by:  provenance.actorId,
    edited_at:  provenance.editedAt,
  })

  if (insertErr) return { error: insertErr.message, code: insertErr.code }
  const body = (provenance.note ?? '').trim()
  if (body) {
    // Service client: the author is the work's actor — on an approved proposal that is the team member who wrote it,
    // not the admin calling (note_line RLS wants author = caller). Every caller is a team-checked server door.
    const { error: lineErr } = await createServiceClient()
      .from('note_line')
      .insert({ target_kind: 'work', oeuvre_id: oid, body, author_id: provenance.actorId })
    // The work exists either way; a lost note goes to the error log (System) and back to the caller as `noteError`.
    if (lineErr) {
      await logError('new work note line insert failed', lineErr, { source: 'work-create-core.insertOeuvreRow', metadata: { oid } })
      return { ok: true, noteError: lineErr.message }
    }
  }
  return { ok: true }
}
