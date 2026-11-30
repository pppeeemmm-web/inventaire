'use client'

// A Journal line's text, folded when long, and a scan's head (name + « Ouvrir » + « → Dossier »): shared by the stream
// (JournalStream), the phone day page (TodayClient) and the session day screen (JournalDayExtras).
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { LinkedText } from '@/components/journal/LinkedText'
import { OpenScanButton } from '@/components/journal/ScanPages'
import { AttachToProcess } from '@/components/atelier/AttachToProcess'

const textStyle: CSSProperties = { margin: '6px 0 4px', fontSize: 15, lineHeight: 1.5, overflowWrap: 'anywhere' }

/** Past this, a line is folded with « Lire la suite » (Kaizen, Pem 2026-11-30: a scan's whole text « takes up all the page »). */
const LONG_TEXT = 700
const LONG_LINES = 10

/**
 * An entry's text, folded when long: a scan's reading always (2 lines, « a preview »), any other line past
 * `LONG_TEXT` characters or `LONG_LINES` lines (6 lines). Unfolded in place; nothing is cut from the text.
 */
export function FoldText({ text, scan, testId, style = textStyle }: { text: string; scan: boolean; testId: string; style?: CSSProperties }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  // Folded but nothing hidden (a short scan, a long line that fits): no « Lire la suite » — measured once drawn.
  const [fits, setFits] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const long = scan || text.length > LONG_TEXT || text.split(/\r?\n/).length > LONG_LINES
  useLayoutEffect(() => {
    const el = box.current
    if (!el || open) return
    setFits(el.scrollHeight <= el.clientHeight + 2)
  }, [text, open, long])
  if (!long) {
    return (
      <div data-testid={testId} style={style}>
        <LinkedText text={text} />
      </div>
    )
  }
  const lines = scan ? 2 : 6
  const mask = 'linear-gradient(to bottom, #000 55%, transparent)'
  const folded = !open && !fits
  return (
    <>
      <div
        ref={box}
        data-testid={testId}
        data-folded={folded ? 'true' : 'false'}
        style={{ ...style, lineHeight: 1.5, ...(open ? {} : { maxHeight: `${lines * 1.5}em`, overflow: 'hidden' }), ...(folded ? { WebkitMaskImage: mask, maskImage: mask } : {}) }}
      >
        <LinkedText text={text} />
      </div>
      {fits && !open ? null : (
        <button type="button" className="btn ghost sm" aria-expanded={open} data-testid={`${testId}-fold`} onClick={() => setOpen((v) => !v)} style={{ minHeight: 44 }}>
          {open ? t('js_read_less') : t('js_read_more')}
        </button>
      )}
    </>
  )
}

/** A scan put in the Journal: its name, « Ouvrir » (its pages, or its file; it stays in the Vault) and « → Dossier ». */
export function ScanHead({ doc, testId }: { doc: { id: string; name: string; storagePath: string | null }; testId: string }) {
  const { t } = useI18n()
  return (
    <div data-testid={testId} style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
      <span aria-hidden="true" style={{ fontSize: 18 }}>📄</span>
      <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600, overflowWrap: 'anywhere' }}>{doc.name || t('scan_untitled')}</span>
      {doc.storagePath ? <OpenScanButton docId={doc.id} name={doc.name} testId={`${testId}-pdf`} /> : null}
      <AttachToProcess docId={doc.id} testId={`${testId}-attach`} />
    </div>
  )
}
