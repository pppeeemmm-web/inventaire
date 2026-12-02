'use server'

// Journal entries — build step 1 (owner GO 2026-11-12, docs/archive/JOURNAL_PROPOSAL.md).
// Rules live in the DB (supabase/sql/journal_entry.sql): team only, append only, never deleted,
// hide = admin. Works are linked from `#1234` in the text (same as Kaizen).

import { worksMentioned } from '@/lib/journal/works-mentioned'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { r2CopyObject, r2DeleteObject } from '@/lib/r2-s3-object'
import { markStorageObject, recordStorageObject } from '@/lib/storage-object-ledger'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import { INSPIRATION_SQL_LIVE, type InspirationPhoto, type JournalReview } from '@/lib/inspiration-photo'
import { plantedFromLink } from '@/lib/ideas/planted'
import { latestCorrections } from '@/lib/journal-corrections'
import { readJournalDays } from '@/lib/journal/day-read'
import { isPlaceholderText } from '@/lib/journal/nothing-heard'
import type { ChangeAuthor } from '@/lib/journal/authors'
import type { JournalDayScan } from '@/lib/journal/scans'
import type { JournalDayReading } from '@/lib/journal/readings'
import type { JournalDayResearch } from '@/lib/journal/research'
import { insertPickedLinks, type PickedLink } from '@/lib/journal/picked-links'
import type { NameLookupChip } from '@/lib/inspiration-photo'
import { stampEntryAsTest } from '@/lib/journal/test-stamp'
import type { StreamMarks } from '@/lib/journal/streams'

export type JournalEntryKind = 'spark' | 'trigger' | 'reflection' | 'note'
const KINDS: readonly JournalEntryKind[] = ['spark', 'trigger', 'reflection', 'note']
const PRECISIONS = ['day', 'month', 'year'] as const
const MAX_BODY = 20_000

export type JournalDayEntry = {
  id: number
  /** Its stream colours from `stream_mark` (a voice line's are its voice note's); absent = its colour by kind. */
  marks?: StreamMarks
  created_at: string
  event_on: string
  event_precision: string
  /** « c. » on the entry's day (moves with it, journal_move_entry). */
  event_circa?: boolean
  kind: string
  body: string
  provenance: string
  verification: string
  visibility: string
  /** A team member's input waiting for Pem (team_inputs.sql): seen marked by its author; `parked` greyed. */
  review?: JournalReview | null
  /** Corrected (« Corriger »): `body` is the latest correction, this is the text as first written. */
  original: string | null
  /** A scan put in the Journal (`document_id`, provenance 'ai'): this entry is the scan's one card, drawn folded with
   *  « Ouvrir » — its pages, or its file (Kaizen, Pem 2026-11-30; ScanAvif.scope.md). */
  scanDoc?: { id: string; name: string; storagePath: string | null } | null
  /** The row whose text is shown (the latest correction, else the entry): « Le texte est juste » checks it. */
  textId?: number
  /** The PC's transcript kept beside a person's words (hidden correction, engine « … → proposition »), not yet decided. */
  pcProposal?: { id: number; body: string } | null
  /** The PC wrote on this entry (a transcript, nothing heard, or a hidden proposal): its author can no longer delete the note alone. */
  pcTouched?: boolean
  author: string
  /** Who wrote it (auth user id): the stream's « Moi / <person> » filter (Kaizen #43). */
  authorId?: string | null
  /** Pem has decided on it (accepted / parked / refused): it went to him and stays shared — no lock (#43). */
  decided?: boolean
  mine: boolean
  hidden: boolean
  /** Transcript of a voice note (scripts/transcribe/voice_batch.py): its audio + the engine that wrote it. */
  voiceNoteId: string | null
  audioKey: string | null
  engine: string | null
  /** A voice note's words as the phone heard them live (shown beside the PC transcript when correcting). */
  liveWords?: string | null
  /** The voice note's own links (work / idea / project / constat), when RLS lets this user read the note. */
  voiceLinks: VoiceNoteLinks | null
  works: Array<{ id: number; title: string | null; thumb?: string | null }>
  /** `glimpse` / `cover`: what the idea is about and its work's cover (lib/ideas/glimpse.ts, Kaizen #68). */
  concepts: Array<{ id: string; title: string | null; glimpse?: string | null; cover?: string | null }>
  /** People named with `@` (journal_step_b2.sql); a « Privé » contact is left out for the team (RLS). */
  people?: Array<{ id: number; name: string }>
  /** Bibliothèque books named with `#` (a document link): chip « 📖 title · author », opens the book page. */
  books?: Array<{ id: string; title: string; author: string | null }>
  /** `@name` written with no matching card, looked up by the studio PC and not yet decided on Bureau IA (ai_job_web.sql).
   *  `ready`: the PC has answered, the proposal waits for Pem on Bureau IA. */
  lookups?: NameLookupChip[]
  /** Labels beside the entry (journal_step_b.sql); empty until that SQL is live. */
  labels?: Array<{ id: number; label: string }>
  /** The open « À faire » reminder on this line (⏰ chip; reminders_todo.sql), null when none. */
  reminder?: { id: number; due: string | null; forUserId: string | null; forMe: boolean; byMe?: boolean; forName: string | null } | null
  /** Its reminder is done and none is open: the card folds to one line (Kaizen #75). */
  reminderDone?: boolean
  /** This entry is a suite of an earlier one (« suite de … »). */
  suiteOf?: { id: number; day: string; snippet: string } | null
  /** Later entries written as suites of this one, each with its own day and its own `#` / `@` chips (as a line's). */
  suites?: Array<{ id: number; day: string; created_at: string; body: string } & Partial<Pick<JournalDayEntry, 'works' | 'concepts' | 'people' | 'books' | 'lookups'>>>
  /** AI link proposals (✦), not yet validated or rejected (supabase/sql/journal_entry_nodes.sql). */
  /** `contactId`: a person the PC found by name (journal_name_links.sql, Kaizen #69); Pem only (the read gives the team none). */
  proposals: Array<{ linkId: number; workId: number | null; conceptId: string | null; contactId?: number | null; title: string | null; thumb: string | null; glimpse?: string | null }>
}

/** Where a voice note is linked (`voice_note` columns; set by « Relier » on the Journal entry). */
export type VoiceNoteLinks = {
  subject: string | null
  oeuvre_id: number | null
  concept_id: string | null
  process_id: string | null
  condition_report_id: number | null
}

/** `by`: who changed the work that day, first change first (empty = not recorded, before oeuvre_version_author.sql). */
export type JournalDayChange = { oeuvre_id: number; title: string | null; fields: string[]; by?: ChangeAuthor[] }
/**
 * An idea's own change that day (Idées 2026-11-23, `concept_change`): planted, stage moved, text reworked, renamed,
 * grafted. One line per idea and kind of change per day (`count` saves of the text that day, the last stage).
 */
export type JournalDayIdeaChange = {
  key: string
  at: string
  conceptId: string
  title: string | null
  what: 'planted' | 'stage' | 'title' | 'text' | 'parent' | 'theme'
  to: string | null
  count: number
  by: string | null
  /** Every change of this kind that day, oldest first: time, its own new value, author's name (null when unknown), the reader's own. */
  changes?: Array<{ at: string; to?: string | null; by: string | null; mine: boolean }>
}
/**
 * A voice note recorded that day (RLS: own notes, or all for admin). A voice note is a Journal entry
 * spoken instead of written (R1): once the PC transcript exists it shows as that entry (`hasEntry`);
 * until then it shows on its own in the day's entries. The links are what Notes triage used to set.
 */
export type JournalDayVoice = {
  id: string
  /** The idea it is linked to through « Relier » (`concept_id`), as a chip (Kaizen #82); absent when the reader cannot read it. */
  idea?: { id: string; title: string | null; glimpse?: string | null; cover?: string | null } | null
  subject: string | null
  created_at: string
  oeuvre_id: number | null
  concept_id: string | null
  process_id: string | null
  condition_report_id: number | null
  /** Live words / typed text saved with the audio (not the PC transcript). */
  transcript: string | null
  audioKey: string | null
  duration_ms: number | null
  author: string
  /** Who wrote it (auth user id): the stream's « Moi / <person> » filter (Kaizen #43). */
  authorId?: string | null
  mine: boolean
  /** A Journal entry (the PC transcript) already carries this note. */
  hasEntry: boolean
  /** Its stream colours from `stream_mark`; absent = none yet. */
  marks?: StreamMarks
}
/** Kaizen → Création item created that day — read from `kaizen_item`, never copied (owner 2026-11-12). */
export type JournalDayCreation = {
  id: number
  created_at: string
  title: string | null
  body: string
  author: string
  /** Who wrote it (auth user id): the stream's « Moi / <person> » filter (Kaizen #43). */
  authorId?: string | null
  done: boolean
  works: number[]
}

/** A remark on a work or an idea (`note_line`) written that day — read from its home, never copied (Journal design 2026-11-22 §1). */
export type JournalDayRemark = {
  id: number
  created_at: string
  body: string
  imageKey: string | null
  oeuvreId: number | null
  workTitle: string | null
  workThumb: string | null
  conceptId: string | null
  conceptTitle: string | null
  author: string
  /** Who wrote it (auth user id): the stream's « Moi / <person> » filter (Kaizen #43). */
  authorId?: string | null
  /** The same note written on several works at once (Inventory batch « note », one line per work in the same
   *  instant): shown once, with every work it went to. Absent for a single remark. */
  batchWorks?: Array<{ id: number; title: string | null; thumb: string | null }>
}

/** A touch (`moment`, day precision, not replaced) that happened that day — read from its home, never copied (People.md §4). */
export type JournalDayMoment = {
  id: number
  kind: string
  /** The day it happened (moments shown on a day page are held to the day) and its « c. » (a guess). */
  on?: string
  circa?: boolean
  summary: string | null
  people: Array<{ id: number; name: string }>
  /** `origin` = the work's « nouvelle / retrouvée » (read from the work, shown on « Œuvres ajoutées »). */
  works: Array<{ id: number; title: string | null; thumb: string | null; origin?: 'new' | 'found' | null }>
}

export type JournalDayExtras = {
  isAdmin: boolean
  /** Touches of the day (people, works); absent on older callers. */
  moments?: JournalDayMoment[]
  /** Document scans made that day (lib/journal/scans.ts); absent on older callers. */
  scans?: JournalDayScan[]
  /** Books read that day (« Lu · title », lib/journal/readings.ts); absent on older callers. */
  readings?: JournalDayReading[]
  /** Research notes dated that day (lib/journal/research.ts); absent on older callers. */
  research?: JournalDayResearch[]
  /** Remarks on works / ideas written that day (empty when entries are not read). */
  remarks: JournalDayRemark[]
  entries: JournalDayEntry[]
  changes: JournalDayChange[]
  /** Ideas planted / moved / reworked that day (empty until read; absent on older callers). */
  ideaChanges?: JournalDayIdeaChange[]
  /** « À faire » reminders ticked that day (« ✓ Fait » lines); absent on older callers. */
  todoDone?: Array<{ key: string; at: string; text: string; entryId: number | null }>
  /** Works changed that day, all of them (`changes` details at most 100 of them; admin only by RLS). */
  changedWorks?: number
  voices: JournalDayVoice[]
  creation: JournalDayCreation[]
  /** Concepts (Recherche) the entry form can link to. */
  conceptOptions: Array<{ id: string; title: string; glimpse?: string | null }>
  /** Inspiration photos of the day (R1 / R2); empty until supabase/sql/inspiration_photo.sql is live. */
  inspirations: InspirationPhoto[]
}

/** One row per Paris day that has an entry, a Création item, a voice note or an inspiration photo (index of the journal). */
export type JournalSourceDay = {
  day: string
  entries: number
  creation: number
  voices: number
  /** Inspiration photos placed on that day (a day holding only a photo is listed too, Pem 2026-11-21). */
  photos: number
  /** Open ✦ AI link suggestions on that day's entries (shown to admins, who decide them). */
  proposals: number
}

type Err = { error: string }

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/


/**
 * `opts.folds: false` skips the two fold reads (work versions, Création) — « Aujourd'hui » on the phone
 * loads them only when a fold opens (`getJournalDayFolds`). `opts.entries: false` skips the entries and
 * what only they use (voice notes, concept options: returned empty).
 * Reads run in three waves of parallel calls (user + admin flag; the day's rows; what those rows point to)
 * instead of up to eight calls one after another: each call is a round trip from the server to Supabase
 * (about 0.2 s in production, R2 speed notes), so the count of waves sets the time.
 */
export async function getJournalDayExtras(
  day: string,
  opts: { folds?: boolean; entries?: boolean } = {},
): Promise<JournalDayExtras | Err> {
  if (!DAY_RE.test(day)) return { error: 'day' }
  const supabase = await createClient()
  // The admin flag is read with the same session as the user (false when signed out); a missing user
  // still stops here before any data is read.
  const [
    {
      data: { user },
    },
    { data: adminFlag },
  ] = await Promise.all([supabase.auth.getUser(), supabase.rpc('is_admin')])
  if (!user) return { error: 'auth' }
  // One day = a run of one day: the same read as the stream (lib/journal/day-read.ts).
  const res = await readJournalDays(supabase, { userId: user.id, isAdmin: adminFlag === true }, day, day, opts)
  if ('error' in res) return res
  return res.get(day) as JournalDayExtras
}

/** The two folds of a day (« Attributs d'œuvres modifiés », « Création (Kaizen) »), read when one opens on « Aujourd'hui ». */
export async function getJournalDayFolds(
  day: string,
): Promise<{ isAdmin: boolean; changes: JournalDayChange[]; creation: JournalDayCreation[] } | Err> {
  const res = await getJournalDayExtras(day, { entries: false })
  if ('error' in res) return res
  return { isAdmin: res.isAdmin, changes: res.changes, creation: res.creation }
}

/** Days that have journal entries, Création items, voice notes or inspiration photos (Paris day), newest first. */
export async function listJournalSourceDays(): Promise<JournalSourceDay[]> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []
  const [entriesRes, creationRes, voicesRes, proposalsRes, photosRes] = await Promise.all([
    supabase.from('journal_entry').select('id, event_on, hidden_at, corrects_id, photo_id, voice_note_id, review, author_id, document_id' as never).limit(5000),
    supabase.from('kaizen_item').select('created_at').eq('section', 'creation').limit(5000),
    supabase.from('voice_note').select('id, created_at').limit(5000),
    supabase
      .from('journal_entry_link')
      .select('entry_id')
      .eq('proposed_by', 'ai')
      .is('validated_at', null)
      .is('rejected_at', null)
      .limit(5000),
    INSPIRATION_SQL_LIVE
      ? supabase.from('inspiration_photo').select('id, day').is('hidden_at' as never, null).limit(5000)
      : Promise.resolve({ data: [] as Array<{ id: string; day: string }> }),
  ])
  const byDay = new Map<string, JournalSourceDay>()
  const bump = (day: string, key: 'entries' | 'creation' | 'voices' | 'proposals' | 'photos') => {
    if (!DAY_RE.test(day)) return
    const row = byDay.get(day) ?? { day, entries: 0, creation: 0, voices: 0, proposals: 0, photos: 0 }
    row[key] += 1
    byDay.set(day, row)
  }
  const dayByEntry = new Map<number, string>()
  type SourceEntry = { id: number; event_on: string; hidden_at: string | null; corrects_id: number | null; photo_id?: string | null; voice_note_id?: string | null; review?: string | null; author_id?: string | null; document_id?: string | null }
  const sourceEntries = (entriesRes.data ?? []) as unknown as SourceEntry[]
  // A team input waiting or refused (team_inputs.sql) is on its day only for its author (RLS already hides it from the
  // others; Pem sees it in « À décider »): its photo and voice note are not counted either — the day read's rule.
  const heldFromMe = (e: SourceEntry) => (e.review === 'pending' || e.review === 'refused') && e.author_id !== user.id
  const heldPhotos = new Set(sourceEntries.filter((e) => e.photo_id && heldFromMe(e)).map((e) => String(e.photo_id)))
  const heldVoices = new Set(sourceEntries.filter((e) => e.voice_note_id && heldFromMe(e)).map((e) => String(e.voice_note_id)))
  for (const e of sourceEntries) {
    // A photo's text is counted as the photo, not as an entry; a team scan's stand-in entry is the scan's card (the day
    // read draws no card for it).
    if (e.hidden_at || e.corrects_id != null || e.photo_id != null || e.document_id != null || heldFromMe(e)) continue
    dayByEntry.set(Number(e.id), e.event_on)
    bump(e.event_on, 'entries')
  }
  for (const l of proposalsRes.data ?? []) {
    const day = dayByEntry.get(Number(l.entry_id))
    if (day) bump(day, 'proposals')
  }
  for (const k of creationRes.data ?? []) bump(calendarDayInParisFromIso(k.created_at), 'creation')
  for (const v of (voicesRes.data ?? []) as Array<{ id: string; created_at: string }>) if (!heldVoices.has(v.id)) bump(calendarDayInParisFromIso(v.created_at), 'voices')
  for (const p of (photosRes.data ?? []) as Array<{ id: string; day: string }>) if (!heldPhotos.has(p.id)) bump(String(p.day), 'photos')
  return [...byDay.values()].sort((a, b) => b.day.localeCompare(a.day))
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** `journal_entry.client_id` not there yet (phone_outbox.sql not applied): PostgREST schema cache or Postgres itself. */
function missingClientIdColumn(e: { code?: string; message?: string }): boolean {
  return e.code === 'PGRST204' || e.code === '42703' || /client_id/.test(e.message ?? '') && /column|schema cache/i.test(e.message ?? '')
}

export async function createJournalEntry(input: {
  day: string
  kind: string
  body: string
  precision?: string
  /** Dictated in the browser (Web Speech): provenance voice, unverified until checked. */
  dictated?: boolean
  /** Concepts (Recherche) picked in the form. */
  conceptIds?: string[]
  /** Targets picked with `#` / `@` (one shared picker, principle 13): each becomes a link row on the entry. */
  links?: Array<{ kind: 'oeuvre' | 'concept' | 'contact' | 'name' | 'document'; id: number | string }>
  /** One-time id made by the phone (outbox, lib/mobile/capture-queue.ts): a resend finds the entry already there. */
  clientId?: string
  /** The Test stamp (TestStamp.md): the entry gets the « test » label in the same call. */
  test?: boolean
  /** false = no link rows read from `#12` in the text. A dropped Markdown file (Kaizen #65): its headings (`# 2025`,
   *  `## 1.`) are not work numbers Pem typed. Default true, as for every typed line. */
  mentions?: boolean
}): Promise<{ ok: true; id: number; linkError?: string; testError?: string; already?: true } | Err> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }

  if (!DAY_RE.test(input.day)) return { error: 'day' }
  const kind = KINDS.find((k) => k === input.kind)
  if (!kind) return { error: 'kind' }
  const body = input.body.trim().slice(0, MAX_BODY)
  if (!body) return { error: 'empty' }
  const precision = PRECISIONS.find((p) => p === input.precision) ?? 'day'
  // A partial date is stored as the first day of its period.
  const eventOn =
    precision === 'year' ? `${input.day.slice(0, 4)}-01-01` : precision === 'month' ? `${input.day.slice(0, 7)}-01` : input.day

  // The phone's one-time id (supabase/sql/phone_outbox.sql, `journal_entry.client_id`): a resend after a lost answer
  // answers `already` with the entry it wrote the first time — never a second entry, never its links twice.
  // Until that SQL is live the column is missing: the entry is written without it (no guard, as before).
  const clientId = input.clientId && UUID_RE.test(input.clientId) ? input.clientId.toLowerCase() : null
  const loose = supabase as unknown as { from: (t: string) => any }
  let withClientId = !!clientId
  if (clientId) {
    const { data: already, error: lookErr } = await loose.from('journal_entry').select('id').eq('client_id', clientId).maybeSingle()
    if (lookErr && missingClientIdColumn(lookErr)) withClientId = false
    else if (already) return { ok: true, id: Number((already as { id: number }).id), already: true }
  }
  const row = {
    kind,
    body,
    event_on: eventOn,
    event_precision: precision,
    author_id: user.id,
    provenance: input.dictated ? 'voice' : 'typed',
    verification: input.dictated ? 'unverified' : 'verified',
  }
  const insertRow = (r: Record<string, unknown>) => loose.from('journal_entry').insert(r).select('id').single() as Promise<{ data: { id: number } | null; error: { code?: string; message: string } | null }>
  let { data, error } = await insertRow(withClientId ? { ...row, client_id: clientId } : row)
  if (error && withClientId && missingClientIdColumn(error)) ({ data, error } = await insertRow(row))
  // Two sends of the same one-time id at once: the other one wrote it (RLS may hide it from the lookup) — not an error.
  if (error && clientId && error.code === '23505') {
    const { data: other } = await loose.from('journal_entry').select('id').eq('client_id', clientId).maybeSingle()
    const otherId = Number((other as { id: number } | null)?.id)
    // Written by the other send, but not readable here: say « already », never an id that is not there.
    return Number.isInteger(otherId) && otherId > 0 ? { ok: true, id: otherId, already: true } : { error: 'already' }
  }
  if (error || !data) return { error: error?.message ?? 'insert' }

  const works = input.mentions === false ? [] : await worksMentioned(supabase, body)
  const conceptIds = [...new Set((input.conceptIds ?? []).filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 20)
  const now = new Date().toISOString()
  const linkRows = [
    ...works.map((oeuvre_id) => ({ entry_id: data.id, oeuvre_id, created_by: user.id, proposed_by: 'pem', validated_at: now })),
    ...conceptIds.map((concept_id) => ({ entry_id: data.id, concept_id, created_by: user.id, proposed_by: 'pem', validated_at: now })),
  ]
  if (linkRows.length) {
    const { error: linkErr } = await supabase.from('journal_entry_link').insert(linkRows)
    if (linkErr) await logError('journal entry links failed', linkErr, { source: 'journal.createJournalEntry', metadata: { id: data.id } })
  }
  // Picked targets (`#` / `@`), shared with the voice note's subject: lib/journal/picked-links.ts.
  const linkError = await insertPickedLinks(supabase, data.id, user.id, input.links, 'journal.createJournalEntry', { documents: true })
  const testError = input.test ? await stampEntryAsTest(supabase, data.id, user.id, 'journal.createJournalEntry') : undefined
  revalidatePath('/atelier/journal')
  return { ok: true, id: data.id, ...(linkError ? { linkError } : {}), ...(testError ? { testError } : {}) }
}

/** Admin only (RLS: link update = admin). Validate = the proposal becomes a link; reject = kept, marked rejected. */
/** A concept shown in place in the Journal (✦ suggestion preview, Pem 2026-11-18: « preview rather than leave the journal »). */
export type ConceptPreview = { id: string; titre: string; description: string | null; notes: string | null; medium: string | null; statut: string; maturity: string }

export async function fetchConceptPreview(id: string): Promise<ConceptPreview | Err> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data, error } = await supabase
    .from('concept')
    .select('id, titre, description, notes, medium, statut, maturity')
    .eq('id', id)
    .maybeSingle()
  if (error) {
    await logError('journal: concept preview', error)
    return { error: error.message }
  }
  if (!data) return { error: 'not_found' }
  return data as ConceptPreview
}

export type RatedLink = { ok: true; id: number; rating: number; state: 'fact' | 'refused' }

/**
 * Pem rates a proposal of the PC (✦) or of the team, 0–5, one tap (PLAN step 4, PRINCIPLES G3; supabase/sql/rating.sql):
 * 0 = no (refused, kept, never shown again), 1–5 = a link at that weight. One door in the database
 * (`journal_link_rate`): admin only, never a link on a note still waiting for review (a 0 is allowed there), never his
 * own typed link. Answers the one link that changed — the screen moves it, no page is fetched again (principle 6) — or
 * the refusal in words: 'admin_only' | 'not_found' | 'own_link' | 'entry_waiting' | 'unchanged' | 'rating'.
 */
export async function rateJournalLink(linkId: number, rating: number): Promise<RatedLink | Err> {
  if (!Number.isInteger(linkId) || linkId <= 0) return { error: 'not_found' }
  if (!Number.isInteger(rating) || rating < 0 || rating > 5) return { error: 'rating' }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  // Not in the generated types until `gen:types` runs after the SQL is live.
  const { data, error } = await supabase.rpc('journal_link_rate' as never, { p_link: linkId, p_rating: rating } as never)
  if (error) {
    await logError('journal_link_rate failed', error, { source: 'journal.rateJournalLink', metadata: { linkId, rating } })
    return { error: error.message }
  }
  const res = data as { refused?: string; id?: number; rating?: number; state?: string } | null
  if (!res || res.refused) return { error: res?.refused ?? 'not_found' }
  return { ok: true, id: Number(res.id), rating: Number(res.rating), state: res.state === 'refused' ? 'refused' : 'fact' }
}

/**
 * Pem decides on a team member's input (team_inputs.sql, design 2026-11-29 TeamInputs.md): accept = it joins the
 * stream for the whole team; park = « I don't know yet », greyed for Pem and its author; refuse = out of the stream,
 * kept (the Journal never deletes), can still be accepted later. Admin only (DB guard `journal_admin_only`).
 * Answers the mark now on the entry, or a refusal — never « ok » when nothing changed (principle 3).
 */
export async function decideTeamInput(
  entryId: number,
  decision: 'accept' | 'park' | 'refuse',
): Promise<{ ok: true; review: 'parked' | 'refused' | null; linkError?: string } | Err> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  if (!Number.isInteger(entryId) || entryId <= 0) return { error: 'not_found' }
  const review = decision === 'accept' ? null : decision === 'park' ? 'parked' : decision === 'refuse' ? 'refused' : undefined
  if (review === undefined) return { error: 'decision' }
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (isAdmin !== true) return { error: 'admin_only' }
  const loose = supabase as unknown as { from: (t: string) => any }
  // The same decision twice changes nothing: say « unchanged », never « ok » (principle 3).
  const { data: before } = await loose.from('journal_entry').select('review, corrects_id').eq('id', entryId).maybeSingle()
  const was = before as { review: string | null; corrects_id: number | null } | null
  if (!was || was.corrects_id != null) return { error: 'not_found' }
  if (was.review === review) return { error: 'unchanged' }
  const { data, error } = await loose
    .from('journal_entry')
    .update({ review, reviewed_at: new Date().toISOString(), reviewed_by: user.id })
    .eq('id', entryId)
    .is('corrects_id', null)
    .not('review', 'is', null)
    .select('id, review, author_id')
  if (error) {
    await logError('team input decision failed', error, { source: 'journal.decideTeamInput', metadata: { entryId, decision } })
    return { error: error.message.includes('journal_admin_only') ? 'admin_only' : error.message }
  }
  // Decided by someone else meanwhile (accepted already): nothing changed here.
  if (!data?.length) return { error: 'unchanged' }
  // Accepted: the author's own links come with it (Pem 2026-11-29, « cascading »): « this note continues that one »
  // (suite / cite) when that note is itself in the stream, and the link to the idea planted from this very moment
  // (team_inputs_ideas.sql: the idea then shows to the team). Links to a work, another idea or a person stay suggestions
  // Pem confirms one by one. Not one transaction with the decision (that needs SQL): a link that did not follow is said.
  let cascadeError: string | undefined
  if (review === null) {
    const now = new Date().toISOString()
    const author = (data[0] as { author_id: string | null }).author_id
    const { data: open, error: openErr } = await loose
      .from('journal_entry_link')
      .select('id, target_entry_id, concept_id, document_id, created_at')
      .eq('entry_id', entryId)
      .eq('proposed_by', 'team')
      .is('validated_at', null)
      .is('rejected_at', null)
    if (openErr) cascadeError = openErr.message
    type OpenLink = { id: number; target_entry_id: number | null; concept_id: string | null; document_id: string | null; created_at: string }
    const links = (open ?? []) as OpenLink[]
    const targetIds = [...new Set(links.map((l) => l.target_entry_id).filter((x): x is number => x != null))]
    const ideaIds = [...new Set(links.map((l) => l.concept_id).filter((x): x is string => !!x))]
    const [targets, ideas] = await Promise.all([
      targetIds.length ? loose.from('journal_entry').select('id, review').in('id', targetIds) : Promise.resolve({ data: [] }),
      ideaIds.length ? loose.from('concept').select('id, created_by, created_at').in('id', ideaIds) : Promise.resolve({ data: [] }),
    ])
    // A suite / cite follows only to a note in the stream (accepted, or Pem's): never to one waiting, parked or refused.
    const inStream = new Set(((targets.data ?? []) as Array<{ id: number; review: string | null }>).filter((t) => t.review == null).map((t) => t.id))
    const ideaOf = new Map(((ideas.data ?? []) as Array<{ id: string; created_by: string | null; created_at: string }>).map((c) => [c.id, c]))
    // A book the author linked (« 📖 Livre ») follows too: it is their own link to their own line (Bibliothèque).
    const follow = links
      .filter((l) => l.document_id != null || (l.target_entry_id != null && inStream.has(l.target_entry_id)) || (l.concept_id != null && plantedFromLink(l, ideaOf.get(l.concept_id), author)))
      .map((l) => l.id)
    if (follow.length) {
      const { data: done, error: linkErr } = await loose.from('journal_entry_link').update({ validated_at: now }).in('id', follow).is('validated_at', null).select('id')
      if (linkErr) cascadeError = linkErr.message
      else if ((done ?? []).length !== follow.length) cascadeError = 'links_partly'
    }
    if (cascadeError) await logError('team input: own links not confirmed', new Error(cascadeError), { source: 'journal.decideTeamInput', metadata: { entryId } })
  }
  revalidatePath('/atelier/journal')
  revalidatePath('/hub')
  // The input is accepted either way; a link that did not follow is said, not hidden (it stays to confirm in the Fil).
  return { ok: true, review: (data[0] as { review: 'parked' | 'refused' | null }).review, ...(cascadeError ? { linkError: cascadeError } : {}) }
}

/**
 * Admin only. Never deletes: the entry is hidden from the team. One door in the database
 * (`set_journal_entry_hidden`, journal_hide.sql): the entry and its corrections (search, Notes and the archive read them
 * on their own) are written in one step, all or nothing. Hiding skips a correction already hidden (a discarded one, a PC
 * proposal, a voice-note delete's); un-hiding restores only the corrections carrying the entry's own hide stamp — never
 * one hidden at another moment by something else (a discarded correction, a PC proposal, an earlier voice-note delete:
 * Kaizen #85). A voice-note delete hides the line and its corrections in one act with one stamp: un-hiding the line brings
 * that act's corrections back, by design. Answers 'admin_only' | 'not_found' (no such line for this caller, or a
 * correction id) | the database's message; an entry already in the asked state is « ok », nothing written.
 */
export async function setJournalEntryHidden(id: number, hidden: boolean): Promise<{ ok: true } | Err> {
  if (!Number.isInteger(id) || id <= 0) return { error: 'not_found' }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data, error } = await (supabase as unknown as { rpc: (f: string, a: object) => Promise<{ data: unknown; error: { message: string } | null }> }).rpc(
    'set_journal_entry_hidden',
    { p_entry: id, p_hidden: hidden },
  )
  if (error) return { error: error.message.includes('journal_admin_only') ? 'admin_only' : error.message }
  const r = (data ?? {}) as { ok?: boolean; refused?: 'admin_only' | 'not_found' }
  if (r.refused) return { error: r.refused }
  if (!r.ok) return { error: 'unknown' }
  revalidatePath('/atelier/journal')
  return { ok: true }
}

/** Why the lock door said no (stream_private.sql `set_journal_visibility`), shown in words by the stream. */
export type JournalVisibilityRefusal = 'forbidden' | 'not_found' | 'is_correction' | 'not_author' | 'hidden' | 'decided' | 'reminder_for_other' | 'media_not_yours' | 'media_shared'

/**
 * Kaizen #43 (StreamPrivate.md §6): its author makes a line private (only them, Pem included) or shared again; its
 * corrections follow. One door in the database; the stream reads the one day again after it.
 */
export async function setJournalVisibility(
  entryId: number,
  makePrivate: boolean,
): Promise<{ ok: true; visibility: 'team' | 'private'; unchanged?: true; fileKept?: true } | { refused: JournalVisibilityRefusal } | Err> {
  if (!Number.isInteger(entryId) || entryId <= 0) return { error: 'bad_id' }
  const supabase = await createClient()
  const { data, error } = await (supabase as unknown as { rpc: (f: string, a: object) => Promise<{ data: unknown; error: { message: string } | null }> }).rpc(
    'set_journal_visibility',
    { p_entry: entryId, p_private: makePrivate },
  )
  if (error) {
    await logError('journal: set visibility failed', error, { source: 'journal.setJournalVisibility', metadata: { entryId } })
    return { error: error.message }
  }
  const r = (data ?? {}) as { ok?: boolean; unchanged?: boolean; visibility?: 'team' | 'private'; refused?: JournalVisibilityRefusal }
  if (r.refused) return { refused: r.refused }
  if (!r.unchanged && !r.ok) return { error: 'unknown' }
  const visibility = r.visibility ?? (makePrivate ? 'private' : 'team')
  // Kaizen #43 slice 2: a locked recording or photo gets a fresh file name — its old public address dies. On every real
  // lock (lock → unlock → lock: the address the team saw while it was shared dies too, security review B2); on a
  // repeated lock (« unchanged ») only a move that failed the first time is tried again.
  const moved = visibility === 'private' ? await moveLockedFiles(supabase, entryId, !r.unchanged) : true
  if (r.unchanged) return { ok: true, visibility, unchanged: true, ...(moved ? {} : { fileKept: true as const }) }
  return { ok: true, visibility, ...(moved ? {} : { fileKept: true as const }) }
}

type LockDb = { from: (t: string) => any; rpc: (f: string, a: object) => Promise<{ data: unknown; error: { message: string } | null }>; auth: { getUser: () => Promise<{ data: { user: { id: string } | null } }> } }

/**
 * After a lock (stream_private_media.sql §9): copy the line's voice recording / photo (+ its thumbnail) to a fresh
 * random key, record it through `move_locked_media_key` (author only, locked only), then delete the old objects. The
 * images bucket is public: the old address stops working. `always` false (a repeated lock): a file already in the
 * fresh-key form is left. Answers
 * false when a file could not be moved (the lock stands; the stream says the file kept its address).
 */
async function moveLockedFiles(sb: unknown, entryId: number, always: boolean): Promise<boolean> {
  const db = sb as LockDb
  try {
    const { data: auth } = await db.auth.getUser()
    const uid = auth.user?.id ?? null
    const { data: line } = await db.from('journal_entry').select('voice_note_id, photo_id').eq('id', entryId).maybeSingle()
    if (!line) return true
    const hex = () => crypto.randomUUID().replace(/-/g, '')
    let ok = true
    if (line.voice_note_id) {
      const id = String(line.voice_note_id)
      const { data: v } = await db.from('voice_note').select('audio_r2_key, private_by').eq('id', id).maybeSingle()
      const old = (v?.audio_r2_key as string | null) ?? null
      if (v?.private_by && old && (always || !new RegExp(`^voice-note/${id}/[0-9a-f]{32}\\.[a-z0-9]+$`).test(old))) {
        const ext = (/\.([a-z0-9]+)$/i.exec(old)?.[1] ?? 'webm').toLowerCase()
        const fresh = `voice-note/${id}/${hex()}.${ext}`
        ok = (await moveOne(db, 'voice', id, old, [[old, fresh]], uid)) && ok
      }
    }
    if (line.photo_id) {
      const id = String(line.photo_id)
      const { data: p } = await db.from('inspiration_photo').select('image_key, private_by').eq('id', id).maybeSingle()
      const old = (p?.image_key as string | null) ?? null
      const prefix = `inspiration/P_${id.replace(/-/g, '')}_`
      if (p?.private_by && old && (always || !old.startsWith(prefix))) {
        const fresh = `${prefix}${hex()}.avif`
        ok = (await moveOne(db, 'photo', id, old, [[old, fresh], [`thumbs/${old}`, `thumbs/${fresh}`]], uid)) && ok
      }
    }
    return ok
  } catch (e) {
    await logError('journal: locked file move failed', e, { source: 'journal.moveLockedFiles', metadata: { entryId } })
    return false
  }
}

/** Copy every pair, record the new main key in the database, then delete the old objects. A failure before the
 *  database step leaves the old files (and address) in place; copies already made are removed. */
async function moveOne(db: LockDb, kind: 'voice' | 'photo', id: string, oldKey: string, pairs: Array<[string, string]>, uid: string | null): Promise<boolean> {
  const made: string[] = []
  try {
    for (const [src, dst] of pairs) {
      try {
        await r2CopyObject(src, dst)
        made.push(dst)
      } catch (e) {
        if (src === oldKey) throw e // the main file must move
        await logError('journal: locked thumbnail not moved', e, { source: 'journal.moveOne', metadata: { kind, id } })
      }
    }
    const { data, error } = await db.rpc('move_locked_media_key', { p_kind: kind, p_id: id, p_key: pairs[0][1] })
    const res = (data ?? {}) as { ok?: boolean; unchanged?: boolean; refused?: string }
    if (error || !(res.ok || res.unchanged)) throw new Error(error?.message ?? res.refused ?? 'move refused')
  } catch (e) {
    await logError('journal: locked file move failed', e, { source: 'journal.moveOne', metadata: { kind, id } })
    // The row may point at the new key already (an error after the commit): then the copies are the files. The copies
    // are deleted only when the row provably points elsewhere; a failed re-read keeps them (the lock is said as kept).
    const col = kind === 'voice' ? 'audio_r2_key' : 'image_key'
    const { data: now, error: readErr } = await db.from(kind === 'voice' ? 'voice_note' : 'inspiration_photo').select(col).eq('id', id).maybeSingle()
    if (readErr || !now) return false
    if ((now as Record<string, unknown>)[col] === pairs[0][1]) return finishMove(pairs, made, uid)
    for (const k of made) await r2DeleteObject(k).catch(() => {})
    return false
  }
  return finishMove(pairs, made, uid)
}

/** The row points at the new key: record each copy and delete its old object. An object that was not copied (a
 *  thumbnail) is kept, and the move is said as not complete (« fileKept »): its old address may still answer. */
async function finishMove(pairs: Array<[string, string]>, made: string[], uid: string | null): Promise<boolean> {
  const bucket = (process.env.R2_BUCKET ?? 'paintings').trim()
  for (const [src, dst] of pairs) {
    if (!made.includes(dst)) continue
    await recordStorageObject({ bucket, objectKey: dst, source: 'r2_move', uploadedBy: uid, metadata: { moved_from: 'locked' } })
    await r2DeleteObject(src).catch(() => {})
    await markStorageObject({ bucket, objectKey: src, status: 'deleted', metadata: { moved: 'locked' } })
  }
  return made.length === pairs.length
}

/** Admin marks a machine transcript as checked (or back to unchecked). `verification` is outside the append-only guard. */
export async function setJournalEntryVerified(id: number, verified: boolean): Promise<{ ok: true } | Err> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (isAdmin !== true) return { error: 'admin_only' }
  // A voice-note placeholder is no text to confirm (it would stop the PC from transcribing the note).
  const { data: row } = await supabase.from('journal_entry').select('body').eq('id', id).maybeSingle()
  if (!row) return { error: 'not_found' }
  if (verified && isPlaceholderText(row.body)) return { error: 'placeholder' }
  const { data: changed, error } = await supabase
    .from('journal_entry')
    .update({ verification: verified ? 'verified' : 'unverified' })
    .eq('id', id)
    .select('id')
  if (error) return { error: error.message }
  if (!changed?.length) return { error: 'not_found' }
  revalidatePath('/atelier/journal')
  return { ok: true }
}

/**
 * « Rétablir le texte d'origine » (admin; Kaizen #85: « no way to discard the proposed correction »). The Journal is
 * append-only, so a correction is never deleted: every visible correction of the entry is hidden (readers ignore a
 * hidden correction, `latestCorrections`) and marked verified, so a hidden machine proposal (engine « → proposition »,
 * unverified) is not offered again as a PC proposal. The first text shows again. A correction Pem typed is hidden too:
 * his words stay in the table, out of the stream. This hide has its own stamp, never the entry's: un-hiding the entry (`setJournalEntryHidden`) restores only corrections stamped by that entry's own hide, never this one. Errors: 'auth' | 'admin_only' | 'not_found' | 'nothing' (no visible
 * correction: nothing changed, never « ok ») | the database's message.
 */
export async function revertJournalCorrection(id: number): Promise<{ ok: true; hidden: number } | Err> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (isAdmin !== true) return { error: 'admin_only' }
  if (!Number.isInteger(id) || id <= 0) return { error: 'not_found' }
  const { data: root } = await supabase.from('journal_entry').select('id, corrects_id').eq('id', id).maybeSingle()
  if (!root || root.corrects_id != null) return { error: 'not_found' }
  const { data: changed, error } = await supabase
    .from('journal_entry')
    .update({ hidden_at: new Date().toISOString(), hidden_by: null, verification: 'verified' })
    .eq('corrects_id', id)
    .is('hidden_at', null)
    .select('id')
  if (error) return { error: error.message.includes('journal_admin_only') ? 'admin_only' : error.message }
  if (!changed?.length) return { error: 'nothing' }
  revalidatePath('/atelier/journal')
  return { ok: true, hidden: changed.length }
}

/**
 * « Corriger » (admin, like « vérifier »): the Journal is append-only (journal_entry_guard), so a
 * correction is a new entry pointing at the original (`corrects_id`) — same day, kind and voice note,
 * typed and verified. Readers show it in place of the original (`latestCorrections`). The AI link
 * proposer skips it (`ai_links_at` set at insert); works named `#1234` in the new text are linked to
 * the original, so the links stay on one record.
 */
export async function correctJournalEntry(
  id: number,
  text: string,
  /** Targets picked with `#` / `@` in the correction box: links of the original (the root). */
  links?: PickedLink[],
): Promise<{ ok: true; id: number; linkError?: string } | Err> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (isAdmin !== true) return { error: 'admin_only' }
  const body = text.trim().slice(0, MAX_BODY)
  if (!body) return { error: 'empty' }

  const { data: target, error: tErr } = await supabase
    .from('journal_entry')
    .select('id, kind, body, event_on, event_precision, event_circa, visibility, voice_note_id, corrects_id, provenance, document_id')
    .eq('id', id)
    .maybeSingle()
  if (tErr) return { error: tErr.message }
  if (!target) return { error: 'not_found' }
  // A correction of a correction points at the original: one chain, the latest wins.
  let root = target
  if (target.corrects_id != null) {
    const r = await supabase
      .from('journal_entry')
      .select('id, kind, body, event_on, event_precision, event_circa, visibility, voice_note_id, corrects_id, provenance, document_id')
      .eq('id', target.corrects_id)
      .maybeSingle()
    if (r.error) return { error: r.error.message }
    if (!r.data) return { error: 'not_found' }
    root = r.data
  }
  if (root.corrects_id != null) return { error: 'not_found' }
  // A photo's text is corrected only through setInspirationCaption (photo_id is not in generated types).
  const photoRows = await supabase
    .from('journal_entry')
    .select('id, photo_id' as never)
    .in('id', [target.id, root.id])
  if (photoRows.error) return { error: photoRows.error.message }
  if (((photoRows.data ?? []) as unknown as Array<{ photo_id?: string | null }>).some((r) => r.photo_id != null)) {
    return { error: 'photo_text' }
  }
  if (root.provenance === 'typed') return { error: 'typed' }

  const { data: fixes } = await supabase
    .from('journal_entry').select('corrects_id, body, created_at, hidden_at').eq('corrects_id', root.id)
  const current = latestCorrections(fixes ?? []).get(root.id) ?? root.body
  if (body === current.trim()) return { error: 'unchanged' }

  const { data, error } = await supabase
    .from('journal_entry')
    .insert({
      kind: root.kind,
      body,
      event_on: root.event_on,
      event_precision: root.event_precision,
      event_circa: !!root.event_circa,
      visibility: root.visibility,
      voice_note_id: root.voice_note_id,
      corrects_id: root.id,
      author_id: user.id,
      provenance: 'typed',
      verification: 'verified',
      ai_links_at: new Date().toISOString(),
    })
    .select('id')
    .single()
  if (error || !data) return { error: error?.message ?? 'insert' }

  // A work named in the new text: already linked → nothing; an open ✦ proposal → validated (Pem named it);
  // otherwise a new link. A proposal Pem rejected stays rejected.
  const { data: linked } = await supabase
    .from('journal_entry_link').select('id, oeuvre_id, validated_at, rejected_at').eq('entry_id', root.id).not('oeuvre_id', 'is', null)
  const byWork = new Map((linked ?? []).map((l) => [Number(l.oeuvre_id), l]))
  const now = new Date().toISOString()
  // A scan's reading (`document_id`, provenance 'ai'): a heading's `# 2024` or `## 2.` is not a work Pem named — no
  // `#12` is read from its text (picked # / @ links below still are).
  const scanText = (root as { document_id?: string | null }).document_id != null && root.provenance === 'ai'
  const named = scanText ? [] : await worksMentioned(supabase, body)
  // Pem naming it is his pick of the proposal: rated 5, « exactly » (rating.sql, Pem 02/12), through the database's door.
  const toValidate = named.filter((w) => {
    const l = byWork.get(w)
    return l && !l.validated_at && !l.rejected_at
  })
  for (const oeuvreId of toValidate) {
    const { data: picked, error: vErr } = await supabase.rpc('journal_accept_proposed_link', { p_entry: root.id, p_oeuvre: oeuvreId })
    const refused = (picked as { refused?: string } | null)?.refused
    // A note still waiting for review (a team input): the proposal stays open, as before — not an error.
    if (vErr || (refused && refused !== 'entry_waiting')) await logError('journal correction: validate proposals failed', vErr ?? new Error(refused), { source: 'journal.correctJournalEntry', metadata: { id: root.id, oeuvreId } })
  }
  const newWorks = named.filter((w) => !byWork.has(w))
  if (newWorks.length) {
    const { error: linkErr } = await supabase.from('journal_entry_link').insert(
      newWorks.map((oeuvre_id) => ({ entry_id: root.id, oeuvre_id, created_by: user.id, proposed_by: 'pem', validated_at: now })),
    )
    if (linkErr) await logError('journal correction links failed', linkErr, { source: 'journal.correctJournalEntry', metadata: { id: root.id } })
  }
  const linkError = await insertPickedLinks(supabase, root.id, user.id, links, 'journal.correctJournalEntry', { documents: true })
  revalidatePath('/atelier/journal')
  return linkError ? { ok: true, id: data.id, linkError } : { ok: true, id: data.id }
}

export type WorkJournalEntry = { id: number; day: string; kind: string; snippet: string }

/** Constellation side panel: the journal entries linked to a work (validated links only). */
export async function listJournalEntriesForWork(oeuvreId: number): Promise<WorkJournalEntry[]> {
  if (!Number.isInteger(oeuvreId) || oeuvreId <= 0) return []
  const supabase = await createClient()
  const { data: links, error } = await supabase
    .from('journal_entry_link')
    .select('entry_id')
    .eq('oeuvre_id', oeuvreId)
    .not('validated_at', 'is', null)
  if (error || !links?.length) return []
  const ids = [...new Set(links.map((l) => Number(l.entry_id)))]
  const [{ data: rows }, { data: fixes }] = await Promise.all([
    supabase
      .from('journal_entry')
      .select('id, event_on, kind, body, hidden_at')
      .in('id', ids)
      .is('hidden_at', null)
      .order('event_on', { ascending: false }),
    supabase.from('journal_entry').select('corrects_id, body, created_at, hidden_at').in('corrects_id', ids),
  ])
  const latestFix = latestCorrections(fixes ?? [])
  return (rows ?? []).map((r) => ({
    id: Number(r.id),
    day: String(r.event_on),
    kind: String(r.kind),
    snippet: String(latestFix.get(Number(r.id)) ?? r.body ?? '')
      .replace(/[#*`|_>]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120),
  }))
}

