'use client'

// Research notes of the day, in the Journal stream (docs/design/2026-11-29/ResearchEntries.md): one plain line per
// note. A tap opens it in place, formatted; « Replier » folds it back; « Ouvrir dans un onglet » is the reading page.
// On a desk, resting the pointer on the line shows the note's first lines. Read only.
import { Fragment, useState, type CSSProperties, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { surfaceError } from '@/lib/error-reporter/client'
import type { JournalDayResearch as Research } from '@/lib/journal/research'
import { readResearchNote } from '@/app/atelier/(portal)/journal/research-actions'

const MarkdownDoc = dynamic(() => import('@/components/shared/MarkdownDoc').then((m) => m.MarkdownDoc), { ssr: false })

const btn: CSSProperties = { minHeight: 44 }

function ResearchLine({ note }: { note: Research }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [peek, setPeek] = useState(false)
  const [markdown, setMarkdown] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [missing, setMissing] = useState(false)

  const toggle = async () => {
    const next = !open
    setOpen(next)
    setPeek(false)
    if (!next || markdown) return
    setBusy(true)
    try {
      const res = await readResearchNote(note.id)
      if ('error' in res) setMissing(true)
      else setMarkdown(res.note.markdown)
    } catch (e) {
      surfaceError(t('research_err_read'), e, { source: 'journal.research.read' })
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!markdown) return
    try {
      await navigator.clipboard.writeText(markdown)
      toast.success(t('scan_copied'))
    } catch (e) {
      surfaceError(t('scan_err_copy'), e, { source: 'journal.research.copy' })
    }
  }

  return (
    <article
      data-testid="journal-research"
      style={{ position: 'relative', border: '1px solid var(--bd)', borderRadius: 10, background: 'var(--bg1)' }}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse' && !open) setPeek(true) }}
      onPointerLeave={() => setPeek(false)}
    >
      <button
        type="button"
        onClick={() => void toggle()}
        aria-expanded={open}
        data-testid="journal-research-toggle"
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 48, padding: '8px 12px', background: 'none', border: 0, color: 'var(--tx)', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
      >
        <span aria-hidden="true" style={{ fontSize: 18, flexShrink: 0 }}>🔎</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 12, color: 'var(--tx3)' }}>{t('research_label')}</span>
          <span style={{ display: 'block', fontSize: 15, overflowWrap: 'anywhere' }}>{note.name}</span>
        </span>
        <span aria-hidden="true" style={{ color: 'var(--tx3)', flexShrink: 0 }}>{open ? '▴' : '▾'}</span>
      </button>

      {peek && note.excerpt ? (
        <div
          data-testid="journal-research-peek"
          style={{ position: 'absolute', left: 12, right: 12, top: '100%', zIndex: 5, marginTop: 4, padding: '10px 12px', background: 'var(--bg1)', border: '1px solid var(--bd)', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.18)', fontSize: 13, color: 'var(--tx3)', pointerEvents: 'none' }}
        >
          {note.excerpt}
        </div>
      ) : null}

      {open ? (
        <div data-testid="journal-research-body" style={{ padding: '4px 12px 12px', display: 'grid', gap: 10, minWidth: 0 }}>
          {busy && !markdown ? <p style={{ margin: 0, fontSize: 13, color: 'var(--tx3)' }}>{t('loading')}</p> : null}
          {missing ? <p style={{ margin: 0, fontSize: 13, color: 'var(--tx3)' }}>{t('research_gone')}</p> : null}
          {/* Actions above the text: the text scrolls in its own frame, so a row under it was out of sight (Pem 2026-11-29). */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button type="button" className="btn primary sm" style={btn} onClick={() => setOpen(false)}>{t('scan_fold')}</button>
            <a className="btn ghost sm" style={{ ...btn, display: 'inline-flex', alignItems: 'center' }} href={`/atelier/doc/${note.id}`} target="_blank" rel="noopener" data-testid="journal-research-tab">{t('research_open_tab')}</a>
            {markdown ? <button type="button" className="btn ghost sm" style={btn} onClick={() => void copy()}>{t('scan_copy')}</button> : null}
          </div>
          {markdown ? (
            <>
              <div style={{ maxHeight: '70vh', overflowY: 'auto', minWidth: 0 }}>
                <MarkdownDoc markdown={markdown} testId="journal-research-text" />
              </div>
              <div>
                <button type="button" className="btn ghost sm" style={btn} onClick={() => setOpen(false)}>{t('scan_fold')}</button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
    </article>
  )
}

/** `wrap`: the stream draws each note inside its own colour edge (StreamDecide.md); without it, the lines alone. */
export function JournalDayResearch({ notes, wrap }: { notes: Research[] | undefined; wrap?: (note: Research, line: ReactNode) => ReactNode }) {
  if (!notes?.length) return null
  return (
    <section data-testid="journal-day-research" style={{ display: 'grid', gap: 6 }}>
      {notes.map((n) => (
        <Fragment key={n.id}>{wrap ? wrap(n, <ResearchLine note={n} />) : <ResearchLine note={n} />}</Fragment>
      ))}
    </section>
  )
}
