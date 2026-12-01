'use client'

// « Créer la dépense » on a book (slice C, docs/archive/design/2026-11-30/ReadingList.md §6): the purchase is a studio expense — one
// record, in Fiscal — carried by the book paper. Seller = the author's card unless another card is picked. Once made, the
// block shows it; the scanned receipt attaches to the same expense later (Fiscal).

import { useState, type CSSProperties } from 'react'
import Link from 'next/link'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { MAIN_ACTION_STYLE } from '@/lib/ui/main-action'
import { todayCalendarDayInParis } from '@/lib/session-calendar-day'
import { formatPriceFull } from '@/lib/format-price'
import { formatDated } from '@/lib/dated'
import type { Book } from '@/lib/library/books'
import type { BookDesk } from '@/lib/library/read'
import { createBookExpense } from '@/app/atelier/(portal)/library/actions'
import { AuthorField, type AuthorValue } from './AuthorField'
import { libraryErrorText } from './library-ui'

const fieldSt: CSSProperties = { width: '100%', boxSizing: 'border-box', fontSize: 15, padding: 10, minHeight: 44 }
const labelSt: CSSProperties = { display: 'grid', gap: 4, fontSize: 12, color: 'var(--tx3)' }

export function BookExpense({ book, expense, onChanged }: { book: Book; expense: BookDesk['expense']; onChanged: () => void }) {
  const { t, lang } = useI18n()
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState(todayCalendarDayInParis())
  const [amount, setAmount] = useState('')
  const [ref, setRef] = useState('')
  const [seller, setSeller] = useState<AuthorValue>({ contactId: book.authorId, name: book.authorName ?? '' })
  const [busy, setBusy] = useState(false)

  if (expense) {
    return (
      <div data-testid="book-expense" style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, flexWrap: 'wrap' }}>
        <span>
          {t('bk_exp_line_fmt').replace('{amount}', formatPriceFull(expense.montantTtc, lang)).replace('{date}', formatDated(expense.date, null, false, locale))}
        </span>
        <Link href="/atelier/fiscal" className="btn ghost sm" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
          {t('bk_exp_open')}
        </Link>
      </div>
    )
  }

  async function go() {
    if (busy) return
    const n = Number(amount.replace(',', '.'))
    if (!Number.isFinite(n) || n <= 0) {
      toast.error(libraryErrorText('bad_amount', t))
      return
    }
    // A name typed and not picked is not a card: the expense is paid to a card, never to loose text.
    if (seller.contactId == null && seller.name.trim()) {
      toast.error(t('bk_exp_pick'))
      return
    }
    setBusy(true)
    const res = await createBookExpense(book.id, { date, montant_ttc: n, receipt_ref: ref, seller_id: seller.contactId })
    setBusy(false)
    if ('error' in res) {
      toast.error(libraryErrorText(res.error, t))
      return
    }
    toast.success(t('bk_exp_done'))
    setOpen(false)
    onChanged()
  }

  if (!open) {
    return (
      <button type="button" className="btn sm" onClick={() => setOpen(true)} data-testid="book-expense-open" style={{ minHeight: 44 }}>
        {t('bk_exp_create')}
      </button>
    )
  }
  return (
    <div data-testid="book-expense-form" style={{ display: 'grid', gap: 10, padding: 12, border: '1px solid var(--bd2)', borderRadius: 10, background: 'var(--bg1)' }}>
      <div style={{ fontSize: 12.5, color: 'var(--tx3)' }}>{t('bk_exp_hint')}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
        <label style={labelSt}>
          {t('bk_exp_date')}
          <input className="input" type="date" value={date} max={todayCalendarDayInParis()} onChange={(e) => setDate(e.target.value)} style={fieldSt} data-testid="book-expense-date" />
        </label>
        <label style={labelSt}>
          {t('bk_exp_amount')}
          <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} style={fieldSt} data-testid="book-expense-amount" />
        </label>
      </div>
      <div style={labelSt}>
        {t('bk_exp_seller')}
        <AuthorField value={seller} onChange={setSeller} />
      </div>
      <label style={labelSt}>
        {t('bk_exp_ref')}
        <input className="input" value={ref} maxLength={80} onChange={(e) => setRef(e.target.value)} style={fieldSt} />
      </label>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <button type="button" className="btn ghost sm" onClick={() => setOpen(false)} style={{ minHeight: 44 }}>
          {t('bk_cancel')}
        </button>
        <button type="button" className="btn sm" disabled={busy} onClick={() => void go()} data-testid="book-expense-go" style={{ minHeight: 44, ...MAIN_ACTION_STYLE }}>
          {t('bk_exp_create')}
        </button>
      </div>
    </div>
  )
}
