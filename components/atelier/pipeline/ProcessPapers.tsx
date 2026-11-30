'use client'

// A dossier's papers (Kaizen, Pem 2026-11-30: the letter « needs to be filed as such », to review it for the next
// application): the Vault documents attached to it, newest first — shared by the desk drawer (PipelineProcessDrawer)
// and the phone sheet (PipelinePhone), and an exhibition / edition / event's own screen (EventView, `bare`: its section
// carries the title). A tap opens the file (or its web link). Read again when the status changes,
// since the papers may have moved folder. Rules: docs/design/2026-11-30/ProcessPapers.scope.md.
import { useEffect, useState } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { surfaceError } from '@/lib/error-reporter/client'
import { listProcessPapers, type ProcessPaper } from '@/app/atelier/(portal)/pipeline/actions'
import { getSignedUrl } from '@/app/atelier/(portal)/vault/actions'

export function ProcessPapers({ processId, statut, bare = false }: { processId: string; statut?: string | null; bare?: boolean }) {
  const { t, lang } = useI18n()
  const [papers, setPapers] = useState<ProcessPaper[] | null>(null)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    listProcessPapers(processId)
      .then((res) => {
        if (!live) return
        if ('error' in res) setErr(res.error)
        else {
          setErr(null)
          setPapers(res.papers)
        }
      })
      .catch((e) => {
        if (live) setErr(e instanceof Error ? e.message : String(e))
      })
    return () => {
      live = false
    }
  }, [processId, statut])

  const open = async (p: ProcessPaper) => {
    try {
      if (p.storagePath) {
        const res = await getSignedUrl(p.storagePath)
        if ('error' in res) toast.error(`${t('error_prefix')} ${res.error}`)
        else window.open(res.url, '_blank', 'noopener')
      } else if (p.url) {
        window.open(p.url.startsWith('http') ? p.url : `https://${p.url}`, '_blank', 'noopener')
      }
    } catch (e) {
      surfaceError(t('ppr_papers_error'), e, { source: 'pipeline.papers.open' })
    }
  }

  const day = (iso: string) => new Date(iso).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })

  return (
    <div data-testid="process-papers" style={{ marginTop: bare ? 0 : 16 }}>
      {bare ? null : <div className="t-label" style={{ marginBottom: 6 }}>{t('ppr_papers')}</div>}
      {err ? (
        <p role="alert" style={{ margin: 0, fontSize: 12, color: 'var(--rust)' }}>{t('ppr_papers_error')} {err}</p>
      ) : papers === null ? null : papers.length === 0 ? (
        <p style={{ margin: 0, fontSize: 12, color: 'var(--tx3)' }}>{t('ppr_papers_none')}</p>
      ) : (
        papers.map((p) => {
          const can = !!(p.storagePath || p.url)
          return (
            <button
              key={p.id}
              type="button"
              disabled={!can}
              onClick={() => void open(p)}
              data-testid={`process-paper-${p.id}`}
              style={{
                display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 44, padding: '6px 0',
                border: 0, borderTop: '1px solid var(--bd)', background: 'none', color: 'var(--tx)', textAlign: 'left',
                cursor: can ? 'pointer' : 'default', font: 'inherit', fontSize: 13,
              }}
            >
              <span aria-hidden="true" style={{ fontSize: 16 }}>📄</span>
              <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                {p.name}
                <span style={{ display: 'block', fontSize: 11, color: 'var(--tx3)' }}>
                  {day(p.createdAt)}{p.folder ? ` · ${p.folder}` : ''}
                </span>
              </span>
              {can ? <span style={{ color: 'var(--ac)', fontSize: 12, flexShrink: 0 }}>{t('ppr_open_paper')}</span> : null}
            </button>
          )
        })
      )}
    </div>
  )
}
