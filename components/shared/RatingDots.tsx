'use client'

// Pem's rating of a proposal, 0–5, one tap (PLAN step 4, PRINCIPLES G3): a ✕ (0 = no, never proposed again) then five
// dots (1–5, 5 = exactly). The one piece every proposal uses — the Journal stream, the desk day, the phone's ✦, the
// team's links, the idea's theme proposals, the Fil. Phone: each target 44 px (6 × 44 = 264 px); desk: 28 px.
// The tap answers at once (F1): the tapped dots fill while the door runs; the caller moves the row when it answers.

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { useMediaQuery } from '@/lib/useMediaQuery'

/** A refusal of the rating doors, in words (journal_link_rate / idea_theme_rate answers). */
export function ratingErrorKey(
  error: string,
): 'rating_err_admin_only' | 'rating_err_not_owner' | 'rating_err_entry_waiting' | 'rating_err_unchanged' | 'rating_err_gone' | null {
  if (error === 'admin_only' || error === 'forbidden') return 'rating_err_admin_only'
  // idea_theme_rate: only the idea's owner decides (a team member rates on their own idea).
  if (error === 'not_allowed') return 'rating_err_not_owner'
  if (error === 'entry_waiting') return 'rating_err_entry_waiting'
  if (error === 'unchanged') return 'rating_err_unchanged'
  if (error === 'not_found' || error === 'gone') return 'rating_err_gone'
  return null
}

export function RatingDots({
  onRate,
  value = null,
  disabled = false,
  testId,
  style,
}: {
  /** Called with 0–5 on a tap. */
  onRate: (rating: number) => void
  /** The rating already given (null = none). */
  value?: number | null
  disabled?: boolean
  /** `${testId}-0` … `${testId}-5` on the targets. */
  testId: string
  style?: CSSProperties
}) {
  const { t } = useI18n()
  const phone = useMediaQuery('(max-width: 767px)')
  const [hover, setHover] = useState<number | null>(null)
  const [tapped, setTapped] = useState<number | null>(null)
  const shown = hover ?? tapped ?? value ?? 0
  // The tapped dots show while the door runs; when it has answered (disabled → enabled) and the row is still here, the
  // dots go back to the saved value — a refused rating never stays filled (principle 3).
  const wasDisabled = useRef(disabled)
  useEffect(() => {
    if (wasDisabled.current && !disabled) setTapped(null)
    wasDisabled.current = disabled
  }, [disabled])
  const size = phone ? 44 : 28
  const dot = phone ? 14 : 11

  function tap(n: number) {
    if (disabled) return
    setTapped(n)
    onRate(n)
  }

  const target: CSSProperties = {
    width: size,
    height: size,
    minWidth: size,
    padding: 0,
    border: 'none',
    background: 'transparent',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: disabled ? 'default' : 'pointer',
    flex: 'none',
  }

  return (
    <span
      role="group"
      aria-label={t('rating_group')}
      data-testid={testId}
      onMouseLeave={() => setHover(null)}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 0, opacity: disabled ? 0.5 : 1, flex: 'none', ...style }}
    >
      <button
        type="button"
        aria-label={t('rating_zero')}
        title={t('rating_zero')}
        disabled={disabled}
        data-testid={`${testId}-0`}
        onClick={() => tap(0)}
        style={{ ...target, color: tapped === 0 || value === 0 ? 'var(--danger, #b3261e)' : 'var(--tx2, var(--tx))', fontSize: phone ? 16 : 13 }}
      >
        ✕
      </button>
      {[1, 2, 3, 4, 5].map((n) => {
        const on = n <= shown && shown > 0
        return (
          <button
            key={n}
            type="button"
            aria-label={t('rating_n').replace('{n}', String(n))}
            aria-pressed={value === n}
            title={t('rating_n').replace('{n}', String(n))}
            disabled={disabled}
            data-testid={`${testId}-${n}`}
            onClick={() => tap(n)}
            onMouseEnter={() => setHover(n)}
            onFocus={() => setHover(n)}
            onBlur={() => setHover(null)}
            style={target}
          >
            <span
              aria-hidden
              style={{
                width: dot,
                height: dot,
                borderRadius: '50%',
                border: '1.5px solid var(--ac)',
                background: on ? 'var(--ac)' : 'transparent',
                transition: 'background 80ms',
              }}
            />
          </button>
        )
      })}
    </span>
  )
}
