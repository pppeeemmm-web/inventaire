// « À faire » — the shapes the reminder doors return (supabase/sql/reminders_todo.sql, live 2026-11-30).
// A row is a plain reminder (`studio_task` kind 'rappel', on a Journal line) or an open Pipeline reminder.

export type TodoGroup = 'late' | 'today' | 'tomorrow' | 'week' | 'later' | 'none'
export type TodoFilter = 'all' | 'me' | 'given' | 'pipe'

export type TodoRow = {
  source: 'rappel' | 'pipeline'
  /** studio_task id (rappel) or suivi_reminder uuid (pipeline), as text. */
  id: string
  text: string
  /** YYYY-MM-DD (Paris day) or null = no date. */
  due: string | null
  grp: TodoGroup
  for_user_id: string | null
  author_id: string | null
  entry_id: number | null
  /** The Journal line's day (rappel), so the card can open it. */
  entry_day: string | null
  process_id: string | null
  process_name: string | null
  /** Its Journal line is locked (only its author reads it) — private_reminders.sql. */
  private?: boolean
}

/** Per group, plus (v3) the caller's own late / today reminders and those given to them — asked of the database. */
export type TodoCounts = Record<'open' | TodoGroup, number> & { mine_late?: number; mine_today?: number; given_to_me?: number }

/** A team member a reminder can be for. */
export type TodoPerson = { contactId: number; userId: string; name: string }

export type TodoList = {
  counts: TodoCounts
  rows: TodoRow[]
  /** The caller's account id (« moi »). */
  me: string | null
  team: TodoPerson[]
  /** The read failed: the list is empty because it could not be read, not because nothing is open. */
  failed?: boolean
}

export const EMPTY_TODO_COUNTS: TodoCounts = { open: 0, late: 0, today: 0, tomorrow: 0, week: 0, later: 0, none: 0 }

/** Door refusals, as the database names them (each has copy `todo_err_<code>`). */
export type TodoError = 'not_allowed' | 'private_for_other' | 'private' | 'held' | 'closed' | 'not_team' | 'empty' | 'exists' | 'not_found' | 'failed'

export type TodoWrite = { ok: true; changed: boolean } | { ok: false; error: TodoError }

export function todoErrorOf(message: string | undefined): TodoError {
  const m = message ?? ''
  // A unique-index refusal (one open reminder per line, v3) reads as « exists ».
  if (m.includes('studio_task_rappel_one_open_uq')) return 'exists'
  for (const code of ['not_allowed', 'private_for_other', 'private', 'held', 'closed', 'not_team', 'empty', 'exists', 'not_found'] as const) if (m.includes(code)) return code
  return 'failed'
}

export const TODO_GROUPS: TodoGroup[] = ['late', 'today', 'tomorrow', 'week', 'later', 'none']
