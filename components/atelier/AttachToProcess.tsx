'use client'

// « → Dossier »: attach a Vault paper (a scan, a letter) to its dossier (Kaizen, Pem 2026-11-30: « this scan is
// specifically a letter for a pipeline task I did … that needs to be filed as such »). One shared piece for the scan
// card (JournalDayScans), the scan's Journal card (EntryFold ScanHead) and the Vault detail panel. It opens a list of
// dossiers — open ones first, then by name, the current one marked — and calls the one attach door, which also puts
// the dossier's person on the paper when it has none and files it (Applications/Pending or /Past).
import { useMemo, useState } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { surfaceError } from '@/lib/error-reporter/client'
import { attachDocumentToProcess, processChoicesFor, type ProcessChoice } from '@/app/atelier/(portal)/vault/actions'
import { pipelineTypeLabel, type ProcessType } from '@/components/atelier/pipeline/pipeline-shared'

export type AttachResult = { processId: string | null; contactId: number | null; folder: string | null }

export function AttachToProcess({ docId, testId, onDone }: { docId: string; testId: string; onDone?: (r: AttachResult) => void }) {
  const { t, lang } = useI18n()
  const [open, setOpen] = useState(false)
  const [choices, setChoices] = useState<ProcessChoice[] | null>(null)
  const [current, setCurrent] = useState<string | null>(null)
  const [label, setLabel] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)

  const errText = (code: string) => (code === 'gone' ? t('ppr_err_gone') : `${t('error_prefix')} ${code}`)

  const toggle = async () => {
    if (open) {
      setOpen(false)
      return
    }
    setOpen(true)
    try {
      const res = await processChoicesFor(docId)
      if ('error' in res) {
        toast.error(errText(res.error))
        setOpen(false)
        return
      }
      setChoices(res.choices)
      setCurrent(res.current)
      setLabel(res.current ? res.choices.find((c) => c.id === res.current)?.nom ?? null : null)
    } catch (e) {
      surfaceError(t('ppr_attach_title'), e, { source: 'attach-to-process.choices' })
      setOpen(false)
    }
  }

  const pick = async (processId: string | null) => {
    setBusy(true)
    try {
      const res = await attachDocumentToProcess(docId, processId)
      if ('error' in res) {
        toast.error(errText(res.error))
        return
      }
      const nom = processId ? choices?.find((c) => c.id === processId)?.nom ?? '' : ''
      setCurrent(res.processId)
      setLabel(processId ? nom : null)
      setOpen(false)
      if (!processId) toast.success(t('ppr_detached_toast'))
      else if (res.moved > 0 && res.folder) toast.success(t('ppr_attached_folder_toast').replace('{nom}', nom).replace('{folder}', res.folder))
      // An exhibition's, an edition's, an event's papers are never filed: said, so nobody looks for it in Applications.
      else if (!res.files) toast.success(t('ppr_attached_stays_toast').replace('{nom}', nom))
      else toast.success(t('ppr_attached_toast').replace('{nom}', nom))
      if (res.papersError) toast.error(`${t('ppr_papers_not_moved')} ${res.papersError}`)
      onDone?.({ processId: res.processId, contactId: res.contactId, folder: res.folder })
    } catch (e) {
      surfaceError(t('ppr_attach_title'), e, { source: 'attach-to-process.attach' })
    } finally {
      setBusy(false)
    }
  }

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return (choices ?? []).filter((c) => !needle || c.nom.toLowerCase().includes(needle))
  }, [choices, q])

  const row = { display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 44, padding: '6px 10px', border: 0, borderTop: '1px solid var(--bd)', background: 'none', color: 'var(--tx)', textAlign: 'left' as const, font: 'inherit', fontSize: 13, cursor: 'pointer' }

  return (
    <div data-testid={testId} style={{ display: 'flex', flexDirection: 'column', gap: 6, width: '100%' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <button type="button" className="btn ghost sm" aria-expanded={open} disabled={busy} onClick={() => void toggle()} data-testid={`${testId}-open`} style={{ minHeight: 44 }}>
          {label ? t('ppr_attached_to').replace('{nom}', label) : t('ppr_attach')}
        </button>
      </div>
      {open ? (
        <div role="group" aria-label={t('ppr_attach_title')} style={{ border: '1px solid var(--bd)', borderRadius: 6, maxWidth: 520 }}>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('ppr_attach_search')}
            aria-label={t('ppr_attach_search')}
            data-testid={`${testId}-search`}
            style={{ width: '100%', minHeight: 44, padding: '0 10px', border: 0, background: 'transparent', color: 'var(--tx)', fontSize: 16, boxSizing: 'border-box' }}
          />
          <div style={{ maxHeight: 264, overflowY: 'auto' }}>
            {choices === null ? (
              <p style={{ margin: 0, padding: 10, fontSize: 12, color: 'var(--tx3)' }}>{t('ppr_attach_loading')}</p>
            ) : shown.length === 0 ? (
              <p style={{ margin: 0, padding: 10, fontSize: 12, color: 'var(--tx3)' }}>{t('ppr_attach_none')}</p>
            ) : (
              shown.map((c) => (
                <button key={c.id} type="button" disabled={busy || c.id === current} onClick={() => void pick(c.id)} data-testid={`${testId}-pick-${c.id}`} style={{ ...row, cursor: c.id === current ? 'default' : 'pointer' }}>
                  <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', fontWeight: c.id === current ? 600 : 400 }}>
                    {c.nom}
                    {c.type ? <span style={{ display: 'block', fontSize: 11, color: 'var(--tx3)', fontWeight: 400 }}>{pipelineTypeLabel(c.type as ProcessType, lang)}</span> : null}
                  </span>
                  <span style={{ fontSize: 11, color: c.open ? 'var(--ac)' : 'var(--tx3)', flexShrink: 0 }}>
                    {c.id === current ? `✓ ${t('ppr_attach_current')}` : c.open ? t('ppr_attach_open') : t('ppr_attach_closed')}
                  </span>
                </button>
              ))
            )}
          </div>
          {current ? (
            <button type="button" disabled={busy} onClick={() => void pick(null)} data-testid={`${testId}-detach`} style={{ ...row, color: 'var(--rust)' }}>
              {t('ppr_detach')}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
