'use client'

// The way into « Supprimer les tests (n) » (TestStamp.md step 4), admin only: the desk Journal's ⋯ and a row of the
// phone ☰. n is asked of the database each time the menu opens (dry run of journal_purge_tests, principle 7); a team
// member gets nothing back and sees nothing.

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import dynamic from 'next/dynamic'
import { useI18n } from '@/lib/i18n/context'
import { JOURNAL_DAYS_CHANGED_EVENT, JOURNAL_ENTRY_SAVED_EVENT } from '@/lib/journal/entry-saved-event'
import { countJournalTests } from '@/app/atelier/(portal)/journal/test-purge-actions'
import { todayCalendarDayInParis } from '@/lib/session-calendar-day'

const TestPurgeSheet = dynamic(() => import('@/components/journal/TestPurgeSheet').then((m) => m.TestPurgeSheet), { ssr: false })

/** n, read on mount and again when entries were saved, stamped, un-stamped or purged; null = not an admin (or the read failed): render nothing. */
function useTestCount(enabled: boolean, reloadKey = 0): number | null {
  const [n, setN] = useState<number | null>(null)
  useEffect(() => {
    if (!enabled) return
    let live = true
    const read = () => {
      // eslint-disable-next-line pem-i18n/no-silent-catch -- no count = no menu item (a team member, or the read failed)
      void countJournalTests().then((c) => live && setN(c)).catch(() => {})
    }
    read()
    window.addEventListener(JOURNAL_DAYS_CHANGED_EVENT, read)
    window.addEventListener(JOURNAL_ENTRY_SAVED_EVENT, read)
    return () => {
      live = false
      window.removeEventListener(JOURNAL_DAYS_CHANGED_EVENT, read)
      window.removeEventListener(JOURNAL_ENTRY_SAVED_EVENT, read)
    }
  }, [enabled, reloadKey])
  return n
}

/** Desk: « ⋯ » in the Journal header (admins only — `isAdmin` from the stream page; the door checks again). */
export function JournalDeskMoreMenu({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [tick, setTick] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (ev: PointerEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  if (!isAdmin) return null
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        className="btn ghost sm"
        aria-label={t('ts_purge_more')}
        title={t('ts_purge_more')}
        aria-expanded={open}
        data-testid="journal-desk-more"
        onClick={() => {
          if (!open) setTick((v) => v + 1)
          setOpen((v) => !v)
        }}
        style={{ minHeight: 36, minWidth: 36, borderRadius: 999 }}
      >
        ⋯
      </button>
      {open ? <DeskMenuBody key={tick} onPick={() => { setOpen(false); setSheet(true) }} /> : null}
      {sheet ? <TestPurgeSheet onClose={() => setSheet(false)} /> : null}
    </div>
  )
}

function DeskMenuBody({ onPick }: { onPick: () => void }) {
  const { t } = useI18n()
  const n = useTestCount(true)
  return (
    <div role="menu" style={{ position: 'absolute', right: 0, top: '100%', marginTop: 4, zIndex: 40, background: 'var(--bg1)', border: '1px solid var(--bd2)', borderRadius: 10, minWidth: 230, padding: 4, boxShadow: '0 10px 30px rgba(0,0,0,.45)' }}>
      {/* The work sessions, day by day (the old day screen, `?seance=`): « + séance » and the tools on any day, also one
          with no session card in the stream (Kaizen #64). */}
      <a role="menuitem" href={`/atelier/journal?seance=${todayCalendarDayInParis()}`} data-testid="journal-seances" style={{ ...item(true), color: 'var(--tx)', textDecoration: 'none', boxSizing: 'border-box' }}>
        {t('jd_seances_menu')}
      </a>
      <button type="button" role="menuitem" data-testid="journal-purge-tests" disabled={n == null || n === 0} onClick={onPick} style={item(n != null && n > 0)}>
        {t('ts_purge_menu').replace('{n}', n == null ? '…' : String(n))}
      </button>
    </div>
  )
}

const item = (on: boolean): CSSProperties => ({
  display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 0, padding: '10px 12px', minHeight: 44, borderRadius: 7,
  cursor: on ? 'pointer' : 'default', color: on ? 'var(--rust)' : 'var(--tx3)',
})

/** Phone ☰: one row for an admin (shown with n, greyed at 0); nothing for a team member. */
export function TestPurgeRow({ isAdmin, style, onOpen }: { isAdmin: boolean; style: CSSProperties; onOpen?: () => void }) {
  const { t } = useI18n()
  const [sheet, setSheet] = useState(false)
  const n = useTestCount(isAdmin, sheet ? 1 : 0)
  if (!isAdmin || n == null) return null
  return (
    <>
      <button
        type="button"
        data-testid="phone-purge-tests"
        disabled={n === 0}
        onClick={() => {
          onOpen?.()
          setSheet(true)
        }}
        style={{ ...style, width: '100%', background: 'none', border: 0, padding: 0, font: 'inherit', textAlign: 'left', cursor: n ? 'pointer' : 'default', color: n ? 'var(--rust)' : 'var(--tx3)' }}
      >
        <span aria-hidden="true" style={{ fontSize: 20, width: 24, textAlign: 'center', flexShrink: 0 }}>🧪</span>
        {t('ts_purge_menu').replace('{n}', String(n))}
      </button>
      {sheet ? <TestPurgeSheet onClose={() => setSheet(false)} /> : null}
    </>
  )
}
