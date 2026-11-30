'use client'

// Document scans of the day, in the Journal stream (Pem 2026-11-29): one line per scan — name, pages, where the PC
// is with its text. A tap opens it in place: the text the PC read (admin), « Mettre dans le Journal » (the entry is
// where it gets linked to an idea, a work, a person), « Copier », « Ouvrir le PDF »; « Replier » folds it back.
// Read only here: the scan is the Vault document, the text is the PC's reading (lib/journal/scans.ts).
import { Fragment, useState, type CSSProperties, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { surfaceError } from '@/lib/error-reporter/client'
import type { JournalDayScan } from '@/lib/journal/scans'
import { ReviewMark, reviewCardStyle } from '@/components/journal/ReviewMark'
import { putScanInJournal, readScanText, type ScanText } from '@/app/atelier/(portal)/journal/scan-actions'
import { getSignedUrl } from '@/app/atelier/(portal)/vault/actions'
import { AttachToProcess } from '@/components/atelier/AttachToProcess'

const btn: CSSProperties = { minHeight: 44 }

function ScanCard({ scan, isAdmin }: { scan: JournalDayScan; isAdmin: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState<ScanText | null>(null)
  const [inJournal, setInJournal] = useState(scan.inJournal)
  const [busy, setBusy] = useState(false)
  const [missing, setMissing] = useState(false)

  const state =
    scan.state === 'read' ? t('scan_state_read').replace('{n}', String(scan.words ?? 0))
    : scan.state === 'reading' ? t('scan_state_reading')
    : scan.state === 'waiting' ? t('scan_state_waiting')
    : scan.state === 'failed' ? t('scan_state_failed')
    : ''
  const line = [scan.pages ? t('scan_pages').replace('{n}', String(scan.pages)) : '', state].filter(Boolean).join(' · ')

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (!next || text || scan.state !== 'read') return
    setBusy(true)
    try {
      const res = await readScanText(scan.id)
      if ('error' in res) setMissing(true)
      else {
        setText(res.scan)
        setInJournal(res.inJournal)
      }
    } catch (e) {
      surfaceError(t('scan_err_read'), e, { source: 'journal.scan.read' })
    } finally {
      setBusy(false)
    }
  }

  const openPdf = async () => {
    if (!scan.storagePath) return
    try {
      const res = await getSignedUrl(scan.storagePath)
      if ('error' in res) toast.error(`${t('error_prefix')} ${res.error}`)
      else window.open(res.url, '_blank', 'noopener')
    } catch (e) {
      surfaceError(t('scan_err_pdf'), e, { source: 'journal.scan.pdf' })
    }
  }

  const toJournal = async () => {
    setBusy(true)
    try {
      const res = await putScanInJournal(scan.id)
      if ('error' in res) {
        if (res.error === 'already') setInJournal(true)
        toast.error(res.error === 'too_long' ? t('scan_err_too_long') : res.error === 'already' ? t('scan_in_journal') : `${t('error_prefix')} ${res.message ?? res.error}`)
        return
      }
      setInJournal(true)
      toast.success(t('scan_put_ok'))
      router.refresh()
    } catch (e) {
      surfaceError(t('scan_err_put'), e, { source: 'journal.scan.put' })
    } finally {
      setBusy(false)
    }
  }

  const copy = async () => {
    if (!text) return
    try {
      await navigator.clipboard.writeText(text.markdown)
      toast.success(t('scan_copied'))
    } catch (e) {
      surfaceError(t('scan_err_copy'), e, { source: 'journal.scan.copy' })
    }
  }

  const blocks = text ? text.markdown.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean) : []

  return (
    <article data-testid="journal-scan" data-state={scan.state} style={{ border: '1px solid var(--bd)', borderRadius: 10, background: 'var(--bg1)', overflow: 'hidden', ...reviewCardStyle(scan.review) }}>
      <button
        type="button"
        onClick={() => void toggle()}
        aria-expanded={open}
        data-testid="journal-scan-toggle"
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 48, padding: '8px 12px', background: 'none', border: 0, color: 'var(--tx)', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}
      >
        <span aria-hidden="true" style={{ fontSize: 18, flexShrink: 0 }}>📄</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 15, overflowWrap: 'anywhere' }}>{scan.name || t('scan_untitled')}</span>
          {scan.review ? <span style={{ display: 'block', marginTop: 2 }}><ReviewMark review={scan.review} testId="journal-scan-review" /></span> : null}
          {line ? <span style={{ display: 'block', fontSize: 12, color: 'var(--tx3)' }}>{line}{inJournal ? ` · ${t('scan_in_journal')}` : ''}</span> : null}
        </span>
        <span aria-hidden="true" style={{ color: 'var(--tx3)', flexShrink: 0 }}>{open ? '▴' : '▾'}</span>
      </button>

      {open ? (
        <div data-testid="journal-scan-body" style={{ padding: '4px 12px 12px', display: 'grid', gap: 10 }}>
          {scan.notRead.length ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--rust)' }}>{t('scan_not_read').replace('{pages}', scan.notRead.join(', '))}</p>
          ) : null}
          {busy && !text ? <p style={{ margin: 0, fontSize: 13, color: 'var(--tx3)' }}>{t('loading')}</p> : null}
          {missing ? <p style={{ margin: 0, fontSize: 13, color: 'var(--tx3)' }}>{t('scan_text_gone')}</p> : null}
          {!text && !busy && !missing && scan.state !== 'read' && state ? <p style={{ margin: 0, fontSize: 13, color: 'var(--tx3)' }}>{t('scan_text_later')}</p> : null}
          {/* Actions above the text: the text scrolls in its own frame, so a row under it was out of sight (Pem 2026-11-29). */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {text && isAdmin ? (
              <button type="button" className="btn primary sm" style={btn} disabled={busy || inJournal} onClick={() => void toJournal()} data-testid="journal-scan-put">
                {inJournal ? t('scan_in_journal') : t('scan_put')}
              </button>
            ) : null}
            {text ? <button type="button" className="btn ghost sm" style={btn} onClick={() => void copy()}>{t('scan_copy')}</button> : null}
            {scan.storagePath ? <button type="button" className="btn ghost sm" style={btn} onClick={() => void openPdf()} data-testid="journal-scan-pdf">{t('scan_open_pdf')}</button> : null}
            <button type="button" className="btn ghost sm" style={btn} onClick={() => setOpen(false)}>{t('scan_fold')}</button>
          </div>
          <AttachToProcess docId={scan.id} testId={`journal-scan-attach-${scan.id}`} />
          {text ? (
            <>
              <div data-testid="journal-scan-text" style={{ maxHeight: '60vh', overflowY: 'auto', fontSize: 15, lineHeight: 1.55, overflowWrap: 'anywhere' }}>
                {blocks.map((b, i) =>
                  b.startsWith('# ') ? (
                    <h3 key={i} className="serif" style={{ fontSize: 19, margin: '0 0 8px' }}>{b.slice(2)}</h3>
                  ) : (
                    <p key={i} style={{ margin: '0 0 10px' }}>{b}</p>
                  ),
                )}
                <p style={{ margin: 0, fontSize: 12, color: 'var(--tx3)' }}>{t('scan_read_by').replace('{model}', text.model ?? '—')}</p>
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

/** `wrap`: the stream draws each scan inside its own colour edge (StreamDecide.md); without it, the cards alone. */
export function JournalDayScans({ scans, isAdmin, wrap }: { scans: JournalDayScan[] | undefined; isAdmin: boolean; wrap?: (scan: JournalDayScan, card: ReactNode) => ReactNode }) {
  const { t } = useI18n()
  if (!scans?.length) return null
  return (
    <section data-testid="journal-day-scans" style={{ display: 'grid', gap: 6 }}>
      <div className="t-eyebrow">{t('scan_heading')}</div>
      {scans.map((s) => (
        <Fragment key={s.id}>{wrap ? wrap(s, <ScanCard scan={s} isAdmin={isAdmin} />) : <ScanCard scan={s} isAdmin={isAdmin} />}</Fragment>
      ))}
    </section>
  )
}
