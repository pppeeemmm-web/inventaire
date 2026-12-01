'use client'

import type { CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import type { LockedMedia } from '@/lib/locked-media'

/**
 * « 🔒 Privé · <name> » rows (Kaizen #43 slice 2): an item its author locked. Nothing opens, nothing to change — the
 * row says it is there and whose it is. Same piece on every screen (Vault, idea, person, work, day page), phone and desk.
 */
export function LockedMediaList({ items, testId = 'locked-media', style }: { items: LockedMedia[]; testId?: string; style?: CSSProperties }) {
  const { t } = useI18n()
  if (!items.length) return null
  return (
    <ul data-testid={testId} style={{ listStyle: 'none', margin: 0, padding: 0, ...style }}>
      {items.map((m) => (
        <li
          key={`${m.kind}:${m.id}`}
          data-testid={`${testId}-${m.id}`}
          title={t('sp_locked_title')}
          style={{
            display: 'flex',
            alignItems: 'center',
            minHeight: 44,
            padding: '6px 12px',
            fontSize: 13,
            color: '#7a5cd6',
            borderBottom: '1px solid var(--bd)',
            background: 'color-mix(in srgb, #7a5cd6 6%, transparent)',
            overflowWrap: 'anywhere',
          }}
        >
          {t('sp_locked_by').replace('{name}', m.author)}
        </li>
      ))}
    </ul>
  )
}
