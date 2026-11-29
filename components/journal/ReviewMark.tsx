'use client'

// A team member's input waiting for Pem (team_inputs.sql): its author sees it marked « En attente de Pem » / « Refusé »;
// « Plus tard » shows greyed to Pem and its author. Nothing for an input already in the stream.

import type { CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import type { JournalReview } from '@/lib/inspiration-photo'

/** Card look for a held input: dashed edge while waiting or refused, greyed when parked. */
export function reviewCardStyle(review: JournalReview | null | undefined): CSSProperties {
  if (review === 'parked') return { opacity: 0.5, filter: 'grayscale(1)' }
  if (review === 'pending' || review === 'refused') return { outline: '1px dashed var(--rust)', outlineOffset: -1 }
  return {}
}

export function ReviewMark({ review, testId }: { review: JournalReview | null | undefined; testId?: string }) {
  const { t } = useI18n()
  if (!review) return null
  const key = review === 'parked' ? 'ti_mark_parked' : review === 'refused' ? 'ti_mark_refused' : 'ti_mark_pending'
  return (
    <span
      data-testid={testId}
      data-review={review}
      style={{ fontSize: 11, padding: '1px 7px', borderRadius: 999, border: '1px solid var(--rust)', color: 'var(--rust)', whiteSpace: 'nowrap' }}
    >
      {t(key)}
    </span>
  )
}
