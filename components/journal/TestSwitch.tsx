'use client'

// The « Test » switch of the writing places (docs/archive/design/2026-11-29/TestStamp.md step 1; shown to everyone, off by
// default). One component for the note sheet, the desk composer, the voice sheet, the photo's text and the capture box.
// Saved on → the door puts the « test » label on the entry in the same call.

import { useTransition, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { addJournalLabel, removeJournalLabel } from '@/app/atelier/(portal)/journal/step-b-actions'
import { TEST_LABEL, testLabelOf } from '@/lib/journal/labels'
import { JOURNAL_DAYS_CHANGED_EVENT } from '@/lib/journal/entry-saved-event'

/** The capture box arms the stamp for the sheet it opens (that sheet takes it once, on mount). */
let armed = false
export function armTestStamp(on: boolean): void {
  armed = on
}
export function takeTestStamp(): boolean {
  const v = armed
  armed = false
  return v
}

export function TestSwitch({ on, onChange, disabled = false, testId = 'test-switch', compact = false }: { on: boolean; onChange: (on: boolean) => void; disabled?: boolean; testId?: string; /** Narrow rows (the capture box): less padding. */ compact?: boolean }) {
  const { t } = useI18n()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={t('ts_switch_aria')}
      title={t('ts_switch_aria')}
      data-testid={testId}
      disabled={disabled}
      onClick={() => onChange(!on)}
      style={{
        minHeight: 44, minWidth: 44, padding: compact ? '0 6px' : '0 10px', display: 'inline-flex', alignItems: 'center', gap: compact ? 4 : 6, flexShrink: 0,
        borderRadius: 22, cursor: disabled ? 'default' : 'pointer', fontSize: 12, fontWeight: on ? 700 : 400, letterSpacing: on ? 0.5 : 0,
        border: `1px solid ${on ? 'var(--rust)' : 'var(--bd2)'}`,
        background: on ? 'color-mix(in srgb, var(--rust) 12%, var(--bg0))' : 'transparent',
        color: on ? 'var(--rust)' : 'var(--tx3)',
      }}
    >
      <span aria-hidden="true" style={{ width: 22, height: 12, borderRadius: 6, position: 'relative', background: on ? 'var(--rust)' : 'var(--bd2)', flexShrink: 0 }}>
        <span style={{ position: 'absolute', top: 1, left: on ? 11 : 1, width: 10, height: 10, borderRadius: 5, background: 'var(--bg0)' }} />
      </span>
      {t('ts_switch')}
    </button>
  )
}

/** The small « TEST » badge of a stamped card. */
export function TestBadge({ testId }: { testId?: string }) {
  const { t } = useI18n()
  return (
    <span
      data-testid={testId}
      title={t('ts_badge_title')}
      style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.6, padding: '1px 6px', borderRadius: 4, border: '1px solid var(--rust)', color: 'var(--rust)', lineHeight: 1.4 }}
    >
      {t('ts_badge')}
    </span>
  )
}

/** A stamped card (TestStamp.md step 3), the same on every face (stream, desk day page, phone day page): greyed.
 *  No CSS filter: it would turn the card into the frame of the sheets it opens (position: fixed). */
export const TEST_CARD_STYLE: CSSProperties = { opacity: 0.6, borderStyle: 'dashed', background: 'var(--bg1)' }

/** Stamp or un-stamp an entry through the label door (TestStamp.md step 2: the team stamps and un-stamps). */
/** Done → JOURNAL_DAYS_CHANGED_EVENT, so the purge count and the days shown are read again. */
export async function toggleTestStamp(entryId: number, labels: ReadonlyArray<{ id: number; label: string }> | null | undefined): Promise<{ ok: true } | { error: string }> {
  const stamp = testLabelOf(labels)
  const res = stamp ? await removeJournalLabel(stamp.id) : await addJournalLabel(entryId, TEST_LABEL)
  if ('ok' in res) window.dispatchEvent(new CustomEvent(JOURNAL_DAYS_CHANGED_EVENT))
  return res
}

/** « Marquer comme test » / « Ce n'est pas un test » as a button (the day pages; the stream puts the same in its ⋯). */
export function TestStampButton({ entryId, labels, onDone, style }: { entryId: number; labels: ReadonlyArray<{ id: number; label: string }> | null | undefined; onDone: () => void | Promise<void>; style?: CSSProperties }) {
  const { t } = useI18n()
  const [pending, startTransition] = useTransition()
  const on = !!testLabelOf(labels)
  return (
    <button
      type="button"
      className="btn ghost sm"
      disabled={pending}
      data-testid={`test-stamp-toggle-${entryId}`}
      onClick={() =>
        startTransition(async () => {
          const res = await toggleTestStamp(entryId, labels)
          if ('error' in res) {
            toast.error(t('ts_stamp_failed').replace('{msg}', res.error))
            return
          }
          toast.success(t(on ? 'ts_unmarked' : 'ts_marked'))
          await onDone()
        })
      }
      style={{ minHeight: 44, ...style }}
    >
      {t(on ? 'ts_unmark' : 'ts_mark')}
    </button>
  )
}
