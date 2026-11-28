'use client'

// WorkStateChip — single unified chip replacing the old StageChip + StatusChip pair.
// Derives state from statusId → OeuvreStatus label, with boolean fallback.

import { statusOf } from '@/lib/data'
import { useI18n } from '@/lib/i18n/context'
import { StatusChip } from '@/components/ui/StatusChip'
import { FATE_SUFFIX_KEY } from '@/lib/condition'
import type { Oeuvre } from '@/lib/types/database'

interface Props {
  o: Oeuvre
  statusLabelMap: Record<number, string>
  /** Dense table cell: dot + label, fate as a short suffix. */
  compact?: boolean
}

export function WorkStateChip({ o, statusLabelMap, compact }: Props) {
  const { t } = useI18n()
  const st = statusOf(o, statusLabelMap)
  // Catalogued but still in production (explicit status or photo pending) → yellow, not rust.
  const cls = st === 'en_production' && o.Catalogué ? 'yellow' : undefined
  // Pem 2026-11-14: the second stage was labelled « En production » too — say « Catalogué ».
  // A stolen work sits in status 10 (« Perdue ») like a lost one; its chip says « Volée » (Pem 2026-11-18).
  const label = cls === 'yellow' ? t('inv_state_catalogued') : st === 'lost' && o.fate === 'stolen' ? t('status_stolen') : undefined
  // Sold / gift keep their status after a destruction or loss; the fate rides along.
  const fate = o.fate && st !== 'destroyed' && st !== 'lost' ? o.fate : null
  // An edition (editions.sql): one entry for all its copies — « Éd. 30 » beside the studio's status.
  const ed = o.edition_kind ? (o.edition_kind === 'limited' && o.edition_size ? t('ed_chip_fmt').replace('{n}', String(o.edition_size)) : t('ed_chip_open')) : null
  if (compact) {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, minWidth: 0, maxWidth: '100%' }}>
        <StatusChip s={st} cls={cls} label={label} compact />
        {fate ? <span style={{ fontSize: 11, color: 'var(--tx3)', whiteSpace: 'nowrap' }}>· {t(FATE_SUFFIX_KEY[fate])}</span> : null}
        {ed ? <span data-testid="work-edition-chip" style={{ fontSize: 11, color: 'var(--tx2)', whiteSpace: 'nowrap' }}>· {ed}</span> : null}
      </span>
    )
  }
  return (
    <>
      <StatusChip s={st} cls={cls} label={label} />
      {fate ? (
        <span className="chip mt" style={{ marginLeft: 4 }}>
          {t(FATE_SUFFIX_KEY[fate])}
        </span>
      ) : null}
      {ed ? <span className="chip" data-testid="work-edition-chip" style={{ marginLeft: 4 }}>{ed}</span> : null}
    </>
  )
}
