'use server'

import { revalidateTag } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { SuiviReminderListRow } from '@/lib/types/database'
import { contactDisplayName } from '@/lib/session-user'
import { insertPickedLinks, type PickedLink } from '@/lib/journal/picked-links'
import { worksMentioned } from '@/lib/journal/works-mentioned'
import { logError } from '@/lib/error-reporter/server'
import { EMPTY_TODO_COUNTS, todoErrorOf, type TodoCounts, type TodoFilter, type TodoList, type TodoPerson, type TodoRow, type TodoWrite } from '@/lib/todo'

export async function revalidateRemindersTag() {
  revalidateTag('reminders')
}

/** RLS-scoped unread Pipeline reminder count (session-bound; `userId` reserved for future cache keys).
 *  Its prop (`reminderCount`) reaches OverviewTab unread; the « À faire » counts come from `todo_list`. */
export async function getUnreadReminderCountCached(userId: string): Promise<number> {
  void userId
  const supabase = await createClient()
  const { count, error } = await supabase
    .from('suivi_reminder')
    .select('id', { count: 'exact', head: true })
    .eq('lu', false)
  if (error) {
    console.error('[atelier reminder count]', error.message)
    return 0
  }
  return count ?? 0
}

// The reminder doors are newer than the generated types (gen:types runs from the main checkout).
type Rpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>
const rpc = (supabase: Awaited<ReturnType<typeof createClient>>) =>
  (supabase.rpc as unknown as Rpc).bind(supabase)

/** The « À faire » list (desk card, phone section): rows by date, undated last; counts per group; the team for « Pour ». */
export async function listTodo(filter: TodoFilter = 'all', limit = 200): Promise<TodoList> {
  const supabase = await createClient()
  const [list, who] = await Promise.all([
    rpc(supabase)('todo_list', { p_filter: filter, p_limit: Math.min(Math.max(limit, 1), 500) }),
    readTeam(supabase),
  ])
  if (list.error) console.error('[atelier todo list]', list.error.message)
  const body = (list.data ?? {}) as { counts?: Partial<TodoCounts>; rows?: TodoRow[] }
  return { counts: { ...EMPTY_TODO_COUNTS, ...(body.counts ?? {}) }, rows: body.rows ?? [], ...who, ...(list.error ? { failed: true } : {}) }
}

/** Who « Pour » can name (team members with an account) and who asks — the Journal's « → Rappel » panel. */
export async function todoTeam(): Promise<{ me: string | null; team: TodoPerson[] }> {
  return readTeam(await createClient())
}

async function readTeam(supabase: Awaited<ReturnType<typeof createClient>>): Promise<{ me: string | null; team: TodoPerson[] }> {
  const [user, team] = await Promise.all([
    supabase.auth.getUser(),
    // `*`: the typed select parser rejects the accented `Prénom` column name.
    supabase.from('Contact').select('*').eq('is_team_member', true).not('auth_user_id', 'is', null).limit(50),
  ])
  const people: TodoPerson[] = (team.data ?? [])
    .map((c) => ({ contactId: c.ContactID, userId: c.auth_user_id as string, name: contactDisplayName(c) ?? `#${c.ContactID}` }))
    .sort((a, b) => a.name.localeCompare(b.name))
  return { me: user.data.user?.id ?? null, team: people }
}

/** « + Rappel » on the card: the door writes a new Journal line with this text (all or nothing); then, like any typed
 *  line (`createJournalEntry`), its `#12` work mentions and the `#` / `@` picks become links of that line (principle 13). */
export async function addReminder(input: { text: string; due?: string | null; forContactId?: number | null; links?: PickedLink[]; private?: boolean }): Promise<TodoWrite & { linkError?: string }>
/** « ⏰ → Rappel » on an existing line: nothing is typed — no text, no links (the line keeps its own); the reminder
 *  follows the line's lock (private_reminders.sql R2). */
export async function addReminder(input: { entryId: number; due?: string | null; forContactId?: number | null }): Promise<TodoWrite>
export async function addReminder(input: {
  text?: string; due?: string | null; forContactId?: number | null; entryId?: number; links?: PickedLink[]; private?: boolean
}): Promise<TodoWrite & { linkError?: string }> {
  // One door per shape: links never ride with an existing line (they would be silently dropped — principle 3).
  if (input.entryId != null && (input.text || input.links?.length)) return { ok: false, error: 'failed' }
  const supabase = await createClient()
  const { data, error } = await rpc(supabase)('reminder_add', {
    p_text: input.text ?? null, p_due: input.due || null, p_for_contact: input.forContactId ?? null, p_entry: input.entryId ?? null,
    // A typed reminder is private unless « Équipe » is chosen (Pem 01/12); ignored on an existing line.
    p_private: input.private ?? true,
  })
  if (error) return { ok: false, error: todoErrorOf(error.message) }
  if (input.entryId != null) return { ok: true, changed: true }

  const entryId = Number((data as { entry_id?: number } | null)?.entry_id ?? 0)
  const { data: u } = await supabase.auth.getUser()
  if (!(entryId > 0) || !u.user) return { ok: true, changed: true, linkError: 'no_entry' }
  const works = await worksMentioned(supabase, input.text ?? '')
  if (works.length) {
    const now = new Date().toISOString()
    const { error: linkErr } = await supabase.from('journal_entry_link').insert(
      works.map((oeuvre_id) => ({ entry_id: entryId, oeuvre_id, created_by: u.user.id, proposed_by: 'pem', validated_at: now })),
    )
    if (linkErr) await logError('reminder line work links failed', linkErr, { source: 'todo.addReminder', metadata: { id: entryId } })
  }
  const linkError = input.links?.length ? await insertPickedLinks(supabase, entryId, u.user.id, input.links, 'todo.addReminder') : undefined
  return linkError ? { ok: true, changed: true, linkError } : { ok: true, changed: true }
}

/** Change the date / the person (both always sent: null = no date / for its author). */
export async function setReminder(id: number, due: string | null, forContactId: number | null): Promise<TodoWrite> {
  const supabase = await createClient()
  const { data, error } = await rpc(supabase)('reminder_set', { p_id: id, p_due: due || null, p_for_contact: forContactId })
  if (error) return { ok: false, error: todoErrorOf(error.message) }
  return { ok: true, changed: Boolean((data as { changed?: boolean } | null)?.changed) }
}

/** ✓ (done) and ↩ (undo) on a plain reminder. A Pipeline reminder goes through `markSuiviReminderRead`. */
export async function doneReminder(id: number, done = true): Promise<TodoWrite> {
  const supabase = await createClient()
  const { data, error } = await rpc(supabase)('reminder_done', { p_id: id, p_done: done })
  if (error) return { ok: false, error: todoErrorOf(error.message) }
  return { ok: true, changed: Boolean((data as { changed?: boolean } | null)?.changed) }
}

export async function listUnreadSuiviReminders(limit: number): Promise<SuiviReminderListRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('suivi_reminder')
    .select('id, process_id, etape_id, message, remind_at, lu')
    .eq('lu', false)
    .order('remind_at', { ascending: true })
    .limit(Math.min(Math.max(limit, 1), 500))
  if (error) {
    console.error('[atelier reminder list]', error.message)
    return []
  }
  return (data ?? []) as SuiviReminderListRow[]
}

export async function markSuiviReminderRead(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient()
  const { error } = await supabase.from('suivi_reminder').update({ lu: true }).eq('id', id)
  if (error) return { ok: false, error: error.message }
  await revalidateRemindersTag()
  return { ok: true }
}

export async function insertSuiviReminder(input: {
  process_id: string
  message: string
  remind_at: string
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createClient()
  const { error } = await supabase.from('suivi_reminder').insert({
    process_id: input.process_id,
    message: input.message,
    remind_at: input.remind_at,
  })
  if (error) return { ok: false, error: error.message }
  await revalidateRemindersTag()
  return { ok: true }
}
