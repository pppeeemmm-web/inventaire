'use client'

// The reading page of one research note (`/atelier/doc/<id>`): the note alone, wide, printable.
import { useI18n } from '@/lib/i18n/context'
import { MarkdownDoc } from '@/components/shared/MarkdownDoc'
import type { ResearchNote } from '@/app/atelier/(portal)/journal/research-actions'

export function ResearchNotePage({ note }: { note: ResearchNote | null }) {
  const { t } = useI18n()
  return (
    <main data-testid="research-note-page" style={{ maxWidth: 760, margin: '0 auto', padding: '20px 16px max(40px, env(safe-area-inset-bottom))', color: 'var(--tx)' }}>
      {note ? (
        <>
          <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--tx3)' }}>
            {t('research_label')}{note.day ? ` · ${note.day.split('-').reverse().join('/')}` : ''}
          </p>
          <MarkdownDoc markdown={note.markdown} testId="research-note-text" />
        </>
      ) : (
        <p style={{ color: 'var(--tx3)' }}>{t('research_gone')}</p>
      )}
    </main>
  )
}
