'use client'

// « → Idée »: a research note (a Vault document of kind « recherche ») hangs from an idea (Pem 30/11: « linking it to an
// idea is enough »). The note then shows on the idea's page (ConceptDocuments) and stays on its day in the Journal.
// The same feel as « → Dossier » (AttachToProcess): a list with a search, the current idea marked, « Détacher ».
// One door each way: ideaChoicesForDocument (read) and setDocumentConcept (write), both admin only.
import { useMemo, useState } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { surfaceError } from '@/lib/error-reporter/client'
import { matchIdeaTitle } from '@/lib/ideas/match'
import { ideaChoicesForDocument, setDocumentConcept, type IdeaChoice } from '@/app/atelier/(portal)/concepts/document-actions'

/** `glimpse`: what the idea is about (#76), carried by the day read; a fresh « → Idée » pick has none until the day is read again. */
export type AttachedIdea = { id: string; title: string; glimpse?: string | null } | null

export function AttachToIdea({ docId, idea, testId, onDone }: { docId: string; idea: AttachedIdea; testId: string; onDone: (idea: AttachedIdea) => void }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [choices, setChoices] = useState<IdeaChoice[] | null>(null)
  const [current, setCurrent] = useState<string | null>(idea?.id ?? null)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)

  const errText = (code: string) =>
    code === 'gone' ? t('research_idea_err_gone') : code === 'idea_gone' ? t('research_idea_err_idea_gone') : `${t('error_prefix')} ${code}`

  const toggle = async () => {
    if (open) {
      setOpen(false)
      return
    }
    setOpen(true)
    try {
      const res = await ideaChoicesForDocument(docId)
      if ('error' in res) {
        toast.error(errText(res.error))
        setOpen(false)
        return
      }
      setChoices(res.choices)
      setCurrent(res.current)
    } catch (e) {
      surfaceError(t('research_idea_title'), e, { source: 'attach-to-idea.choices' })
      setOpen(false)
    }
  }

  const pick = async (conceptId: string | null) => {
    setBusy(true)
    try {
      const res = await setDocumentConcept(docId, conceptId)
      if ('error' in res) {
        toast.error(errText(res.error))
        return
      }
      const title = res.conceptId ? choices?.find((c) => c.id === res.conceptId)?.title ?? '' : ''
      setCurrent(res.conceptId)
      setOpen(false)
      toast.success(res.conceptId ? t('research_idea_done').replace('{title}', title) : t('research_idea_detached'))
      onDone(res.conceptId ? { id: res.conceptId, title } : null)
    } catch (e) {
      surfaceError(t('research_idea_title'), e, { source: 'attach-to-idea.set' })
    } finally {
      setBusy(false)
    }
  }

  const shown = useMemo(() => {
    // The same matcher as the `#` picker and « Relier » (lib/ideas/match.ts, Kaizen #81): accents and case off, every word.
    return (choices ?? []).filter((c) => matchIdeaTitle(c.title, q))
  }, [choices, q])

  const row = { display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 44, padding: '6px 10px', border: 0, borderTop: '1px solid var(--bd)', background: 'none', color: 'var(--tx)', textAlign: 'left' as const, font: 'inherit', fontSize: 13, cursor: 'pointer' }

  return (
    <div data-testid={testId} style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
      <div>
        <button type="button" className="btn ghost sm" aria-expanded={open} disabled={busy} onClick={() => void toggle()} data-testid={`${testId}-open`} style={{ minHeight: 44 }}>
          {idea ? t('research_idea_change') : t('research_idea_attach')}
        </button>
      </div>
      {open ? (
        <div role="group" aria-label={t('research_idea_title')} style={{ border: '1px solid var(--bd)', borderRadius: 6, maxWidth: 520 }}>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('research_idea_search')}
            aria-label={t('research_idea_search')}
            data-testid={`${testId}-search`}
            style={{ width: '100%', minHeight: 44, padding: '0 10px', border: 0, background: 'transparent', color: 'var(--tx)', fontSize: 16, boxSizing: 'border-box' }}
          />
          <div style={{ maxHeight: 264, overflowY: 'auto' }}>
            {choices === null ? (
              <p style={{ margin: 0, padding: 10, fontSize: 12, color: 'var(--tx3)' }}>{t('loading')}</p>
            ) : shown.length === 0 ? (
              <p style={{ margin: 0, padding: 10, fontSize: 12, color: 'var(--tx3)' }}>{t('research_idea_none')}</p>
            ) : (
              shown.map((c) => (
                <button key={c.id} type="button" disabled={busy || c.id === current} onClick={() => void pick(c.id)} data-testid={`${testId}-pick-${c.id}`} style={{ ...row, cursor: c.id === current ? 'default' : 'pointer' }}>
                  <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', fontWeight: c.id === current ? 600 : 400 }}>✦ {c.title}</span>
                  {c.id === current ? <span style={{ fontSize: 11, color: 'var(--ac)', flexShrink: 0 }}>✓ {t('research_idea_current')}</span> : null}
                </button>
              ))
            )}
          </div>
          {current ? (
            <button type="button" disabled={busy} onClick={() => void pick(null)} data-testid={`${testId}-detach`} style={{ ...row, color: 'var(--rust)' }}>
              {t('research_idea_detach')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
