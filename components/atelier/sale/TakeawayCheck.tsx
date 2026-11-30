'use client'

// « Emportée aujourd'hui » on a sale — one piece for the desk form (NewOrderForm), the payment dialog (Orders) and the
// phone sale (SaleNewClient). Ticked, the line becomes a warning (Pem 2026-11-30, his words approved): once the sale
// is paid in full it goes straight to « Livrée » — the buyer owns and keeps the work, the 14 return days start, and
// that step cannot be undone (orders-actions.ts recordOrderPayment → advanceWorkOrder 'paid' then 'delivered').
// Display only: what each form sends (`takeaway`) is unchanged.

import type { CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'

export function TakeawayCheck({
  checked,
  onChange,
  testId,
  style,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  testId: string
  /** Placement in the host form (grid column, margin). */
  style?: CSSProperties
}) {
  const { t } = useI18n()
  return (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minHeight: 44, cursor: 'pointer', color: 'var(--tx)', ...style }}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        data-testid={testId}
        style={{ width: 22, height: 22, marginTop: 2, flex: 'none', accentColor: 'var(--ac)' }}
      />
      <span style={{ fontSize: 14, minWidth: 0 }}>
        {t('ord_takeaway')}
        {checked ? (
          <span
            role="note"
            data-testid={`${testId}-warning`}
            style={{
              display: 'block', fontSize: 12, lineHeight: 1.45, color: 'var(--tx)', marginTop: 4, padding: '6px 8px',
              borderLeft: '3px solid var(--ac)', background: 'color-mix(in srgb, var(--ac) 14%, transparent)', borderRadius: 4,
            }}
          >
            {t('ord_takeaway_on')}
          </span>
        ) : (
          <span style={{ display: 'block', fontSize: 12, color: 'var(--tx3)' }}>{t('ord_takeaway_off')}</span>
        )}
      </span>
    </label>
  )
}
