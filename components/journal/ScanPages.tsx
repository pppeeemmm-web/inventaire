'use client'

// « Ouvrir » on a scan (docs/archive/design/2026-11-30/ScanAvif.scope.md): one shared opener for every place that shows a scan
// or a Vault paper — the scan card (JournalDayScans), the scan's Journal card (EntryFold ScanHead), a team member's held
// scan (TeamInputsDecide), a dossier's « Papiers » (ProcessPapers), an idea's documents (ConceptDocuments) and the Vault.
// The server decides (door `scanPages`): a page-scan shows its pages, one under the other, with « PDF » (door
// `scanPdf`, made once and kept); any other paper — an older PDF scan, a shared file — opens its file in a new tab,
// as before. A sheet on the phone, a panel on the desk.
import { useCallback, useState, type ReactNode } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { surfaceError } from '@/lib/error-reporter/client'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { PhoneSheet } from '@/components/shared/phone/PhoneSheet'
import { PemModalOverlay } from '@/components/shared/PemModalOverlay'
import { scanPages, scanPdf } from '@/app/atelier/(portal)/vault/actions'

type Open = { docId: string; name: string; pages: string[] }

function Pages({ open }: { open: Open }) {
  const { t } = useI18n()
  // A page the Vault no longer has (or that never arrived) is said, never a broken image.
  const [missing, setMissing] = useState<Set<number>>(new Set())
  return (
    <div data-testid="scan-pages" style={{ display: 'grid', gap: 12 }}>
      {open.pages.map((url, i) => (
        <figure key={url} style={{ margin: 0 }}>
          {missing.has(i) ? (
            <p role="alert" data-testid={`scan-page-${i + 1}-missing`} style={{ margin: 0, padding: 16, background: 'var(--bg3)', borderRadius: 6, fontSize: 13, color: 'var(--rust)', textAlign: 'center' }}>
              {t('scan_page_missing').replace('{n}', String(i + 1))}
            </p>
          ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a signed Vault URL, shown as stored (AVIF)
          <img
            onError={() => setMissing((m) => new Set(m).add(i))}
            src={url}
            alt={t('scan_page_n').replace('{n}', String(i + 1)).replace('{total}', String(open.pages.length))}
            loading={i === 0 ? 'eager' : 'lazy'}
            data-testid={`scan-page-${i + 1}`}
            style={{ display: 'block', width: '100%', height: 'auto', maxWidth: '100%', background: 'var(--bg3)', borderRadius: 6 }}
          />
          )}
          <figcaption style={{ fontSize: 12, color: 'var(--tx3)', marginTop: 4, textAlign: 'center' }}>
            {t('scan_page_n').replace('{n}', String(i + 1)).replace('{total}', String(open.pages.length))}
          </figcaption>
        </figure>
      ))}
    </div>
  )
}

/**
 * The opener: `open(docId, name)` answers false when the paper has no file to open (a link, a local copy — the caller
 * keeps its own way); `sheet` is the viewer to render once, anywhere in the caller.
 */
export function useScanOpener(): { open: (docId: string, name: string) => Promise<boolean>; sheet: ReactNode; busy: boolean } {
  const { t } = useI18n()
  const phone = useMediaQuery('(max-width: 767px)')
  const [shown, setShown] = useState<Open | null>(null)
  const [busy, setBusy] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)

  const open = useCallback(
    async (docId: string, name: string) => {
      setBusy(true)
      try {
        const res = await scanPages(docId)
        if ('error' in res) {
          if (res.error === 'no_file') return false
          toast.error(t('scan_err_open').replace('{why}', res.error))
          return true
        }
        if ('file' in res) window.open(res.file, '_blank', 'noopener')
        else setShown({ docId, name, pages: res.pages })
        return true
      } catch (e) {
        surfaceError(t('scan_err_open').replace('{why}', ''), e, { source: 'scan.open' })
        return true
      } finally {
        setBusy(false)
      }
    },
    [t],
  )

  const pdf = async () => {
    if (!shown) return
    setPdfBusy(true)
    // The tab is opened on the tap itself: the first PDF takes seconds to make, and a tab opened that long after the tap
    // is blocked by Safari. It is pointed at the PDF once made, or closed if it fails.
    const tab = window.open('', '_blank')
    if (tab) tab.opener = null
    try {
      const res = await scanPdf(shown.docId)
      if ('error' in res) {
        tab?.close()
        toast.error(t('scan_err_pdf_make').replace('{why}', res.error))
      } else if (tab) tab.location.href = res.url
      else window.open(res.url, '_blank', 'noopener')
    } catch (e) {
      tab?.close()
      surfaceError(t('scan_err_pdf_make').replace('{why}', ''), e, { source: 'scan.pdf' })
    } finally {
      setPdfBusy(false)
    }
  }

  const close = () => setShown(null)
  const pdfButton = (
    <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} disabled={pdfBusy} onClick={() => void pdf()} data-testid="scan-pages-pdf">
      {pdfBusy ? t('scan_pdf_making') : t('scan_pdf')}
    </button>
  )

  let sheet: ReactNode = null
  if (shown && phone) {
    sheet = (
      <PhoneSheet title={shown.name || t('scan_untitled')} onClose={close} testId="scan-pages-sheet" footer={pdfButton}>
        <Pages open={shown} />
      </PhoneSheet>
    )
  } else if (shown) {
    sheet = (
      <PemModalOverlay
        onClose={close}
        panelStyle={{ width: 'min(900px, calc(100vw - 32px))', maxHeight: '90vh', display: 'flex', flexDirection: 'column', padding: 0, borderRadius: 12 }}
      >
        <div data-testid="scan-pages-panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 16px', borderBottom: '1px solid var(--bd)' }}>
            <h2 style={{ fontSize: 17, margin: 0, flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
              {shown.name || t('scan_untitled')}
              <span style={{ fontSize: 12, color: 'var(--tx3)', fontWeight: 400, marginLeft: 8 }}>{t('scan_pages_count').replace('{n}', String(shown.pages.length))}</span>
            </h2>
            {pdfButton}
            <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={close}>
              {t('close')}
            </button>
          </div>
          <div style={{ overflowY: 'auto', padding: 16, minHeight: 0 }}>
            <Pages open={shown} />
          </div>
        </div>
      </PemModalOverlay>
    )
  }
  return { open, sheet, busy }
}

/** « Ouvrir » as a button, for the places that only need that (the scan cards, a held team scan). */
export function OpenScanButton({ docId, name, testId, label }: { docId: string; name: string; testId: string; label?: ReactNode }) {
  const { t } = useI18n()
  const { open, sheet, busy } = useScanOpener()
  return (
    <>
      <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} disabled={busy} onClick={() => void open(docId, name)} data-testid={testId}>
        {label ?? t('scan_open_pdf')}
      </button>
      {sheet}
    </>
  )
}
