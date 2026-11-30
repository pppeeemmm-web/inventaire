'use server'

// The Production board's columns (`work_action_type`) — the door for « add a column » / « delete a column »
// (BuildingPrinciples 2). The board used to write the table from the browser. Runs as the signed-in team
// member (RLS applies). A column that still holds tasks is refused here (with its count) and by the database
// (`work_action.action_type_id` ON DELETE RESTRICT, supabase/sql/work_action_type_restrict.sql).
// The readers refresh themselves: the board calls its own reload, the browser cache is cleared by the caller.

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'

export type ActionTypeResult =
  | { ok: true }
  | { error: 'auth' | 'bad_input' | 'not_found' }
  | { error: 'in_use'; count: number }
  | { error: 'db'; message: string }

/** The « automation » choices of the column manager (FIELD_OPTIONS in Production.tsx). */
const FIELD_KEYS = new Set(['Encadree', 'Montee', 'Exposable', 'Catalogué'])
const COLOR_RE = /^#[0-9a-f]{6}$/i
const LABEL_MAX = 80

async function team() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: isTeam } = await supabase.rpc('is_team')
  return isTeam ? supabase : null
}

export async function addActionType(input: { label: string; color: string; fieldKey: string | null }): Promise<ActionTypeResult> {
  const label = String(input?.label ?? '').trim()
  const color = String(input?.color ?? '')
  const fieldKey = input?.fieldKey ? String(input.fieldKey) : null
  if (!label || label.length > LABEL_MAX || !COLOR_RE.test(color)) return { error: 'bad_input' }
  if (fieldKey != null && !FIELD_KEYS.has(fieldKey)) return { error: 'bad_input' }
  const supabase = await team()
  if (!supabase) return { error: 'auth' }

  // The new column goes last: after the highest sort_order the database holds.
  const { data: last, error: lErr } = await supabase
    .from('work_action_type').select('sort_order').order('sort_order', { ascending: false }).limit(1).maybeSingle()
  if (lErr) return { error: 'db', message: lErr.message }
  const sortOrder = last?.sort_order == null ? 0 : Number(last.sort_order) + 1

  const { error } = await supabase.from('work_action_type').insert({ label, color, field_key: fieldKey, sort_order: sortOrder })
  if (error) {
    await logError('Production column not added', error, { source: 'production.addActionType', metadata: { label } })
    return { error: 'db', message: error.message }
  }
  return { ok: true }
}

export async function deleteActionType(id: number): Promise<ActionTypeResult> {
  if (!Number.isInteger(id) || id <= 0) return { error: 'bad_input' }
  const supabase = await team()
  if (!supabase) return { error: 'auth' }

  const { count, error: cErr } = await supabase
    .from('work_action').select('id', { count: 'exact', head: true }).eq('action_type_id', id)
  if (cErr) return { error: 'db', message: cErr.message }
  if (count) return { error: 'in_use', count }

  const { data: gone, error } = await supabase.from('work_action_type').delete().eq('id', id).select('id')
  // The database refuses too (work_action_type_restrict.sql): a task added between the count and the delete.
  if (error?.code === '23503') {
    const { count: now } = await supabase
      .from('work_action').select('id', { count: 'exact', head: true }).eq('action_type_id', id)
    return { error: 'in_use', count: now ?? 1 }
  }
  if (error) {
    await logError('Production column not deleted', error, { source: 'production.deleteActionType', metadata: { id } })
    return { error: 'db', message: error.message }
  }
  if (!gone?.length) return { error: 'not_found' }
  return { ok: true }
}
