'use client'

// THE dotted chip of an `@name` with no card, looked up by the studio PC (docs/archive/design/2026-11-28/NameLookup.md): one
// piece wherever a record's links show — the Journal stream (desk + phone), the day screens of the desk and of /hub —
// so a screen that queues a lookup also shows it (lead's flow review, 2026-11-30). Not a link: it becomes the real `@`
// chip when Pem accepts the proposal on Bureau IA. « recherche en attente » while the PC has not answered,
// « proposition à décider » once it has.

import type { CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import type { NameLookupChip } from '@/lib/inspiration-photo'

export function LookupChips({ lookups, style }: { lookups?: NameLookupChip[] | null; style?: CSSProperties }) {
  const { t } = useI18n()
  if (!lookups?.length) return null
  return (
    <>
      {lookups.map((n) => (
        <span
          key={`n-${n.name}`}
          data-testid="js-lookup"
          title={t('lp_lookup_title')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            maxWidth: '100%',
            border: '1px dotted var(--bd2, var(--bd))',
            borderRadius: 999,
            padding: '2px 9px',
            fontSize: 12,
            color: 'var(--tx3)',
            overflowWrap: 'anywhere',
            ...style,
          }}
        >
          @ {n.name} · {t(n.ready ? 'lp_lookup_ready' : 'lp_lookup_waiting')}
        </span>
      ))}
    </>
  )
}
