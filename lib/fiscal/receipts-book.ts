// Livre des recettes (micro-BNC) — FreezeSteps.md step 8. One line per payment received, on its payment
// day (cash basis: what was cashed, when); a refunded payment adds a negative line on its refund day.
// Not the Fiscal dashboard's rule: the dashboard counts sale money in the year it becomes definitive
// (lib/sales/income.ts, legal/legal-policy decision 6); this book records the cash as it came in and went out.
// Pure: the server read (app/atelier/(portal)/fiscal/receipts-actions.ts) feeds it the rows.

export type ReceiptPaymentRow = {
  id: string
  amount: number
  payment_date: string
  method: string | null
  refunded_at: string | null
  work_order_id: string
}

export type ReceiptOrder = { ref: string | null; payer: string; works: string[] }

export type ReceiptLine = {
  /** Payment id, `:refund` for its refund line. */
  key: string
  date: string
  payer: string
  orderRef: string | null
  works: string[]
  amount: number
  method: string | null
  /** Payment id, short (8 characters). */
  reference: string
  refund: boolean
}

export type ReceiptMonth = { month: string; total: number; count: number }

/** A refund timestamp as a Paris calendar day (markSaleRefunded stores noon UTC of the day given). */
export function parisDay(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

/** The year's lines, oldest first: each payment dated in the year, each refund dated in the year. */
export function buildReceiptLines(year: number, rows: ReceiptPaymentRow[], orders: Map<string, ReceiptOrder>): ReceiptLine[] {
  const y = String(year)
  const lines: ReceiptLine[] = []
  for (const p of rows) {
    const o = orders.get(p.work_order_id)
    const base = {
      payer: o?.payer ?? '—',
      orderRef: o?.ref ?? null,
      works: o?.works ?? [],
      method: p.method,
      reference: p.id.slice(0, 8),
    }
    const amount = Number(p.amount ?? 0)
    const paidDay = String(p.payment_date ?? '').slice(0, 10)
    if (paidDay.slice(0, 4) === y) lines.push({ ...base, key: p.id, date: paidDay, amount, refund: false })
    if (p.refunded_at) {
      const refundDay = parisDay(p.refunded_at)
      if (refundDay.slice(0, 4) === y) lines.push({ ...base, key: `${p.id}:refund`, date: refundDay, amount: -amount, refund: true })
    }
  }
  lines.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key))
  return lines
}

/** Total per month (only months with lines), oldest first. */
export function monthTotals(lines: ReceiptLine[]): ReceiptMonth[] {
  const by = new Map<string, ReceiptMonth>()
  for (const l of lines) {
    const m = l.date.slice(0, 7)
    const cur = by.get(m) ?? { month: m, total: 0, count: 0 }
    cur.total = Math.round((cur.total + l.amount) * 100) / 100
    cur.count++
    by.set(m, cur)
  }
  return [...by.values()].sort((a, b) => a.month.localeCompare(b.month))
}

/** Stored payment means (Orders « Encaisser » list) → message key; anything else is shown as typed. */
export const RECEIPT_METHOD_KEY: Record<string, string> = {
  'Virement bancaire': 'sale_mobile_method_bank',
  'Card terminal': 'sale_mobile_method_card',
  'Espèces': 'sale_mobile_method_cash',
  'Chèque': 'sale_mobile_method_cheque',
  PayPal: 'sale_mobile_method_paypal',
}

/** Lines per page on the screen (the exports take the whole year). */
export const RECEIPTS_PAGE = 100
