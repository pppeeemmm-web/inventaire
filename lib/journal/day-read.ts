import 'server-only'

// The Journal's read of one day or a run of days (design 2026-11-22, Step A). One set of parallel reads
// for the whole run, then rows are split by Paris day — the stream loads a page of days at once instead
// of one day at a time. Not a Server Action (principle 6: reads do not queue behind saves): called from
// server pages, the stream route and the `getJournalDayExtras` action, which wraps it for one day.

import type { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import { changedVersionFields } from '@/lib/oeuvre-version-fields'
import type { Tables } from '@/lib/types/supabase.generated'
import { INSPIRATION_SQL_LIVE, type InspirationPhoto, type JournalReview } from '@/lib/inspiration-photo'
import { contactListLabel } from '@/lib/contacts/contact-display'
import { latestCorrectionRows, latestCorrections } from '@/lib/journal-corrections'
import { isPlaceholderText } from '@/lib/journal/nothing-heard'
import { readScansByDay } from '@/lib/journal/scans'
import { readResearchByDay } from '@/lib/journal/research'
import { readReadingsByDay } from '@/lib/journal/readings'
import { readStreamMarks } from '@/lib/journal/stream-marks'
import { TEST_LABEL } from '@/lib/journal/labels'
import { ideaGlimpse } from '@/lib/ideas/glimpse'
import { addAuthor, authorIdsOf, authorOfRow, type AuthorContactRow, type AuthorRow, type ChangeAuthor } from '@/lib/journal/authors'
import type {
  JournalDayChange,
  JournalDayCreation,
  JournalDayEntry,
  JournalDayExtras,
  JournalDayIdeaChange,
  JournalDayMoment,
  JournalDayRemark,
  JournalDayVoice,
  VoiceNoteLinks,
} from '@/app/atelier/(portal)/journal/entry-actions'

type Supabase = Awaited<ReturnType<typeof createClient>>

export const JOURNAL_DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** UTC window that surely contains the Paris calendar days `from`..`to` (rows are then filtered by Paris day). */
function utcWindow(from: string, to: string): { from: string; to: string } {
  const start = new Date(`${from}T00:00:00Z`).getTime()
  const end = new Date(`${to}T00:00:00Z`).getTime()
  return { from: new Date(start - 3 * 3600_000).toISOString(), to: new Date(end + 27 * 3600_000).toISOString() }
}

function emptyDay(isAdmin: boolean, conceptOptions: JournalDayExtras['conceptOptions']): JournalDayExtras {
  return { isAdmin, entries: [], changes: [], changedWorks: 0, voices: [], creation: [], conceptOptions, inspirations: [], remarks: [], moments: [] }
}

/**
 * Every day from `from` to `to` (Paris days, inclusive, `from` <= `to`) → its extras. Days with nothing
 * are present and empty. `folds: false` skips work versions and Création; `entries: false` skips the
 * entries and what only they use (voice notes, photos, remarks, concept options).
 */
export async function readJournalDays(
  supabase: Supabase,
  ctx: { userId: string; isAdmin: boolean },
  from: string,
  to: string,
  opts: { folds?: boolean; entries?: boolean; ideas?: boolean } = {},
): Promise<Map<string, JournalDayExtras> | { error: string }> {
  if (!JOURNAL_DAY_RE.test(from) || !JOURNAL_DAY_RE.test(to) || from > to) return { error: 'day' }
  const withFolds = opts.folds !== false
  const withEntries = opts.entries !== false
  const { isAdmin, userId } = ctx
  const win = utcWindow(from, to)
  const inRange = (day: string) => day >= from && day <= to

  type VoiceRow = Omit<JournalDayVoice, 'audioKey' | 'author' | 'mine' | 'hasEntry'> & { audio_r2_key: string | null; user_id: string }
  // `hidden_at` / `meta`: journal_step_b2.sql (absent before it: read with `*`).
  type InspirationRow = Omit<InspirationPhoto, 'conceptTitle' | 'author' | 'entryId' | 'hidden' | 'works' | 'concepts' | 'people'> & { author_id: string; hidden_at?: string | null }
  type IdeaChangeRow = { id: number; concept_id: string; what: string; to_value: string | null; changed_at: string; changed_by: string | null }
  type RemarkRow = { id: number; created_at: string; body: string; image_key: string | null; oeuvre_id: number | null; concept_id: string | null; author_id: string | null }

  // Wave 1: the run's own rows.
  const [entriesRes, voicesRes, versionsRes, creationRes, conceptsRes, inspirationsRes, remarksRes, ideaChangesRes] = await Promise.all([
    withEntries
      ? supabase.from('journal_entry').select('*').gte('event_on', from).lte('event_on', to).order('created_at', { ascending: true }).limit(1000)
      : Promise.resolve({ data: [] as Array<Tables<'journal_entry'>>, error: null }),
    withEntries
      ? supabase
          .from('voice_note')
          .select('id, subject, created_at, oeuvre_id, concept_id, process_id, condition_report_id, transcript, audio_r2_key, duration_ms, user_id')
          .gte('created_at', win.from)
          .lt('created_at', win.to)
          .order('created_at', { ascending: true })
          .limit(400)
      : Promise.resolve({ data: [] as VoiceRow[], error: null }),
    // Admin only by RLS (oeuvre_versions_admin_select): team members get no rows.
    isAdmin && withFolds
      ? supabase
          .from('oeuvre_versions')
          .select('oeuvre_id, changed_at, changed_by')
          .gte('changed_at', win.from)
          .lt('changed_at', win.to)
          .order('changed_at', { ascending: true })
          .limit(2000)
      : Promise.resolve({ data: [] as Array<{ oeuvre_id: number; changed_at: string; changed_by: string | null }>, error: null }),
    withFolds
      ? supabase
          .from('kaizen_item')
          .select('id, created_at, title, body, author_id, done_at, work_ids')
          .eq('section', 'creation')
          .gte('created_at', win.from)
          .lt('created_at', win.to)
          .order('created_at', { ascending: true })
          .limit(400)
      : Promise.resolve({
          data: [] as Array<Pick<Tables<'kaizen_item'>, 'id' | 'created_at' | 'title' | 'body' | 'author_id' | 'done_at' | 'work_ids'>>,
          error: null,
        }),
    withEntries
      ? supabase.from('concept').select('id, titre, description, notes, oeuvre_id').order('titre', { ascending: true }).limit(500)
      : Promise.resolve({ data: [] as Array<{ id: string; titre: string | null; description: string | null; notes: string | null; oeuvre_id: number | null }>, error: null }),
    withEntries && INSPIRATION_SQL_LIVE
      ? supabase
          .from('inspiration_photo')
          .select('*')
          .gte('day', from)
          .lte('day', to)
          .order('created_at', { ascending: true })
          .limit(300)
      : Promise.resolve({ data: [] as InspirationRow[], error: null }),
    // Remarks on works (and ideas) written in the run — read from their home, never copied (design §1).
    withEntries
      ? supabase
          .from('note_line')
          .select('id, created_at, body, image_key, oeuvre_id, concept_id, author_id')
          .is('discarded_at', null)
          .gte('created_at', win.from)
          .lt('created_at', win.to)
          .order('created_at', { ascending: true })
          .limit(400)
      : Promise.resolve({ data: [] as RemarkRow[], error: null }),
    // Ideas planted, moved, reworked or grafted in the run (Idées 2026-11-23): the day shows them as lines.
    // `ideas: false` skips it (an idea's own desk reads its moments through this function).
    withEntries && opts.ideas !== false
      ? supabase
          .from('concept_change')
          .select('id, concept_id, what, to_value, changed_at, changed_by')
          .gte('changed_at', win.from)
          .lt('changed_at', win.to)
          .order('changed_at', { ascending: true })
          .limit(400)
      : Promise.resolve({ data: [] as IdeaChangeRow[], error: null }),
  ])
  if (entriesRes.error) {
    await logError('journal day entries failed', entriesRes.error, { source: 'journal.readJournalDays' })
    return { error: entriesRes.error.message }
  }

  // A read that hit its row cap would silently drop the newest rows of the run (corrections included):
  // say so in the log instead of showing a quietly incomplete day (flow review 2026-11-23).
  const caps: Array<[string, number, number]> = [
    ['journal_entry', (entriesRes.data ?? []).length, 1000],
    ['voice_note', (voicesRes.data ?? []).length, 400],
    ['oeuvre_versions', (versionsRes.data ?? []).length, 2000],
    ['kaizen_item', (creationRes.data ?? []).length, 400],
    ['inspiration_photo', (inspirationsRes.data ?? []).length, 300],
    ['note_line', (remarksRes.data ?? []).length, 400],
    ['concept_change', (ideaChangesRes.data ?? []).length, 400],
  ]
  for (const [table, n, cap] of caps) {
    if (n >= cap) await logError('journal read hit its row cap', new Error(table), { source: 'journal.readJournalDays', metadata: { table, from, to, cap } })
  }
  for (const [table, res] of [['voice_note', voicesRes], ['oeuvre_versions', versionsRes], ['kaizen_item', creationRes], ['inspiration_photo', inspirationsRes], ['note_line', remarksRes], ['concept_change', ideaChangesRes]] as const) {
    if (res.error) await logError('journal read failed', res.error, { source: 'journal.readJournalDays', metadata: { table, from, to } })
  }

  const rows = entriesRes.data ?? []
  const entryIds = rows.map((r) => r.id)
  type LinkRow = {
    id: number
    entry_id: number
    /** A Bibliothèque book (bibliotheque.sql): its chip « 📖 title · author ». */
    document_id?: string | null
    oeuvre_id: number | null
    concept_id: string | null
    contact_id?: number | null
    validated_at: string | null
    proposed_by: string
    rejected_at?: string | null
  }
  const conceptTitles = new Map((conceptsRes.data ?? []).map((c) => [c.id, c.titre as string | null]))
  // Kaizen #68: what an idea is about (its glimpse) and its work's cover, wherever the read shows an idea.
  const ideaInfo = new Map<string, { glimpse: string | null; workId: number | null }>(
    (conceptsRes.data ?? []).map((c) => [c.id, { glimpse: ideaGlimpse(c.description, c.notes), workId: c.oeuvre_id ?? null }]),
  )

  const versions = (versionsRes.data ?? []).filter((v) => inRange(calendarDayInParisFromIso(v.changed_at)))
  // Per day: every work changed (the true count) and, for the details, the first 100 of that day — a bulk
  // edit on one day (1,177 works on 2026-11-15) must not push the other days' works out of the read.
  const worksByDay = new Map<string, number[]>()
  for (const v of versions) {
    const day = calendarDayInParisFromIso(v.changed_at)
    const list = worksByDay.get(day) ?? []
    if (!list.includes(v.oeuvre_id)) list.push(v.oeuvre_id)
    worksByDay.set(day, list)
  }
  const detailIds = new Map([...worksByDay].map(([day, ids]) => [day, new Set(ids.slice(0, 100))]))
  const changedIds = [...new Set([...detailIds.values()].flatMap((set) => [...set]))]
  const creationRows = (creationRes.data ?? []).filter((k) => inRange(calendarDayInParisFromIso(k.created_at)))
  const voiceRows = ((voicesRes.data ?? []) as VoiceRow[]).filter((v) => inRange(calendarDayInParisFromIso(v.created_at)))
  const inspirationRows = (inspirationsRes.data ?? []) as InspirationRow[]
  const remarkRows = ((remarksRes.data ?? []) as RemarkRow[]).filter((n) => inRange(calendarDayInParisFromIso(n.created_at)))
  const authorIds = [
    ...new Set(
      [
        ...rows.map((r) => r.author_id),
        ...creationRows.map((k) => k.author_id),
        ...voiceRows.map((v) => v.user_id),
        ...inspirationRows.map((p) => p.author_id),
        ...remarkRows.map((n) => n.author_id),
        ...((ideaChangesRes.data ?? []) as IdeaChangeRow[]).map((r) => r.changed_by),
        ...versions.map((v) => v.changed_by),
      ].filter((x): x is string => !!x),
    ),
  ]
  const voiceIds = [...new Set(rows.map((r) => r.voice_note_id).filter((v): v is string => !!v))]
  // Voice notes of the run not carried by its entries: their transcript entry may sit on another day.
  const carriedHere = new Set(voiceIds)
  const voiceIdsToCheck = voiceRows.map((v) => v.id).filter((id) => !carriedHere.has(id))

  // `@name` lookups not yet decided: the dotted « recherche en attente » chips. Through the door
  // `name_lookups_for_entries` (ai_job_web_privacy.sql): only entry, name and state — never what the PC found — for an
  // admin every lookup, for a team member the ones they queued. Where that door does not exist (PGRST202) an admin
  // reads the rows directly and nobody else reads any. Used for the read's lines and for the suites drawn under them.
  type LookupRow = { entry_id: number; name: string; status: string }
  const readLookups = async (ids: number[]): Promise<{ data: LookupRow[]; error: { message: string; code?: string } | null }> => {
    if (!ids.length) return { data: [], error: null }
    const loose = supabase as unknown as { rpc: (fn: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }> }
    const viaDoor = await loose.rpc('name_lookups_for_entries', { p_entries: ids })
    if (!viaDoor.error) return { data: (viaDoor.data ?? []) as LookupRow[], error: null }
    if (viaDoor.error.code !== 'PGRST202' || !isAdmin) return { data: [], error: viaDoor.error.code === 'PGRST202' ? null : viaDoor.error }
    const direct = await supabase
      .from('ai_job')
      .select('payload, status')
      .eq('kind', 'web')
      .in('status', ['waiting', 'running', 'done'])
      .is('decision', null)
      .in('payload->>entry_id', ids.map(String))
      .limit(500)
    return {
      data: ((direct.data ?? []) as Array<{ payload: { entry_id?: unknown; name?: unknown } | null; status: string }>).map((j) => ({
        entry_id: Number(j.payload?.entry_id),
        name: String(j.payload?.name ?? ''),
        status: j.status,
      })),
      error: direct.error,
    }
  }
  const lookupsByEntry = (rows: LookupRow[]) => {
    const map = new Map<number, Array<{ name: string; ready: boolean }>>()
    for (const j of rows) {
      const id = Number(j.entry_id)
      if (!Number.isInteger(id) || !j.name) continue
      const list = map.get(id) ?? []
      if (!list.some((n) => n.name.toLowerCase() === j.name.toLowerCase())) list.push({ name: j.name, ready: j.status === 'done' })
      map.set(id, list)
    }
    return map
  }

  // Bibliothèque books named with `#` (a document link with a reading status): « 📖 title · author », the author's card
  // left out for the team when « Privé ». For the read's lines and for the suites drawn under them.
  const readBooks = async (bookIds: string[]) => {
    const books = new Map<string, { title: string; author: string | null }>()
    if (!bookIds.length) return books
    const { data: docs } = await supabase.from('document').select('id, name, contact_id').in('id', bookIds).not('reading_status', 'is', null)
    const authorIds = [...new Set((docs ?? []).map((d) => d.contact_id).filter((x): x is number => x != null))]
    const { data: authors } = authorIds.length ? await supabase.from('Contact').select('*').in('ContactID', authorIds) : { data: [] }
    const authorName = new Map<number, string>()
    for (const c of (authors ?? []) as Array<Record<string, unknown>>) {
      if (!isAdmin && c.is_private === true) continue
      authorName.set(Number(c.ContactID), contactListLabel(c as Parameters<typeof contactListLabel>[0], { institution: 'none', fallback: `#${c.ContactID}` }))
    }
    for (const d of docs ?? []) books.set(d.id, { title: d.name, author: d.contact_id != null ? authorName.get(d.contact_id) ?? null : null })
    return books
  }

  // Wave 2: what the rows point to (links → works is the only chain left).
  const linksAndWorks = (async () => {
    const links = entryIds.length
      ? (((await supabase.from('journal_entry_link').select('*').in('entry_id', entryIds)).data ?? []) as LinkRow[])
      : []
    const workIds = [
      ...new Set([
        ...links.filter((l) => l.oeuvre_id != null).map((l) => l.oeuvre_id as number),
        ...changedIds,
        ...remarkRows.map((n) => n.oeuvre_id).filter((x): x is number => x != null),
        // The covers of the ideas named or proposed here (#68).
        ...links.map((l) => (l.concept_id ? ideaInfo.get(l.concept_id)?.workId : null)).filter((x): x is number => x != null),
      ]),
    ]
    // People named with `@` (journal_step_b2.sql): their list name; a contact the reader cannot see is left out.
    // + for Pem, the people the PC proposes by name (journal_name_links.sql, Kaizen #69): their ✦ pill needs the name.
    const personIds = [
      ...new Set(
        links
          .filter((l) => l.contact_id != null && (l.validated_at || (isAdmin && l.proposed_by === 'ai' && !l.rejected_at)))
          .map((l) => Number(l.contact_id)),
      ),
    ]
    const lookupsRead = readLookups(entryIds)
    const [worksRes, peopleRes, lookupsRes] = await Promise.all([
      workIds.length ? supabase.from('Oeuvres').select('*').in('OeuvreID', workIds) : Promise.resolve({ data: [] }),
      personIds.length ? supabase.from('Contact').select('*').in('ContactID', personIds) : Promise.resolve({ data: [] }),
      lookupsRead,
    ])
    if (lookupsRes.error) await logError('journal read failed', lookupsRes.error, { source: 'journal.readJournalDays', metadata: { table: 'name_lookups_for_entries', from, to } })
    const lookups = lookupsByEntry(lookupsRes.data)
    const works = (worksRes.data ?? []) as Array<Record<string, unknown>>
    const people = new Map<number, string>()
    for (const c of (peopleRes.data ?? []) as Array<Record<string, unknown>>) {
      // « Privé » = Pem's own source, kept from the team (Pem 2026-11-30): the Contact read rule lets a team member read
      // the card, so it is left out here, as for moments below — the team member keeps the text they wrote.
      if (!isAdmin && c.is_private === true) continue
      people.set(Number(c.ContactID), contactListLabel(c as Parameters<typeof contactListLabel>[0], { fallback: `#${c.ContactID}` }))
    }
    // Books named by a validated link (a book is a team paper: RLS already limits it to the team). The author's name
    // follows the same « Privé » rule as people above.
    const books = await readBooks([...new Set(links.filter((l) => l.document_id && l.validated_at).map((l) => String(l.document_id)))])
    return { links, works, people, lookups, books }
  })()
  // Step B (journal_step_b.sql): labels and suites. Before that SQL is live these reads fail and are empty.
  type LabelRow = { id: number; entry_id: number; label: string }
  type SuiteLinkRow = { entry_id: number; target_entry_id: number }
  const stepB = (async () => {
    if (!entryIds.length) return { labels: [] as LabelRow[], incoming: [] as SuiteLinkRow[] }
    const loose = supabase as unknown as { from: (t: string) => any }
    const [labelsRes, incomingRes] = await Promise.all([
      loose.from('journal_entry_label').select('id, entry_id, label').in('entry_id', entryIds).is('removed_at', null).limit(2000),
      loose.from('journal_entry_link').select('entry_id, target_entry_id').in('target_entry_id', entryIds).eq('relation', 'suite').not('validated_at', 'is', null).limit(500),
    ])
    return { labels: (labelsRes.error ? [] : labelsRes.data ?? []) as LabelRow[], incoming: (incomingRes.error ? [] : incomingRes.data ?? []) as SuiteLinkRow[] }
  })()
  // « À faire » (reminders_todo*.sql, 2026-11-30): the open reminder on each line read here (⏰ chip) and, through
  // `todo_done`, the reminders ticked in the run whose line the reader can see, in their line's latest words
  // (« ✓ Fait » lines on the day they were ticked). Newer than the generated types: read loose.
  type TodoOpenRow = { id: number; due_at: string | null; for_user_id: string | null; author_id: string | null; journal_entry_id: number | null }
  type TodoDoneRow = { id: number; text: string; completed_at: string; entry_id: number | null }
  const TODO_OPEN_CAP = 1000
  const TODO_DONE_CAP = 400
  const todoP = (async () => {
    const loose = supabase as unknown as { from: (t: string) => any; rpc: (fn: string, args: Record<string, unknown>) => any }
    const [openRes, doneRes, doneOnEntriesRes] = await Promise.all([
      entryIds.length
        ? loose.from('studio_task').select('id, due_at, for_user_id, author_id, journal_entry_id').eq('kind', 'rappel').is('completed_at', null).in('journal_entry_id', entryIds).limit(TODO_OPEN_CAP)
        : Promise.resolve({ data: [] }),
      withEntries && opts.ideas !== false
        ? loose.rpc('todo_done', { p_from: win.from, p_to: win.to, p_limit: TODO_DONE_CAP })
        : Promise.resolve({ data: { total: 0, rows: [] } }),
      // The lines whose reminder is done (Kaizen #75: « whenever the reminder is completed … collapse in the journal »).
      entryIds.length
        ? loose.from('studio_task').select('journal_entry_id').eq('kind', 'rappel').not('completed_at', 'is', null).in('journal_entry_id', entryIds).limit(TODO_OPEN_CAP)
        : Promise.resolve({ data: [] }),
    ])
    if (openRes.error || doneRes.error || doneOnEntriesRes.error) await logError('journal reminders read failed', openRes.error ?? doneRes.error ?? doneOnEntriesRes.error, { source: 'journal.readJournalDays' })
    const doneEntries = new Set<number>(((doneOnEntriesRes.error ? [] : doneOnEntriesRes.data ?? []) as Array<{ journal_entry_id: number | null }>).map((x) => Number(x.journal_entry_id)))
    const open = (openRes.error ? [] : openRes.data ?? []) as TodoOpenRow[]
    const doneBody = (doneRes.error ? {} : doneRes.data ?? {}) as { total?: number; rows?: TodoDoneRow[] }
    const done = doneBody.rows ?? []
    // A read that hit its cap would silently drop chips or « ✓ Fait » lines: say so in the log (as the reads above).
    if (open.length >= TODO_OPEN_CAP) await logError('journal read hit its row cap', new Error('studio_task rappel open'), { source: 'journal.readJournalDays', metadata: { from, to, cap: TODO_OPEN_CAP } })
    if (Number(doneBody.total ?? 0) > done.length) await logError('journal read hit its row cap', new Error('todo_done'), { source: 'journal.readJournalDays', metadata: { from, to, cap: TODO_DONE_CAP, total: doneBody.total } })
    const forIds = [...new Set(open.map((x) => x.for_user_id).filter((x): x is string => !!x && x !== userId))]
    const { data: forPeople } = forIds.length ? await supabase.from('Contact').select('*').in('auth_user_id', forIds) : { data: [] }
    const forName = new Map<string, string>()
    for (const c of (forPeople ?? []) as { auth_user_id: string | null; Prénom: string | null; Nom: string | null }[]) {
      if (c.auth_user_id) forName.set(c.auth_user_id, [c.Prénom, c.Nom].filter(Boolean).join(' ').trim() || '—')
    }
    return { open, done, forName, doneEntries }
  })()
  const [{ links: linkRows, works, people, lookups, books }, laterRes, contactsRes, audioRes, carriedRes, stepBRes, todoRes] = await Promise.all([
    linksAndWorks,
    changedIds.length
      ? supabase
          .from('oeuvre_versions')
          // `*`: also `changed_via` / `approved_by` (oeuvre_version_author.sql) once live; before, the read still works.
          .select('*')
          .in('oeuvre_id', changedIds)
          .gte('changed_at', win.from)
          .order('changed_at', { ascending: true })
          .limit(4000)
      : Promise.resolve({ data: [] as Array<{ oeuvre_id: number; changed_at: string; snapshot: unknown }> }),
    // `select('*')`: the typed select parser rejects the accented `Prénom` column name.
    authorIds.length ? supabase.from('Contact').select('*').in('auth_user_id', authorIds) : Promise.resolve({ data: [] }),
    voiceIds.length
      ? supabase
          .from('voice_note')
          .select('id, audio_r2_key, subject, oeuvre_id, concept_id, process_id, condition_report_id, transcript')
          .in('id', voiceIds)
      : Promise.resolve({ data: [] as Array<VoiceNoteLinks & { id: string; audio_r2_key: string | null; transcript: string | null }> }),
    voiceIdsToCheck.length
      ? supabase.from('journal_entry').select('voice_note_id').in('voice_note_id', voiceIdsToCheck)
      : Promise.resolve({ data: [] as Array<{ voice_note_id: string | null }> }),
    stepB,
    todoP,
  ])
  // Wave 3 (Step B only): the entries on the other end of suites — the earlier note a suite answers, and the
  // later suites of an entry — with their day and their latest correction.
  const outgoing = (linkRows as Array<LinkRow & { target_entry_id?: number | null; relation?: string | null }>).filter(
    (l) => l.target_entry_id != null && l.relation === 'suite' && l.validated_at,
  )
  const otherIds = [...new Set([...outgoing.map((l) => Number(l.target_entry_id)), ...stepBRes.incoming.map((l) => Number(l.entry_id))])]
  const others = new Map<number, { id: number; day: string; created_at: string; body: string }>()
  if (otherIds.length) {
    const [othersRes, otherFixRes] = await Promise.all([
      supabase.from('journal_entry').select('id, event_on, created_at, body, hidden_at, review, author_id').in('id', otherIds),
      supabase.from('journal_entry').select('corrects_id, body, created_at, hidden_at').in('corrects_id', otherIds),
    ])
    const fix = latestCorrections(otherFixRes.data ?? [])
    for (const o of othersRes.data ?? []) {
      if (o.hidden_at && !isAdmin) continue
      // A team input waiting or refused shows only to its author (team_inputs.sql), quoted or not.
      if ((o.review === 'pending' || o.review === 'refused') && o.author_id !== userId) continue
      others.set(Number(o.id), { id: Number(o.id), day: String(o.event_on), created_at: o.created_at, body: fix.get(Number(o.id)) ?? o.body })
    }
  }
  const snippet = (t: string) => (t.length > 80 ? `${t.slice(0, 80)}…` : t)

  const titles = new Map<number, string | null>()
  const covers = new Map<number, string | null>()
  const current = new Map<number, Record<string, unknown>>()
  for (const w of works) {
    titles.set(w.OeuvreID as number, (w.Titre as string | null) ?? null)
    covers.set(w.OeuvreID as number, (w.txtImageNameLink as string | null) ?? null)
    current.set(w.OeuvreID as number, w)
  }
  /** An idea as the screens show it: its title, its glimpse and its work's cover (#68). */
  const ideaRef = (id: string) => {
    const info = ideaInfo.get(id)
    return { id, title: conceptTitles.get(id) ?? null, glimpse: info?.glimpse ?? null, cover: info?.workId != null ? covers.get(info.workId) ?? null : null }
  }

  // A suite drawn under its line carries its own `#` / `@` chips, as a line does (Pem 30/11, the Traquandi suite under
  // « Lettre à Monsieur Traquandi »: « hover doesn't work for either »). A suite usually sits on another day than this
  // read: its link rows, the works, ideas and people they name, and its pending `@` lookups are read here, with the
  // line's rules — validated links only, a « Privé » card left out for the team.
  type SuiteChips = Pick<JournalDayEntry, 'works' | 'concepts' | 'people' | 'books' | 'lookups'>
  const suiteChips = new Map<number, SuiteChips>()
  const suiteIds = [...new Set(stepBRes.incoming.map((l) => Number(l.entry_id)))].filter((id) => others.has(id))
  if (suiteIds.length) {
    const [suiteLinksRes, suiteLookupsRes] = await Promise.all([
      supabase.from('journal_entry_link').select('*').in('entry_id', suiteIds),
      readLookups(suiteIds),
    ])
    if (suiteLinksRes.error) await logError('journal read failed', suiteLinksRes.error, { source: 'journal.readJournalDays', metadata: { table: 'journal_entry_link (suites)', from, to } })
    if (suiteLookupsRes.error) await logError('journal read failed', suiteLookupsRes.error, { source: 'journal.readJournalDays', metadata: { table: 'name_lookups_for_entries (suites)', from, to } })
    const suiteLinks = ((suiteLinksRes.data ?? []) as LinkRow[]).filter((l) => l.validated_at)
    const needWorks = [...new Set(suiteLinks.map((l) => l.oeuvre_id).filter((x): x is number => x != null))].filter((id) => !titles.has(id))
    const needIdeas = [...new Set(suiteLinks.map((l) => l.concept_id).filter((x): x is string => !!x))].filter((id) => !conceptTitles.has(id))
    const suitePeopleIds = [...new Set(suiteLinks.map((l) => l.contact_id).filter((x): x is number => x != null).map(Number))]
    const needPeople = suitePeopleIds.filter((id) => !people.has(id))
    const needBooks = [...new Set(suiteLinks.map((l) => l.document_id).filter((x): x is string => !!x).map(String))].filter((id) => !books.has(id))
    const [moreWorks, moreIdeas, morePeople, moreBooks] = await Promise.all([
      needWorks.length ? supabase.from('Oeuvres').select('OeuvreID, Titre, txtImageNameLink').in('OeuvreID', needWorks) : Promise.resolve({ data: [] }),
      needIdeas.length ? supabase.from('concept').select('id, titre, description, notes, oeuvre_id').in('id', needIdeas) : Promise.resolve({ data: [] }),
      needPeople.length ? supabase.from('Contact').select('*').in('ContactID', needPeople) : Promise.resolve({ data: [] }),
      readBooks(needBooks),
    ])
    const suiteBooks = new Map([...books, ...moreBooks])
    for (const w of (moreWorks.data ?? []) as Array<Record<string, unknown>>) {
      titles.set(w.OeuvreID as number, (w.Titre as string | null) ?? null)
      covers.set(w.OeuvreID as number, (w.txtImageNameLink as string | null) ?? null)
    }
    for (const c of (moreIdeas.data ?? []) as Array<{ id: string; titre: string | null; description: string | null; notes: string | null; oeuvre_id: number | null }>) {
      conceptTitles.set(c.id, c.titre)
      ideaInfo.set(c.id, { glimpse: ideaGlimpse(c.description, c.notes), workId: c.oeuvre_id ?? null })
    }
    // The suites' ideas' covers, when their work is not read yet (only the ideas the suites name).
    const suiteIdeaIds = [...new Set(suiteLinks.map((l) => l.concept_id).filter((x): x is string => !!x))]
    const ideaWorks = [...new Set(suiteIdeaIds.map((id) => ideaInfo.get(id)?.workId).filter((x): x is number => x != null && !covers.has(x)))]
    const ideaWorksRes = ideaWorks.length ? await supabase.from('Oeuvres').select('OeuvreID, txtImageNameLink').in('OeuvreID', ideaWorks) : { data: [] }
    for (const w of (ideaWorksRes.data ?? []) as Array<Record<string, unknown>>) covers.set(w.OeuvreID as number, (w.txtImageNameLink as string | null) ?? null)
    const suitePeople = new Map(people)
    for (const c of (morePeople.data ?? []) as Array<Record<string, unknown>>) {
      if (!isAdmin && c.is_private === true) continue // « Privé »: as for the line's people above
      suitePeople.set(Number(c.ContactID), contactListLabel(c as Parameters<typeof contactListLabel>[0], { fallback: `#${c.ContactID}` }))
    }
    const suiteLookups = lookupsByEntry(suiteLookupsRes.data)
    for (const id of suiteIds) {
      const mine = suiteLinks.filter((l) => l.entry_id === id)
      suiteChips.set(id, {
        works: mine
          .filter((l) => l.oeuvre_id != null && titles.has(l.oeuvre_id))
          .map((l) => ({ id: l.oeuvre_id as number, title: titles.get(l.oeuvre_id as number) ?? null, thumb: covers.get(l.oeuvre_id as number) ?? null })),
        concepts: mine.filter((l) => l.concept_id != null).map((l) => ideaRef(l.concept_id as string)),
        people: mine
          .filter((l) => l.contact_id != null && suitePeople.has(Number(l.contact_id)))
          .map((l) => ({ id: Number(l.contact_id), name: suitePeople.get(Number(l.contact_id)) as string })),
        books: mine
          .filter((l) => l.document_id != null && suiteBooks.has(String(l.document_id)))
          .map((l) => ({ id: String(l.document_id), title: suiteBooks.get(String(l.document_id))!.title, author: suiteBooks.get(String(l.document_id))!.author })),
        lookups: suiteLookups.get(id) ?? [],
      })
    }
  }

  const conceptOptions = (conceptsRes.data ?? [])
    .filter((c) => (c.titre ?? '').trim())
    .map((c) => ({ id: c.id, title: (c.titre as string).trim(), glimpse: ideaGlimpse(c.description, c.notes) }))
    .sort((a, b) => a.title.localeCompare(b.title, 'fr', { sensitivity: 'base', numeric: true })) // A → Z (Pem 2026-11-23)

  const out = new Map<string, JournalDayExtras>()
  const dayOf = (day: string) => {
    let d = out.get(day)
    if (!d) {
      d = emptyDay(isAdmin, conceptOptions)
      out.set(day, d)
    }
    return d
  }
  for (let t = Date.parse(`${from}T12:00:00Z`), end = Date.parse(`${to}T12:00:00Z`); t <= end; t += 86_400_000) {
    dayOf(new Date(t).toISOString().slice(0, 10))
  }

  // Field changes: each version row is the work BEFORE a save; the state after is the next version row
  // of that work, or the current row. Grouped by the Paris day of the save.
  // Who made each change (badges, design 2026-11-23 WorkChangeBadges): one line per work per day, its authors
  // in order of their first change that day.
  type VersionRow = AuthorRow & { oeuvre_id: number; changed_at: string; snapshot: Record<string, unknown> }
  const laterRows = (laterRes.data ?? []) as unknown as VersionRow[]
  const authorContacts = new Map<string, AuthorContactRow>()
  for (const c of (contactsRes.data ?? []) as AuthorContactRow[]) if (c.auth_user_id) authorContacts.set(c.auth_user_id, c)
  {
    const missing = authorIdsOf(laterRows).filter((id) => !authorContacts.has(id))
    if (missing.length) {
      const { data } = await supabase.from('Contact').select('*').in('auth_user_id', missing)
      for (const c of (data ?? []) as AuthorContactRow[]) if (c.auth_user_id) authorContacts.set(c.auth_user_id, c)
    }
  }
  if (changedIds.length) {
    const byWork = new Map<number, VersionRow[]>()
    for (const v of laterRows) {
      const list = byWork.get(v.oeuvre_id) ?? []
      list.push(v)
      byWork.set(v.oeuvre_id, list)
    }
    const perDay = new Map<string, Map<number, Set<string>>>()
    const authorsPerDay = new Map<string, Map<number, ChangeAuthor[]>>()
    for (const oid of changedIds) {
      const list = byWork.get(oid) ?? []
      list.forEach((v, i) => {
        const day = calendarDayInParisFromIso(v.changed_at)
        if (!inRange(day) || !detailIds.get(day)?.has(oid)) return
        const after = list[i + 1]?.snapshot ?? current.get(oid) ?? null
        const fields = changedVersionFields(v.snapshot, after).map((c) => c.field)
        if (!fields.length) return
        const m = perDay.get(day) ?? new Map<number, Set<string>>()
        const s = m.get(oid) ?? new Set<string>()
        fields.forEach((f) => s.add(f))
        m.set(oid, s)
        perDay.set(day, m)
        const am = authorsPerDay.get(day) ?? new Map<number, ChangeAuthor[]>()
        const by = am.get(oid) ?? []
        addAuthor(by, authorOfRow(v, authorContacts))
        am.set(oid, by)
        authorsPerDay.set(day, am)
      })
    }
    for (const [day, m] of perDay) {
      const changes: JournalDayChange[] = [...m].map(([oid, s]) => ({
        oeuvre_id: oid,
        title: titles.get(oid) ?? null,
        fields: [...s],
        by: authorsPerDay.get(day)?.get(oid) ?? [],
      }))
      dayOf(day).changes = changes
    }
  }

  for (const [day, ids] of worksByDay) dayOf(day).changedWorks = ids.length

  // « ✓ Fait » — a reminder ticked in the run, on the day it was ticked (Pem 2026-11-30).
  for (const x of todoRes.done) {
    const day = calendarDayInParisFromIso(x.completed_at)
    if (!inRange(day)) continue
    const d = dayOf(day)
    d.todoDone = [...(d.todoDone ?? []), { key: `todo-${x.id}`, at: x.completed_at, text: x.text, entryId: x.entry_id == null ? null : Number(x.entry_id) }]
  }

  // Idea lines: one per idea and kind of change per day; the text saved five times that day is one line « ×5 ».
  {
    const ideaRows = (ideaChangesRes.data ?? []) as IdeaChangeRow[]
    const ideaIds = [...new Set(ideaRows.map((r) => r.concept_id))]
    const { data: ideaNames } = ideaIds.length ? await supabase.from('concept').select('id, titre').in('id', ideaIds) : { data: [] as Array<{ id: string; titre: string | null }> }
    const ideaTitle = new Map((ideaNames ?? []).map((c) => [c.id as string, (c.titre as string | null) ?? null]))
    const perDay = new Map<string, Map<string, JournalDayIdeaChange>>()
    for (const r of ideaRows) {
      const day = calendarDayInParisFromIso(r.changed_at)
      if (!inRange(day)) continue
      const k = `${r.concept_id}:${r.what}`
      const m = perDay.get(day) ?? new Map<string, JournalDayIdeaChange>()
      const prev = m.get(k)
      m.set(k, {
        key: `idea-${r.id}`,
        at: r.changed_at,
        conceptId: r.concept_id,
        title: ideaTitle.get(r.concept_id) ?? null,
        what: r.what as JournalDayIdeaChange['what'],
        to: r.to_value,
        count: (prev?.count ?? 0) + 1,
        by: r.changed_by,
        // Each change on its own (Journal idea cards, Pem 2026-11-29): the stream groups an idea's changes by session.
        changes: [...(prev?.changes ?? []), { at: r.changed_at, to: r.to_value, by: r.changed_by, mine: r.changed_by === userId }],
      })
      perDay.set(day, m)
    }
    for (const [day, m] of perDay) dayOf(day).ideaChanges = [...m.values()]
  }

  const names: Record<string, string> = {}
  for (const c of (contactsRes.data ?? []) as { auth_user_id: string | null; Prénom: string | null; Nom: string | null }[]) {
    if (c.auth_user_id) names[c.auth_user_id] = [c.Prénom, c.Nom].filter(Boolean).join(' ').trim() || '—'
  }
  for (const d of out.values())
    for (const x of d.ideaChanges ?? []) {
      x.by = x.by ? names[x.by] ?? null : null
      for (const c of x.changes ?? []) c.by = c.by ? names[c.by] ?? null : null
    }

  const audioKeys = new Map<string, string | null>()
  const voiceLinks = new Map<string, VoiceNoteLinks>()
  const liveWords = new Map<string, string | null>()
  for (const v of audioRes.data ?? []) {
    audioKeys.set(v.id, v.audio_r2_key)
    liveWords.set(v.id, v.transcript?.trim() || null)
    voiceLinks.set(v.id, {
      subject: v.subject,
      oeuvre_id: v.oeuvre_id,
      concept_id: v.concept_id,
      process_id: v.process_id,
      condition_report_id: v.condition_report_id,
    })
  }

  // A correction (`corrects_id`) is shown in place of its original, never as a card of its own.
  const latestFix = latestCorrections(rows)
  const fixRows = latestCorrectionRows(rows)

  const photoEntries = new Map<string, number>()
  const worksOf = (id: number) =>
    linkRows
      .filter((l) => l.entry_id === id && l.oeuvre_id != null && l.validated_at)
      .map((l) => ({ id: l.oeuvre_id as number, title: titles.get(l.oeuvre_id as number) ?? null, thumb: covers.get(l.oeuvre_id as number) ?? null }))
  const conceptsOf = (id: number) =>
    linkRows
      .filter((l) => l.entry_id === id && l.concept_id != null && l.validated_at)
      .map((l) => ideaRef(l.concept_id as string))
  const peopleOf = (id: number) =>
    linkRows
      .filter((l) => l.entry_id === id && l.contact_id != null && l.validated_at && people.has(Number(l.contact_id)))
      .map((l) => ({ id: Number(l.contact_id), name: people.get(Number(l.contact_id)) as string }))

  const booksOf = (id: number) =>
    linkRows
      .filter((l) => l.entry_id === id && l.document_id != null && l.validated_at && books.has(String(l.document_id)))
      .map((l) => ({ id: String(l.document_id), title: books.get(String(l.document_id))!.title, author: books.get(String(l.document_id))!.author }))

  // Team inputs (team_inputs.sql): a team member's input waits for Pem (`review`). Waiting or refused, it shows only to
  // its author, marked; Pem decides it in the « À décider » list, not in the stream. Parked shows greyed (RLS: Pem +
  // author). Its photo and its scan follow it.
  const reviewOf = (r: { review?: string | null }) => (r.review === 'pending' || r.review === 'parked' || r.review === 'refused' ? r.review : null)
  const heldFromMe = (r: { review?: string | null; author_id: string | null }) => {
    const v = reviewOf(r)
    return (v === 'pending' || v === 'refused') && r.author_id !== userId
  }
  const photoReview = new Map<string, JournalReview>()
  // Kaizen #43 slice 2: a photo locked with its line (only its author reads it — the read rules keep it from others).
  const photoPrivate = new Set<string>()
  const heldPhotos = new Set<string>()
  // Scans put in the Journal (« Mettre dans le Journal »: `document_id`, provenance 'ai'): the entry is the scan's one
  // card, drawn folded with « Ouvrir » (its pages); its name and file are read here, with the reader's own rights.
  const scanDocIds = [...new Set(rows.filter((r) => (r as { document_id?: string | null }).document_id && r.provenance === 'ai').map((r) => String((r as { document_id: string }).document_id)))]
  const scanDocs = new Map<string, { id: string; name: string; storagePath: string | null }>()
  if (scanDocIds.length) {
    const { data: docs } = await supabase.from('document').select('id, name, storage_path').in('id', scanDocIds)
    for (const d of docs ?? []) scanDocs.set(String(d.id), { id: String(d.id), name: String(d.name ?? ''), storagePath: d.storage_path ?? null })
  }
  for (const r of rows) {
    if (r.corrects_id != null || (r.hidden_at && !isAdmin)) continue
    // A photo's text is its entry (journal_step_b2.sql): drawn on the photo's card, never as a card of its own.
    const photoId = (r as { photo_id?: string | null }).photo_id
    if (photoId) {
      if (heldFromMe(r)) heldPhotos.add(photoId)
      else {
        photoEntries.set(photoId, r.id)
        if ((r as { visibility?: string }).visibility === 'private') photoPrivate.add(photoId)
        const v = reviewOf(r)
        if (v) photoReview.set(photoId, v)
      }
      continue
    }
    // A team scan's held entry stands for the scan card (lib/journal/scans.ts reads its mark), never a card of its own.
    // A scan put in the Journal (provenance 'ai') is the scan's one card: kept, with its document (`scanDoc`).
    const docId = (r as { document_id?: string | null }).document_id
    if (docId && r.provenance !== 'ai') continue
    if (heldFromMe(r)) continue
    const entry: JournalDayEntry = {
      id: r.id,
      created_at: r.created_at,
      event_on: r.event_on,
      event_precision: r.event_precision,
      event_circa: !!(r as { event_circa?: boolean }).event_circa,
      kind: r.kind,
      body: latestFix.get(r.id) ?? r.body,
      provenance: r.provenance,
      // The text shown is the latest correction: its own check state (a PC transcript stays « non vérifié »).
      verification: fixRows.get(r.id)?.verification ?? r.verification,
      textId: fixRows.get(r.id)?.id ?? r.id,
      pcProposal: (() => {
        const p = rows
          .filter((x) => x.corrects_id === r.id && x.hidden_at && (x.engine ?? '').endsWith('→ proposition') && x.verification === 'unverified' && !isPlaceholderText(x.body))
          .sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
        const shown = fixRows.get(r.id)?.body ?? r.body
        return p && p.body.trim() !== shown.trim() ? { id: Number(p.id), body: p.body } : null
      })(),
      pcTouched: rows.some((x) => x.corrects_id === r.id && (x.engine ?? '').startsWith('faster-whisper')),
      visibility: r.visibility,
      review: reviewOf(r),
      // The first text, under « voir le texte d'origine » — never a placeholder, never the same words again.
      original: latestFix.has(r.id) && !isPlaceholderText(r.body) && (latestFix.get(r.id) ?? '').trim() !== r.body.trim() ? r.body : null,
      scanDoc: docId ? scanDocs.get(String(docId)) ?? { id: String(docId), name: '', storagePath: null } : null,
      author: (r.author_id && names[r.author_id]) || '—',
      authorId: r.author_id ?? null,
      mine: r.author_id === userId,
      decided: !!(r as { reviewed_at?: string | null }).reviewed_at || r.review === 'parked' || r.review === 'refused',
      hidden: !!r.hidden_at,
      voiceNoteId: r.voice_note_id ?? null,
      audioKey: r.voice_note_id ? audioKeys.get(r.voice_note_id) ?? null : null,
      voiceLinks: r.voice_note_id ? voiceLinks.get(r.voice_note_id) ?? null : null,
      engine: fixRows.get(r.id)?.engine ?? r.engine ?? null,
      liveWords: r.voice_note_id ? liveWords.get(r.voice_note_id) ?? null : null,
      works: linkRows
        .filter((l) => l.entry_id === r.id && l.oeuvre_id != null && l.validated_at)
        .map((l) => ({ id: l.oeuvre_id as number, title: titles.get(l.oeuvre_id as number) ?? null, thumb: covers.get(l.oeuvre_id as number) ?? null })),
      concepts: (() => {
        const ids = linkRows.filter((l) => l.entry_id === r.id && l.concept_id != null && l.validated_at).map((l) => l.concept_id as string)
        // A voice note linked to an idea through « Relier » (`voice_note.concept_id`) shows it as a chip too (Kaizen
        // #82: « no way to see that it's already linked to an idea »); only an idea the reader can read.
        const voiceIdea = r.voice_note_id ? voiceLinks.get(r.voice_note_id)?.concept_id : null
        if (voiceIdea && conceptTitles.has(voiceIdea) && !ids.includes(voiceIdea)) ids.push(voiceIdea)
        return ids.map(ideaRef)
      })(),
      people: peopleOf(r.id),
      books: booksOf(r.id),
      lookups: lookups.get(r.id) ?? [],
      labels: stepBRes.labels.filter((l) => Number(l.entry_id) === r.id).map((l) => ({ id: Number(l.id), label: l.label })),
      reminder: (() => {
        const x = todoRes.open.find((t) => Number(t.journal_entry_id) === r.id)
        if (!x) return null
        const forUser = x.for_user_id ?? x.author_id
        return {
          id: Number(x.id),
          due: x.due_at ? calendarDayInParisFromIso(x.due_at) : null,
          forUserId: forUser,
          forMe: forUser === userId,
          byMe: x.author_id === userId,
          forName: forUser && forUser !== userId ? todoRes.forName.get(forUser) ?? null : null,
        }
      })(),
      reminderDone: todoRes.doneEntries.has(r.id) && !todoRes.open.some((t) => Number(t.journal_entry_id) === r.id),
      suiteOf: (() => {
        const l = outgoing.find((x) => x.entry_id === r.id)
        const o = l ? others.get(Number(l.target_entry_id)) : undefined
        return o ? { id: o.id, day: o.day, snippet: snippet(o.body) } : null
      })(),
      suites: stepBRes.incoming
        .filter((l) => Number(l.target_entry_id) === r.id)
        .map((l) => others.get(Number(l.entry_id)))
        .filter((o): o is { id: number; day: string; created_at: string; body: string } => !!o)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((o) => ({ ...o, ...(suiteChips.get(o.id) ?? {}) })),
      // The PC's suggestions (✦). A team member's suggested links (team_inputs.sql) are decided in « À décider ».
      // The PC's suggestions (✦) go to Pem only (Kaizen #69, Pem 2026-12-01: the team cannot decide them): a work, an idea,
      // or a person it found by name. A book proposal is a follow-up (no screen draws one yet).
      proposals: !isAdmin
        ? []
        : linkRows
        .filter(
          (l) =>
            l.entry_id === r.id && l.proposed_by === 'ai' && !l.validated_at && !l.rejected_at &&
            (l.oeuvre_id != null || l.concept_id != null || (l.contact_id != null && people.has(Number(l.contact_id)))),
        )
        .map((l) => ({
          linkId: l.id,
          workId: l.oeuvre_id,
          conceptId: l.concept_id,
          contactId: l.contact_id != null ? Number(l.contact_id) : null,
          title:
            l.oeuvre_id != null
              ? titles.get(l.oeuvre_id) ?? null
              : l.contact_id != null
                ? people.get(Number(l.contact_id)) ?? null
                : conceptTitles.get(l.concept_id as string) ?? null,
          // A work: its cover. An idea: its work's cover and its glimpse, so a guess can be judged without opening it (#68).
          thumb: l.oeuvre_id != null ? covers.get(l.oeuvre_id) ?? null : l.concept_id ? ideaRef(l.concept_id).cover : null,
          glimpse: l.oeuvre_id == null && l.concept_id ? ideaRef(l.concept_id).glimpse : null,
        })),
    }
    dayOf(r.event_on).entries.push(entry)
  }

  const withEntry = new Set([
    ...carriedHere,
    ...(carriedRes.data ?? []).map((r) => r.voice_note_id).filter((v): v is string => !!v),
  ])
  for (const { audio_r2_key, user_id, ...v } of voiceRows) {
    dayOf(calendarDayInParisFromIso(v.created_at)).voices.push({
      ...v,
      audioKey: audio_r2_key,
      author: names[user_id] || '—',
      authorId: user_id,
      mine: user_id === userId,
      hasEntry: withEntry.has(v.id),
      idea: v.concept_id && conceptTitles.has(v.concept_id) ? ideaRef(v.concept_id) : null,
    })
  }

  for (const k of creationRows) {
    const item: JournalDayCreation = {
      id: k.id,
      created_at: k.created_at,
      title: k.title,
      body: k.body ?? '',
      author: (k.author_id && names[k.author_id]) || '—',
      authorId: k.author_id ?? null,
      done: !!k.done_at,
      works: (k.work_ids ?? []) as number[],
    }
    dayOf(calendarDayInParisFromIso(k.created_at)).creation.push(item)
  }

  for (const { author_id, hidden_at, ...p } of inspirationRows) {
    // Removed with its text (journal_step_b2.sql): hidden, never gone — only an admin sees it, to bring it back.
    if (hidden_at && !isAdmin) continue
    if (heldPhotos.has(p.id)) continue
    const entryId = photoEntries.get(p.id) ?? null
    dayOf(String(p.day)).inspirations.push({
      ...p,
      conceptTitle: p.concept_id ? conceptTitles.get(p.concept_id) ?? null : null,
      author: names[author_id] || '—',
      authorId: author_id,
      mine: author_id === userId,
      private: photoPrivate.has(p.id),
      entryId,
      testLabelId: entryId != null ? stepBRes.labels.find((l) => Number(l.entry_id) === entryId && l.label === TEST_LABEL)?.id ?? null : null,
      hidden: !!hidden_at,
      review: photoReview.get(p.id) ?? null,
      meta: (p as { meta?: Record<string, unknown> | null }).meta ?? null,
      works: entryId != null ? worksOf(entryId) : [],
      concepts: entryId != null ? conceptsOf(entryId) : [],
      people: entryId != null ? peopleOf(entryId) : [],
      lookups: entryId != null ? lookups.get(entryId) ?? [] : [],
    })
  }

  // A batch note (one line per work, same author, same text, same instant — selection batchEdit) is one remark
  // on the day page, listing its works, not one card per work (Pem 2026-11-29 « group them »).
  const batchKey = (n: RemarkRow) => (n.oeuvre_id != null ? `${n.author_id ?? ''}|${n.created_at}|${n.body}` : null)
  const batches = new Map<string, RemarkRow[]>()
  for (const n of remarkRows) {
    const k = batchKey(n)
    if (k) batches.set(k, [...(batches.get(k) ?? []), n])
  }
  for (const n of remarkRows) {
    const k = batchKey(n)
    const group = k ? batches.get(k) ?? [] : []
    if (group.length > 1 && group[0].id !== n.id) continue
    const remark: JournalDayRemark = {
      id: n.id,
      created_at: n.created_at,
      body: n.body,
      imageKey: n.image_key,
      oeuvreId: n.oeuvre_id,
      workTitle: n.oeuvre_id != null ? titles.get(n.oeuvre_id) ?? null : null,
      workThumb: n.oeuvre_id != null ? covers.get(n.oeuvre_id) ?? null : null,
      conceptId: n.concept_id,
      conceptTitle: n.concept_id ? conceptTitles.get(n.concept_id) ?? null : null,
      author: (n.author_id && names[n.author_id]) || '—',
      authorId: n.author_id ?? null,
      ...(group.length > 1
        ? { batchWorks: group.map((g) => ({ id: g.oeuvre_id as number, title: titles.get(g.oeuvre_id as number) ?? null, thumb: covers.get(g.oeuvre_id as number) ?? null })) }
        : {}),
    }
    dayOf(calendarDayInParisFromIso(n.created_at)).remarks.push(remark)
  }

  // Touches of the run (People.md §4): read from `moment`, never copied into the notebook. Day precision only,
  // not replaced; RLS hides private moments from non-admins. Private cards are dropped for non-admins.
  // `entries: false` (an idea's own desk) skips it.
  if (withEntries) {
    const loose = supabase as unknown as { from: (t: string) => any }
    const momRes = await loose
      .from('moment')
      .select('id, happened_on, kind, summary, circa')
      .eq('precision', 'day')
      .is('replaced_by', null)
      .gte('happened_on', from)
      .lte('happened_on', to)
      .order('id', { ascending: true })
      .limit(400)
    if (momRes.error) {
      await logError('journal read failed', momRes.error, { source: 'journal.readJournalDays', metadata: { table: 'moment', from, to } })
    } else {
      if ((momRes.data ?? []).length >= 400) await logError('journal read hit its row cap', new Error('moment'), { source: 'journal.readJournalDays', metadata: { table: 'moment', from, to, cap: 400 } })
      const moms = (momRes.data ?? []) as Array<{ id: number; happened_on: string; kind: string; summary: string | null; circa: boolean | null }>
      const ids = moms.map((m) => m.id)
      if (ids.length) {
        const [mpRes, mwRes] = await Promise.all([
          loose.from('moment_person').select('moment_id, contact_id').in('moment_id', ids).limit(2000),
          // `*`: role arrives with provenance_step.sql; a work only named in a step's note (« cité ») is not the moment's work.
          loose.from('moment_work').select('*').in('moment_id', ids).is('role', null).limit(2000),
        ])
        const mp = (mpRes.error ? [] : mpRes.data ?? []) as Array<{ moment_id: number; contact_id: number }>
        const mw = (mwRes.error ? [] : mwRes.data ?? []) as Array<{ moment_id: number; oeuvre_id: number }>
        const cIds = [...new Set(mp.map((r) => Number(r.contact_id)))]
        const wIds = [...new Set(mw.map((r) => Number(r.oeuvre_id)))]
        const [cRes, wRes] = await Promise.all([
          cIds.length ? supabase.from('Contact').select('*').in('ContactID', cIds) : Promise.resolve({ data: [] }),
          wIds.length ? supabase.from('Oeuvres').select('OeuvreID, Titre, txtImageNameLink, production_origin, deleted_at').in('OeuvreID', wIds) : Promise.resolve({ data: [] }),
        ])
        const cNames = new Map<number, string>()
        const privateIds = new Set<number>()
        for (const c of (cRes.data ?? []) as Array<Record<string, unknown>>) {
          if (!isAdmin && c.is_private === true) { privateIds.add(Number(c.ContactID)); continue } // private card: same as invisible
          cNames.set(Number(c.ContactID), contactListLabel(c as Parameters<typeof contactListLabel>[0], { fallback: `#${c.ContactID}` }))
        }
        const wMap = new Map<number, { title: string | null; thumb: string | null; origin: 'new' | 'found' | null }>()
        const binned = new Set<number>()
        type WorkRow = { OeuvreID: number; Titre: string | null; txtImageNameLink: string | null; production_origin: string | null; deleted_at: string | null }
        for (const w of (wRes.data ?? []) as WorkRow[]) {
          if (w.deleted_at) binned.add(w.OeuvreID)
          const origin = w.production_origin === 'new' || w.production_origin === 'found' ? w.production_origin : null
          wMap.set(w.OeuvreID, { title: w.Titre ?? null, thumb: w.txtImageNameLink ?? null, origin })
        }
        for (const m of moms) {
          if (!inRange(m.happened_on)) continue
          // A touch with a private person is hidden whole from non-admins: its summary is about that person.
          if (mp.some((r) => r.moment_id === m.id && privateIds.has(Number(r.contact_id)))) continue
          const item: JournalDayMoment = {
            id: m.id,
            kind: m.kind,
            on: String(m.happened_on).slice(0, 10),
            circa: !!m.circa,
            summary: m.summary,
            people: mp.filter((r) => r.moment_id === m.id && cNames.has(Number(r.contact_id))).map((r) => ({ id: Number(r.contact_id), name: cNames.get(Number(r.contact_id)) as string })),
            works: mw
              // « Œuvre ajoutée » (WorksAddedMoments.md): a binned work leaves the day with its moment.
              .filter((r) => r.moment_id === m.id && wMap.has(Number(r.oeuvre_id)) && !(m.kind === 'work_added' && binned.has(Number(r.oeuvre_id))))
              .map((r) => ({ id: Number(r.oeuvre_id), ...(wMap.get(Number(r.oeuvre_id)) as { title: string | null; thumb: string | null; origin: 'new' | 'found' | null }) })),
          }
          if (m.kind === 'work_added' && !item.works.length) continue
          dayOf(m.happened_on).moments?.push(item)
        }
      }
    }
  }

  // Document scans made in the run (lib/journal/scans.ts): the Vault scan and the PC's reading of it, read only.
  if (withEntries) {
    for (const [day, scans] of await readScansByDay(supabase, win.from, win.to, { userId, isAdmin })) {
      if (!inRange(day)) continue
      dayOf(day).scans = scans
    }
    // « Lu · title »: books read on a firm day of the run (lib/journal/readings.ts), read only.
    for (const [day, readings] of await readReadingsByDay(supabase, from, to, isAdmin)) {
      if (!inRange(day)) continue
      dayOf(day).readings = readings
    }
    // Research notes dated in the run (lib/journal/research.ts), read only.
    for (const [day, notes] of await readResearchByDay(supabase, from, to)) {
      if (!inRange(day)) continue
      dayOf(day).research = notes
    }

    // Stream colours (stream_mark.sql): one read for the run's items, after their ids are known. A voice line is
    // coloured through its voice note, a scan / research note through its document.
    const ids = { entries: [] as number[], voices: [] as string[], documents: [] as string[] }
    for (const x of out.values()) {
      // A scan put in the Journal is coloured through its document, like its card was (stream_mark.sql refuses an entry
      // that carries `document_id`).
      for (const e of x.entries) e.voiceNoteId ? ids.voices.push(e.voiceNoteId) : e.scanDoc ? ids.documents.push(e.scanDoc.id) : ids.entries.push(e.id)
      for (const v of x.voices) ids.voices.push(v.id)
      for (const s of x.scans ?? []) ids.documents.push(s.id)
      for (const n of x.research ?? []) ids.documents.push(n.id)
    }
    if (ids.entries.length || ids.voices.length || ids.documents.length) {
      const marks = await readStreamMarks(supabase, ids, { userId, names })
      for (const x of out.values()) {
        for (const e of x.entries) {
          const m = e.voiceNoteId ? marks.voice.get(e.voiceNoteId) : e.scanDoc ? marks.document.get(e.scanDoc.id) : marks.entry.get(e.id)
          if (m) e.marks = m
        }
        for (const v of x.voices) {
          const m = marks.voice.get(v.id)
          if (m) v.marks = m
        }
        for (const s of x.scans ?? []) {
          const m = marks.document.get(s.id)
          if (m) s.marks = m
        }
        for (const n of x.research ?? []) {
          const m = marks.document.get(n.id)
          if (m) n.marks = m
        }
      }
    }
  }

  return out
}
