'use client'

// An idea's stage, drawn (Kaizen #47, Pem 2026-11-30 chose option C of docs/archive/design/2026-11-30/SeedIcon.mockup.html):
// a ground line, then a seed in the soil · a sprout · a tree. Replaces the emoji 🌰 🌱 🌳, which Windows drew as a
// brown blob. One piece for every screen that shows a stage.

import { useI18n } from '@/lib/i18n/context'
import type { Stage } from '@/components/atelier/concepts/idea-ui'

/** `decorative`: the stage's word is already written beside it (no second reading by a screen reader). */
export default function StageIcon({ stage, size = 18, decorative = false }: { stage: Stage; size?: number; decorative?: boolean }) {
  const { t } = useI18n()
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': t(`ideas_maturity_${stage}` as never) })}
      data-stage={stage}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}
    >
      {stage === 'graine' ? (
        <>
          <path d="M4 21h20" stroke="var(--tx3)" strokeWidth="1.4" />
          <ellipse cx="14" cy="18" rx="4" ry="2.6" fill="var(--ac)" />
        </>
      ) : stage === 'pousse' ? (
        <>
          <path d="M4 21h20" stroke="var(--tx3)" strokeWidth="1.4" />
          <path d="M14 21v-9" stroke="var(--sage)" strokeWidth="1.8" />
          <path d="M14 14c-4 0-6-2-6-5 3 0 6 1.5 6 5zM14 12c0-3.5 2.5-5 6-5 0 3-2.5 5-6 5z" fill="var(--sage)" />
        </>
      ) : (
        <>
          <path d="M4 24h20" stroke="var(--tx3)" strokeWidth="1.4" />
          <path d="M14 24v-8" stroke="var(--tx2)" strokeWidth="2" />
          <circle cx="14" cy="11" r="7" fill="var(--sage)" />
        </>
      )}
    </svg>
  )
}
