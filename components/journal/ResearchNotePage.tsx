'use client'

// The reading page of one research note (`/atelier/doc/<id>`): the note alone, wide, printable.
import { useI18n } from '@/lib/i18n/context'
import { MarkdownDoc } from '@/components/shared/MarkdownDoc'
import type { ResearchNote } from '@/app/atelier/(portal)/journal/research-actions'

export function ResearchNotePage({ note }: { note: ResearchNote | null }) {
  const { t } = useI18n()
  return (
    <main data-testid="research-note-page" style={{ maxWidth: 760, margin: '0 auto', padding: '20px 16px max(40px, env(safe-area-inset-bottom))', color: 'var(--tx)' }}>
      {/* The phone's home-screen app has no tabs: « Ouvrir dans un onglet » lands here with no way out (Pem 2026-11-29).
          Back where Pem came from, or that day in the Journal when there is no history. Hidden when printed. */}
      <button
        type="button"
        className="btn ghost sm research-back"
        data-testid="research-note-back"
        style={{ minHeight: 44, marginBottom: 12 }}
        onClick={() => {
          if (window.history.length > 1) window.history.back()
          else window.location.href = note?.day ? `/atelier/journal?day=${note.day}` : '/atelier/journal'
        }}
      >
        {t('research_back')}
      </button>
      <style>{'@media print { .research-back { display: none !important; } }'}</style>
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
