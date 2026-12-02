'use client'

// The way into « Supprimer les tests (n) » (TestStamp.md step 4), admin only: the desk Journal's dock (« Purger · n ») and a row of the
// phone ☰. n is asked of the database each time the menu opens (dry run of journal_purge_tests, principle 7); a team
// member gets nothing back and sees nothing.

import { useEffect, useState, type CSSProperties } from 'react'
import dynamic from 'next/dynamic'
import { useI18n } from '@/lib/i18n/context'
import { JOURNAL_DAYS_CHANGED_EVENT, JOURNAL_ENTRY_SAVED_EVENT } from '@/lib/journal/entry-saved-event'
import { countJournalTests } from '@/app/atelier/(portal)/journal/test-purge-actions'
import { DockTile } from '@/components/shared/InputDock'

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

/** Desk dock, « Outils » group: « Purger · n » (admins only; the door checks again). n is asked of the database on mount and
 *  when entries change; greyed at 0, nothing for a team member. Replaces the « ⋯ » menu's purge row (T-187). */
export function DeskPurgeTile({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useI18n()
  const [sheet, setSheet] = useState(false)
  const n = useTestCount(isAdmin, sheet ? 1 : 0)
  if (!isAdmin || n == null) return null
  return (
    <>
      <DockTile
        icon="🗑️"
        label={t('dk_purge').replace('{n}', String(n))}
        size="tool"
        tone="danger"
        testId="journal-purge-tests"
        title={t('ts_purge_menu').replace('{n}', String(n))}
        disabled={n === 0}
        onClick={() => setSheet(true)}
      />
      {sheet ? <TestPurgeSheet onClose={() => setSheet(false)} /> : null}
    </>
  )
}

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
