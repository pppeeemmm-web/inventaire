'use server'

// Livre des recettes (FreezeSteps.md step 8) — read only. One server read per page: the year's payments
// (paid in the year, or refunded in the year) → their order (ref, payer) → the order's works.
// The month / year totals are summed here over every line of the year, never from the page the screen
// holds (BuildingPrinciples 7; no SQL in this step, so no database aggregate).

import { createClient } from '@/lib/supabase/server'
import { inChunks } from '@/lib/supabase/in-chunks'
import { contactListLabel } from '@/lib/contacts/contact-display'
import {
  buildReceiptLines, monthTotals, RECEIPTS_PAGE,
  type ReceiptLine, type ReceiptMonth, type ReceiptOrder, type ReceiptPaymentRow,
} from '@/lib/fiscal/receipts-book'

// PostgREST cuts a read at max_rows (1000) without an error: at the cap, say « too many » rather than a short total.
const MAX_ROWS = 1000

export type ReceiptsBookResult =
  | { ok: true; year: number; lines: ReceiptLine[]; offset: number; count: number; months: ReceiptMonth[]; total: number }
  | { error: 'auth' | 'too_many' | string }

/** `all`: every line of the year (CSV / PDF); else one page of `RECEIPTS_PAGE` lines from `offset`. */
export async function readReceiptsBook(year: number, opts: { offset?: number; all?: boolean } = {}): Promise<ReceiptsBookResult> {
  if (!Number.isInteger(year) || year < 1990 || year > 2100) return { error: 'year' }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'auth' }

  const cols = 'id, amount, payment_date, method, refunded_at, work_order_id'
  // Refund timestamps are noon UTC of a Paris day; one day of margin each side, the exact day is checked after.
  const [paidRes, refRes] = await Promise.all([
    supabase.from('payments').select(cols).gte('payment_date', `${year}-01-01`).lte('payment_date', `${year}-12-31`).limit(MAX_ROWS),
    supabase.from('payments').select(cols).gte('refunded_at', `${year - 1}-12-31T00:00:00Z`).lt('refunded_at', `${year + 1}-01-02T00:00:00Z`).limit(MAX_ROWS),
  ])
  if (paidRes.error) return { error: paidRes.error.message }
  if (refRes.error) return { error: refRes.error.message }
  if ((paidRes.data?.length ?? 0) >= MAX_ROWS || (refRes.data?.length ?? 0) >= MAX_ROWS) return { error: 'too_many' }
  const byId = new Map<string, ReceiptPaymentRow>()
  for (const p of [...(paidRes.data ?? []), ...(refRes.data ?? [])]) byId.set(p.id, { ...p, amount: Number(p.amount) })
  const rows = [...byId.values()]

  const orderIds = [...new Set(rows.map((p) => p.work_order_id))]
  const [ordRes, lineRes] = await Promise.all([
    inChunks(orderIds, (c) => supabase.from('work_order').select('id, ref, party_id').in('id', c)),
    inChunks(orderIds, (c) => supabase.from('work_order_work').select('order_id, oeuvre_id, position').in('order_id', c)),
  ])
  if (ordRes.error) return { error: ordRes.error.message }
  if (lineRes.error) return { error: lineRes.error.message }
  const partyIds = [...new Set(ordRes.data.map((o) => o.party_id))]
  const workIds = [...new Set(lineRes.data.map((l) => l.oeuvre_id))]
  const [partyRes, workRes] = await Promise.all([
    inChunks(partyIds, (c) => supabase.from('Contact').select('ContactID, NomInstitution, Nom, "Prénom"').in('ContactID', c)),
    inChunks(workIds, (c) => supabase.from('Oeuvres').select('OeuvreID, Titre').in('OeuvreID', c)),
  ])
  if (partyRes.error) return { error: partyRes.error.message }
  if (workRes.error) return { error: workRes.error.message }

  const partyById = new Map(partyRes.data.map((c) => [c.ContactID, c]))
  const titleById = new Map(workRes.data.map((w) => [w.OeuvreID, w.Titre]))
  const orders = new Map<string, ReceiptOrder>()
  for (const o of ordRes.data) {
    const works = lineRes.data
      .filter((l) => l.order_id === o.id)
      .sort((a, b) => a.position - b.position || a.oeuvre_id - b.oeuvre_id)
      .map((l) => `#${l.oeuvre_id}${titleById.get(l.oeuvre_id) ? ` ${titleById.get(l.oeuvre_id)}` : ''}`)
    // Two copies of one edition on an order: one mention with « ×2 ».
    const seen = new Map<string, number>()
    for (const w of works) seen.set(w, (seen.get(w) ?? 0) + 1)
    orders.set(o.id, { ref: o.ref, payer: contactListLabel(partyById.get(o.party_id), { fallback: `#${o.party_id}` }), works: [...seen].map(([w, n]) => (n > 1 ? `${w} ×${n}` : w)) })
  }

  const all = buildReceiptLines(year, rows, orders)
  const months = monthTotals(all)
  const total = Math.round(all.reduce((s, l) => s + l.amount, 0) * 100) / 100
  const offset = opts.all ? 0 : Math.max(0, Math.floor(opts.offset ?? 0))
  const lines = opts.all ? all : all.slice(offset, offset + RECEIPTS_PAGE)
  return { ok: true, year, lines, offset, count: all.length, months, total }
}
