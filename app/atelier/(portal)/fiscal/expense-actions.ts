'use server'

// Expenses (`expense`) — the door for the Fiscal expense form (BuildingPrinciples 2 and 6). The form used to
// write the table from the browser. Runs as the signed-in team member (RLS « expense: team all » applies);
// returns the one row that changed, no whole-Atelier refresh. The work links (`expense_oeuvre`, admin) stay
// with `setExpenseWorkLinks` in cost-actions.ts, called after this door: two steps, as before.
// Supply orders create their own « Facture » expense in stock/supply-order-actions.ts.

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'

export type ExpenseRow = {
  id: number
  date: string
  libelle: string
  category: string | null
  type: 'bill' | 'receipt' | 'docket' | 'other' | null
  contact_id: number | null
  montant_ht: number | null
  tva_rate: number | null
  montant_ttc: number
  notes: string | null
  receipt_ref: string | null
  fiscal_year: number | null
}

export type ExpenseInput = {
  date: string
  libelle: string | null
  category: string | null
  type: string | null
  contact_id: number | null
  montant_ht: number | null
  tva_rate: number | null
  montant_ttc: number
  notes: string | null
  receipt_ref: string | null
}

type Err = { error: 'auth' | 'bad_date' | 'bad_amount' | 'bad_input' | 'not_found' } | { error: 'db'; message: string }

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const TYPES = new Set(['bill', 'receipt', 'docket', 'other'])

async function team() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: isTeam } = await supabase.rpc('is_team')
  return isTeam ? supabase : null
}

const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null)
const numOrNull = (v: unknown): number | null | undefined => {
  if (v == null) return null
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

/** Create (`id` null) or change one expense; returns the saved row. */
export async function saveExpense(id: number | null, input: ExpenseInput): Promise<{ ok: true; expense: ExpenseRow } | Err> {
  if (id != null && (!Number.isInteger(id) || id <= 0)) return { error: 'bad_input' }
  const date = String(input?.date ?? '')
  if (!ISO_DAY.test(date) || Number.isNaN(Date.parse(date))) return { error: 'bad_date' }
  if (typeof input.montant_ttc !== 'number' || !Number.isFinite(input.montant_ttc)) return { error: 'bad_amount' }
  const ht = numOrNull(input.montant_ht)
  const tva = numOrNull(input.tva_rate)
  if (ht === undefined || tva === undefined) return { error: 'bad_amount' }
  const type = input.type || 'receipt'
  if (!TYPES.has(type)) return { error: 'bad_input' }
  if (input.contact_id != null && (!Number.isInteger(input.contact_id) || input.contact_id <= 0)) return { error: 'bad_input' }

  const supabase = await team()
  if (!supabase) return { error: 'auth' }

  const payload = {
    date,
    // The list and the Overview filter on fiscal_year: always the year of the date.
    fiscal_year: Number(date.slice(0, 4)),
    libelle: text(input.libelle),
    category: text(input.category),
    type,
    contact_id: input.contact_id ?? null,
    montant_ht: ht,
    tva_rate: tva ?? 0,
    montant_ttc: input.montant_ttc,
    notes: text(input.notes),
    receipt_ref: text(input.receipt_ref),
  }

  const q = id == null
    ? supabase.from('expense').insert(payload).select().maybeSingle()
    : supabase.from('expense').update(payload).eq('id', id).select().maybeSingle()
  const { data, error } = await q
  if (error) {
    await logError('Expense not saved', error, { source: 'fiscal.saveExpense', metadata: { id } })
    return { error: 'db', message: error.message }
  }
  if (!data) return { error: 'not_found' }
  return { ok: true, expense: data as ExpenseRow }
}

/** Delete one expense. Its work links go with it; files and supply orders pointing to it are unlinked (database). */
export async function deleteExpense(id: number): Promise<{ ok: true } | Err> {
  if (!Number.isInteger(id) || id <= 0) return { error: 'bad_input' }
  const supabase = await team()
  if (!supabase) return { error: 'auth' }
  const { data: gone, error } = await supabase.from('expense').delete().eq('id', id).select('id')
  if (error) {
    await logError('Expense not deleted', error, { source: 'fiscal.deleteExpense', metadata: { id } })
    return { error: 'db', message: error.message }
  }
  if (!gone?.length) return { error: 'not_found' }
  return { ok: true }
}
