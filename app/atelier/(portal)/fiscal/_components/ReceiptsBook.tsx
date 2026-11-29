'use client'

// Fiscal → « Livre des recettes » (micro-BNC, FreezeSteps.md step 8): one line per payment received,
// refunds as negative lines on their day, totals per month and for the year, CSV + PDF. Read on open
// through `readReceiptsBook` (a page of lines + the year's totals from the server); the exports read the
// whole year again. Same screen on the phone: the table scrolls sideways in its own frame.

import { useEffect, useState, useTransition, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { interpolateMessage } from '@/lib/i18n/message-core'
import type { Lang } from '@/lib/i18n/dictionary'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { toast } from '@/lib/ui/toast'
import { downloadBlob } from '@/lib/slideshow-export'
import { RECEIPT_METHOD_KEY, RECEIPTS_PAGE, type ReceiptLine } from '@/lib/fiscal/receipts-book'
import { readReceiptsBook, type ReceiptsBookResult } from '@/app/atelier/(portal)/fiscal/receipts-actions'
import { generateTablePdf } from '@/app/atelier/(portal)/reports/actions'

type Ok = Extract<ReceiptsBookResult, { ok: true }>

export function ReceiptsBook({ year }: { year: number }) {
  const { t, lang } = useI18n()
  const narrow = useMediaQuery('(max-width: 767px)')
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const [offset, setOffset] = useState(0)
  const [book, setBook] = useState<Ok | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [exporting, startExport] = useTransition()

  // A new year: nothing of the old year's book stays on screen while the new one is read.
  useEffect(() => { setOffset(0); setBook(null) }, [year])
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    void readReceiptsBook(year, { offset }).then((res) => {
      if (cancelled) return
      if ('ok' in res) { setBook(res); setErr(null) } else { setBook(null); setErr(res.error) }
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [year, offset])

  const eur = (n: number) => `${n.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
  const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale, { day: '2-digit', month: '2-digit', year: 'numeric' })
  const monthName = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString(locale, { month: 'long', year: 'numeric' })
  const means = (m: string | null) => {
    if (!m) return '—'
    const key = RECEIPT_METHOD_KEY[m] as Parameters<typeof t>[0] | undefined
    return key ? t(key) : m
  }
  const what = (l: ReceiptLine) => {
    const head = [l.refund ? t('rb_refund') : null, l.orderRef].filter(Boolean).join(' · ')
    return [head, l.works.join(', ')].filter(Boolean).join(' — ') || '—'
  }
  const headers = [t('rb_col_date'), t('rb_col_payer'), t('rb_col_what'), t('rb_col_amount'), t('rb_col_method'), t('rb_col_ref')]
  const errText = (e: string) => (e === 'auth' ? t('rb_err_auth') : e === 'too_many' ? t('rb_err_too_many') : interpolateMessage(t('rb_err'), { err: e }))

  /** The whole year: lines in order, a total line after each month, the year total last. */
  const exportRows = async (): Promise<{ rows: string[][]; plain: (string | number)[][] } | null> => {
    const res = await readReceiptsBook(year, { all: true })
    if (!('ok' in res)) { toast.error(errText(res.error)); return null }
    const rows: string[][] = []
    const plain: (string | number)[][] = []
    for (const m of res.months) {
      for (const l of res.lines.filter((x) => x.date.startsWith(m.month))) {
        rows.push([day(l.date), l.payer, what(l), eur(l.amount), means(l.method), l.reference])
        plain.push([l.date, l.payer, what(l), l.amount, means(l.method), l.reference])
      }
      const label = interpolateMessage(t('rb_month_total'), { month: monthName(m.month) })
      rows.push(['', '', label, eur(m.total), '', ''])
      plain.push(['', '', label, m.total, '', ''])
    }
    const totalLabel = interpolateMessage(t('rb_year_total'), { year })
    rows.push(['', '', totalLabel, eur(res.total), '', ''])
    plain.push(['', '', totalLabel, res.total, '', ''])
    return { rows, plain }
  }
  const stem = `livre-des-recettes-${year}`
  const exportCsv = () => startExport(async () => {
    const r = await exportRows()
    if (!r) return
    // French Excel reads « ; » as the column separator and « , » as the decimal mark; the BOM keeps accents.
    const sep = lang === 'fr' ? ';' : ','
    const cell = (v: string | number) => {
      const s = typeof v === 'number' ? (lang === 'fr' ? v.toFixed(2).replace('.', ',') : v.toFixed(2)) : v
      return s.includes(sep) || /["\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
    }
    const text = [headers, ...r.plain].map((row) => row.map(cell).join(sep)).join('\r\n')
    downloadBlob(new Blob([`﻿${text}\r\n`], { type: 'text/csv;charset=utf-8' }), `${stem}.csv`)
  })
  const exportPdf = () => startExport(async () => {
    const r = await exportRows()
    if (!r) return
    // The PDF's built-in font has no narrow no-break space (fr-FR thousands separator): plain spaces there.
    const rows = r.rows.map((row) => row.map((c) => c.replace(/[\u202F\u00A0]/g, ' ')))
    const res = await generateTablePdf({ title: interpolateMessage(t('rb_heading'), { year }), headers, rows, fileStem: stem, lang: lang as Lang, widths: [9, 17, 40, 10, 13, 11], oneLine: true })
    if ('error' in res) { toast.error(t(res.error === 'too_many' ? 'rb_pdf_too_many' : 'rb_pdf_fail')); return }
    const bytes = Uint8Array.from(atob(res.base64), (c) => c.charCodeAt(0))
    downloadBlob(new Blob([bytes], { type: 'application/pdf' }), res.filename)
  })

  const btn: CSSProperties = narrow ? { minHeight: 44, minWidth: 64 } : {}
  const stickyFirst: CSSProperties | undefined = narrow ? { position: 'sticky', left: 0, zIndex: 2, background: 'var(--bg1)' } : undefined
  const num: CSSProperties = { textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }
  const empty = !!book && book.count === 0

  return (
    <div data-testid="fiscal-receipts-book" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ padding: narrow ? '10px 16px' : '12px 28px', borderBottom: '1px solid var(--bd)', flexShrink: 0 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="t-label">{interpolateMessage(t('rb_heading'), { year })}</div>
          {book && !empty && (
            <div className="t-mono-sm" style={{ color: 'var(--tx3)' }}>
              {interpolateMessage(t('rb_lines'), { n: book.count })} · {interpolateMessage(t('rb_year_total'), { year })} <strong style={{ color: 'var(--tx)', ...num }}>{eur(book.total)}</strong>
            </div>
          )}
          <div style={{ flex: 1 }} />
          <button type="button" className="btn ghost sm" style={btn} disabled={!book || empty || exporting} onClick={exportCsv}>{t('rb_csv')}</button>
          <button type="button" className="btn ghost sm" style={btn} disabled={!book || empty || exporting} onClick={exportPdf}>{t('rb_pdf')}</button>
        </div>
        <div style={{ color: 'var(--tx3)', fontSize: 11, lineHeight: 1.45, marginTop: 6, maxWidth: 760 }}>{t('rb_hint')}</div>
      </div>

      {loading && !book ? (
        <div style={{ padding: 32 }} className="t-mono-sm">{t('rb_loading')}</div>
      ) : err ? (
        <div style={{ padding: 32, color: 'var(--rust)' }} className="t-mono-sm">{errText(err)}</div>
      ) : empty ? (
        <div data-testid="fiscal-receipts-none" style={{ padding: 32, color: 'var(--tx2)', fontSize: 14 }}>{interpolateMessage(t('rb_none'), { year })}</div>
      ) : book ? (
        <div style={{ flex: 1, overflow: 'auto', padding: narrow ? '12px 0' : '16px 28px' }}>
          {/* Totals per month — the whole year, from the server */}
          <div style={{ padding: narrow ? '0 16px 12px' : '0 0 16px' }}>
            <div className="t-label" style={{ marginBottom: 6 }}>{t('rb_months')}</div>
            <div style={{ display: 'grid', gridTemplateColumns: narrow ? '1fr' : 'repeat(auto-fill, minmax(200px, 1fr))', gap: 1, border: '1px solid var(--bd)', background: 'var(--bd)' }}>
              {book.months.map((m) => (
                <div key={m.month} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '6px 10px', background: 'var(--bg1)', fontSize: 12 }}>
                  <span style={{ color: 'var(--tx2)', textTransform: 'capitalize' }}>{monthName(m.month)} <span style={{ color: 'var(--tx3)' }}>({m.count})</span></span>
                  <strong style={{ ...num, color: m.total < 0 ? 'var(--rust)' : 'var(--tx)' }}>{eur(m.total)}</strong>
                </div>
              ))}
            </div>
          </div>

          <div data-phone-scroll-x={narrow ? '' : undefined} style={narrow ? { overflowX: 'auto' } : undefined}>
            <table className="tbl">
              <thead>
                <tr>
                  <th style={stickyFirst}>{headers[0]}</th>
                  <th>{headers[1]}</th>
                  <th>{headers[2]}</th>
                  <th style={{ textAlign: 'right' }}>{headers[3]}</th>
                  <th>{headers[4]}</th>
                  <th>{headers[5]}</th>
                </tr>
              </thead>
              <tbody>
                {book.lines.map((l) => (
                  <tr key={l.key}>
                    <td style={{ whiteSpace: 'nowrap', ...stickyFirst }}>{day(l.date)}</td>
                    <td>{l.payer}</td>
                    <td style={{ color: l.refund ? 'var(--rust)' : undefined, minWidth: narrow ? 200 : undefined }}>{what(l)}</td>
                    <td style={{ ...num, color: l.amount < 0 ? 'var(--rust)' : undefined }}>{eur(l.amount)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{means(l.method)}</td>
                    <td className="t-mono-sm" style={{ whiteSpace: 'nowrap' }}>{l.reference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {book.count > RECEIPTS_PAGE && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: narrow ? '12px 16px' : '12px 0', flexWrap: 'wrap' }}>
              <button type="button" className="btn ghost sm" style={btn} disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - RECEIPTS_PAGE))}>{t('rb_prev')}</button>
              <span className="t-mono-sm" style={{ color: 'var(--tx3)' }}>
                {interpolateMessage(t('rb_page'), { from: offset + 1, to: Math.min(offset + RECEIPTS_PAGE, book.count), n: book.count })}
              </span>
              <button type="button" className="btn ghost sm" style={btn} disabled={offset + RECEIPTS_PAGE >= book.count || loading} onClick={() => setOffset(offset + RECEIPTS_PAGE)}>{t('rb_next')}</button>
            </div>
          )}
        </div>
      ) : null}
    </div>
  )
}
