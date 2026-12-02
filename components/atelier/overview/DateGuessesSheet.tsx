'use client'

// « Dates c. à préciser » (CircaAndProvenance.md §3.4): the list behind the Overview line, grouped by home, each row
// opening its record. Pages of 50 from the database (principle 5). Firming a date up = open the record, change the
// date, untick « c. » (the record's own door saves it).

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { isPlainClick, useOnTopLinks, type OnTopLinkProps } from '@/components/atelier/on-top/OpenOnTopProvider'
import { useI18n } from '@/lib/i18n/context'
import type { DictKey } from '@/lib/i18n/dictionary'
import { PemModalOverlay } from '@/components/shared/PemModalOverlay'
import { formatDated } from '@/lib/dated'
import { listDateGuesses, type DateGuess } from '@/app/atelier/date-guesses-actions'

/** The work / the person a row is corrected on (opened on top, F6 A6b), else null: the row goes to its page. */
function recordOf(r: DateGuess): { work: number } | { contact: number } | null {
  switch (r.home) {
    case 'work':
    case 'creation_step':
    case 'condition':
      return { work: r.workId ?? Number(r.recordId) }
    case 'person':
      return { contact: Number(r.recordId) }
    case 'moment':
      // A provenance step is corrected on its work's card (its « Provenance » box); another moment held to less than a
      // day on its person, else its work.
      if (r.personId != null) return { contact: r.personId }
      if (r.workId != null) return { work: r.workId }
      return null
    default:
      return null
  }
}

/** Where the other rows go (existing deep links). A Journal day page shows only the moments held to that day:
 * a moment held to a month / year / decade opens on its person, else its work (`recordOf`). */
function hrefOf(r: DateGuess): string {
  switch (r.home) {
    case 'stock':
      return '/atelier/stock?view=equipment'
    case 'paper':
      // A book's read date is changed on its book page (the Vault edits no book).
      return r.field === 'read_on' ? `/atelier/library?book=${r.recordId}` : '/atelier/vault'
    default:
      return `/atelier/journal?day=${r.on.slice(0, 10)}`
  }
}

export function DateGuessesSheet({ onClose }: { onClose: () => void }) {
  const { t, lang } = useI18n()
  const onTopLinks = useOnTopLinks()
  // The sheet closes either way: the card comes on top of the Overview, or the row's page opens.
  const rowLink = (r: DateGuess): OnTopLinkProps => {
    const rec = recordOf(r)
    if (rec && 'work' in rec) return onTopLinks.work(rec.work, onClose)
    if (rec) return onTopLinks.contact(rec.contact, onClose)
    return { href: hrefOf(r), onClick: (e) => { if (isPlainClick(e)) onClose() } }
  }
  const locale = lang === 'en' ? 'en-GB' : 'fr-FR'
  const [rows, setRows] = useState<DateGuess[] | null>(null)
  const [more, setMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const load = async (offset: number) => {
    setBusy(true)
    const res = await listDateGuesses(offset)
    setBusy(false)
    if ('error' in res) return setErr(res.error)
    setRows((cur) => [...(offset ? cur ?? [] : []), ...res.rows])
    setMore(res.more)
  }
  useEffect(() => {
    void load(0)
  }, [])

  let lastHome: string | null = null
  return (
    <PemModalOverlay onClose={onClose} panelStyle={{ width: 'min(640px, calc(100vw - 32px))', maxHeight: 'calc(100dvh - 32px)', overflow: 'auto' }}>
      <div data-testid="date-guesses-sheet" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 16, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 17, flex: 1, minWidth: 0 }}>{t('dt_guesses_title')}</h2>
          <button type="button" className="btn ghost sm" onClick={onClose} aria-label={t('close')} style={{ minHeight: 44, minWidth: 44 }}>
            ✕
          </button>
        </div>
        <p style={{ margin: 0, fontSize: 12, color: 'var(--tx3)' }}>{t('dt_guesses_hint')}</p>
        {err ? <p role="alert" style={{ color: 'var(--rust)', fontSize: 13 }}>{err}</p> : null}
        {rows == null ? <p style={{ fontSize: 13, color: 'var(--tx3)' }}>…</p> : null}
        {rows && rows.length === 0 ? <p style={{ fontSize: 13 }}>{t('dt_guesses_empty')}</p> : null}
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {(rows ?? []).map((r) => {
            const head = r.home !== lastHome ? r.home : null
            lastHome = r.home
            return (
              <li key={`${r.home}:${r.recordId}:${r.field}`}>
                {head ? (
                  <div className="t-eyebrow" style={{ color: 'var(--tx3)', padding: '12px 0 4px', borderBottom: '1px solid var(--bd2)' }}>
                    {t(`dt_home_${head}` as DictKey)}
                  </div>
                ) : null}
                <Link
                  {...rowLink(r)}
                  data-testid={`date-guess-${r.home}-${r.recordId}`}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 44, padding: '6px 0', textAlign: 'left',
                    boxSizing: 'border-box', borderBottom: '1px solid var(--bd)', color: 'var(--tx)', textDecoration: 'none', minWidth: 0,
                  }}
                >
                  <span style={{ flex: '0 0 auto', fontStyle: r.circa ? 'italic' : undefined, minWidth: 96 }}>{formatDated(r.on, r.precision, r.circa, locale)}</span>
                  <span style={{ flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13 }}>
                    {r.workId != null ? `#${r.workId} ` : ''}
                    {r.label ?? ''}
                  </span>
                  <span style={{ flex: '0 0 auto', fontSize: 11, color: 'var(--tx3)' }}>{t(`dt_field_${r.field}` as DictKey)}</span>
                </Link>
              </li>
            )
          })}
        </ul>
        {more ? (
          <button type="button" className="btn sm" disabled={busy} onClick={() => void load(rows?.length ?? 0)} style={{ minHeight: 44 }}>
            {t('dt_guesses_more')}
          </button>
        ) : null}
      </div>
    </PemModalOverlay>
  )
}
