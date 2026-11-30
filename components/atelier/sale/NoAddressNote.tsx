'use client'

// A sale with no address (Kaizen, Pem 2026-11-30: « It's better to have an address, but you have to be discreet as well.
// So no, we leave it like that. Just maybe offer a warning. A non-binding warning. »): a quiet line beside
// « Emportée aujourd'hui » on the desk form (NewOrderForm), the payment step (Orders) and the phone sale
// (SaleNewClient). Display only: the address stays optional and nothing is ever blocked.

import type { CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'

export function NoAddressNote({ testId, style }: { testId: string; style?: CSSProperties }) {
  const { t } = useI18n()
  return (
    <p role="note" data-testid={testId} style={{ margin: 0, fontSize: 12, lineHeight: 1.45, color: 'var(--tx3)', ...style }}>
      {t('ord_no_address')}
    </p>
  )
}
