'use client'

// « Lu · <title> » on the day a book was read (Bibliothèque, ReadingList.md §3.5): one plain line per book, a tap opens its
// book page. Read only; the book is changed on its page.
import Link from 'next/link'
import { useI18n } from '@/lib/i18n/context'
import type { JournalDayReading } from '@/lib/journal/readings'

export function JournalDayReadings({ readings }: { readings: JournalDayReading[] | undefined }) {
  const { t } = useI18n()
  if (!readings?.length) return null
  return (
    <div style={{ display: 'grid', gap: 4 }} data-testid="js-readings">
      {readings.map((r) => (
        <Link
          key={r.id}
          href={`/atelier/library?book=${r.id}`}
          data-testid={`js-reading-${r.id}`}
          style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 14, color: 'var(--tx)', textDecoration: 'none', overflowWrap: 'anywhere' }}
        >
          <span aria-hidden="true">📖</span>
          <span>
            {t('bk_read_day_fmt').replace('{title}', r.title)}
            {r.author ? <span style={{ color: 'var(--tx3)' }}>{` · ${r.author}`}</span> : null}
          </span>
        </Link>
      ))}
    </div>
  )
}
