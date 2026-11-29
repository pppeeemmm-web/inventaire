'use client'

// The « Test » switch of the writing places (docs/design/2026-11-29/TestStamp.md step 1; shown to everyone, off by
// default). One component for the note sheet, the desk composer, the voice sheet, the photo's text and the capture box.
// Saved on → the door puts the « test » label on the entry in the same call.

import { useI18n } from '@/lib/i18n/context'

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
