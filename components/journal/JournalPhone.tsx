'use client'

// The phone face of the Journal stream (design 2026-11-22): the app opens here, today first. Header:
// ☰ · « Journal » · the scale (tap: Jours → Mois → Années; or pinch the list). The record bar comes from
// TodayFrame (same doors as before). The default; `/hub?stream=0` (a cookie keeps it) goes back to the
// day page, `/hub?stream=1` returns here.

import { useState } from 'react'
import Link from 'next/link'
import { useI18n } from '@/lib/i18n/context'
import { PhoneMenuButton } from '@/components/shared/PhoneMenu'
import { JournalStream } from '@/components/journal/JournalStream'
import type { JournalStreamPage } from '@/lib/journal/stream'


export { JournalStreamSwitchKeeper } from '@/components/journal/StreamSwitchKeeper'
import { JournalStreamSwitchKeeper } from '@/components/journal/StreamSwitchKeeper'

export function JournalPhone({
  initial,
  suggestions = null,
  waiting = null,
}: {
  initial: JournalStreamPage
  suggestions?: { total: number; oldest: string | null } | null
  /** What the team put in and waits for Pem (team_inputs.sql; stream colours, stream_mark.sql); null for a team member. */
  waiting?: { inputs: number; links: number; colours: number } | null
}) {
  const { t } = useI18n()
  const [scale, setScale] = useState<0 | 1 | 2>(0)
  const labels = [t('js_scale_days'), t('js_scale_months'), t('js_scale_years')]
  return (
    <div data-testid="journal-phone" style={{ ['--js-head' as string]: 'calc(56px + env(safe-area-inset-top))' }}>
      <JournalStreamSwitchKeeper />
      {/* Pinned while the stream scrolls (Kaizen #37: the ☰ went away on scroll), with the open ✦ suggestions at hand. */}
      <header data-testid="journal-phone-header" style={{ position: 'sticky', top: 0, zIndex: 20, background: 'var(--bg0)', display: 'flex', alignItems: 'center', gap: 4, minHeight: 'calc(56px + env(safe-area-inset-top))', boxSizing: 'border-box', padding: 'max(6px, env(safe-area-inset-top)) 8px 2px' }}>
        <PhoneMenuButton />
        <h1 style={{ fontSize: 20, margin: '0 4px', flex: 1, minWidth: 0 }}>{t('js_title')}</h1>
        {suggestions && suggestions.total > 0 && suggestions.oldest ? (
          <Link
            href={`/hub?day=${suggestions.oldest}`}
            aria-label={t('js_suggestions_aria').replace('{n}', String(suggestions.total))}
            data-testid="journal-phone-suggestions"
            style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 12px', border: '1px solid var(--ac)', borderRadius: 999, color: 'var(--ac)', fontSize: 13, textDecoration: 'none', whiteSpace: 'nowrap' }}
          >
            ✦ {suggestions.total}
          </Link>
        ) : null}
        {waiting && waiting.inputs + waiting.links + waiting.colours > 0 ? (
          <Link
            href="/hub/fil"
            aria-label={t('ti_badge_aria').replace('{n}', String(waiting.inputs + waiting.links + waiting.colours))}
            data-testid="journal-phone-decide"
            style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', padding: '0 10px', border: '1px solid var(--rust)', borderRadius: 999, color: 'var(--rust)', fontSize: 13, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap' }}
          >
            {t('ti_badge').replace('{n}', String(waiting.inputs + waiting.links + waiting.colours))}
          </Link>
        ) : null}
        <button
          type="button"
          aria-label={t('js_scale_aria')}
          data-testid="journal-phone-scale"
          onClick={() => setScale(((scale + 1) % 3) as 0 | 1 | 2)}
          style={{ minHeight: 44, padding: '0 12px', border: '1px solid var(--bd2)', borderRadius: 999, background: 'none', color: 'var(--tx2)', fontSize: 13, cursor: 'pointer' }}
        >
          {labels[scale]} ▾
        </button>
      </header>
      {scale === 0 ? <p style={{ margin: '0 12px 2px', fontSize: 11, color: 'var(--tx3)' }}>{t('js_pinch_hint')}</p> : null}
      <JournalStream initial={initial} narrow scale={scale} onScaleChange={setScale} />
    </div>
  )
}
