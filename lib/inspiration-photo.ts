/**
 * Inspiration photo (R1 / R2): a photo taken on the phone that joins the day's Journal entries and can be
 * linked to a work and / or an idée. Table `inspiration_photo` comes from `supabase/sql/inspiration_photo.sql`.
 * Until the lead applies it (flag false): the Photo · doc sheet hides « Inspiration », the capture screen
 * says it is waiting and saves nothing, and the Journal reads no photos. Flip to true once the SQL is live,
 * then `npm run gen:types`. SQL applied live 2026-11-18 (flag on).
 */
export const INSPIRATION_SQL_LIVE = true

/** One inspiration photo as the Journal day shows it. */
/** A team member's input waiting for Pem (team_inputs.sql): `pending` / `refused` reach only its author; `parked` shows greyed. */
export type JournalReview = 'pending' | 'parked' | 'refused'

export type InspirationPhoto = {
  id: string
  created_at: string
  day: string
  image_key: string
  caption: string | null
  oeuvre_id: number | null
  concept_id: string | null
  conceptTitle: string | null
  author: string
  /** Who took it (auth user id): the stream's « Moi / <person> » filter (Kaizen #43). */
  authorId?: string | null
  /** Kaizen #43 slice 2: the reader took it (may lock it with its line), and it is locked (only they see it). */
  mine?: boolean
  private?: boolean
  /** Journal Step B part 2 (journal_step_b2.sql): the photo's text is a Journal entry — its id and links. */
  entryId?: number | null
  hidden?: boolean
  /** The Test stamp on its entry (journal_test_stamp.sql): the active « test » label row, if any. */
  testLabelId?: number | null
  /** Its entry waits for Pem (team input): shown marked to its author, greyed when parked. */
  review?: JournalReview | null
  /** The photo's own data (taken_at, model, lens…); the place is never here (admin-only table). */
  meta?: Record<string, unknown> | null
  works?: Array<{ id: number; title: string | null; thumb?: string | null }>
  concepts?: Array<{ id: string; title: string | null }>
  people?: Array<{ id: number; name: string }>
  /** `@name` in the text with no matching card, waiting for the studio PC's lookup (ai_job_web.sql). */
  lookups?: NameLookupChip[]
}

/** An `@name` with no card, looked up by the studio PC: `ready` once the PC answered (the proposal waits on Bureau IA). */
export type NameLookupChip = { name: string; ready: boolean }

/** Long side of the stored AVIF (like a session shot / constat photo). */
export const INSPIRATION_MAX_EDGE = 2100
