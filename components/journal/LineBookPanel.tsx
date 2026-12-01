'use client'

// A Journal line's « 📖 Livre » (docs/archive/design/2026-11-30/ReadingList.md §3.2): make a book from the line (the form, the
// line's first words as the title) or link the line to a book already in the Bibliothèque. Both go through the one door
// `save_reading` (the paper, its author card and the link, all or nothing).

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { useUnsavedCloseGuard } from '@/hooks/useUnsavedCloseGuard'
import { BookForm } from '@/components/atelier/library/BookForm'
import { libraryErrorText } from '@/components/atelier/library/library-ui'
import { linkBookToEntry, searchBooksToLink } from '@/app/atelier/(portal)/library/actions'

const rowSt: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', width: '100%', minHeight: 44, padding: '6px 10px', background: 'none', border: 0, borderBottom: '1px solid var(--bd)', color: 'var(--tx)', textAlign: 'left', font: 'inherit', fontSize: 15, cursor: 'pointer', boxSizing: 'border-box' }

export function LineBookPanel({ entryId, text, isAdmin, onClose, onDone }: { entryId: number; text: string; isAdmin: boolean; onClose: () => void; onDone: () => void }) {
  const { t } = useI18n()
  const [mode, setMode] = useState<'pick' | 'new'>('pick')
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Array<{ id: string; title: string; author: string | null }>>([])
  const [busy, setBusy] = useState(false)
  const seq = useRef(0)
  // A new book filled in (by hand or from a cover) and closed without saving: asked, never lost.
  const [dirty, setDirty] = useState(false)
  const saveRef = useRef<(() => Promise<boolean>) | null>(null)
  const { attemptClose, unsavedDialog } = useUnsavedCloseGuard({ isDirty: dirty && mode === 'new', onClose, performSave: async () => (saveRef.current ? saveRef.current() : true) })
  const firstWords = text.replace(/\s+/g, ' ').trim().split(/[.!?\n]/)[0].slice(0, 80)

  useEffect(() => {
    const word = q.trim()
    if (mode !== 'pick' || word.length < 2) {
      setResults([])
      return
    }
    const mine = ++seq.current
    const id = window.setTimeout(() => {
      void searchBooksToLink(word).then((r) => {
        if (mine === seq.current) setResults(r)
      })
    }, 200)
    return () => window.clearTimeout(id)
  }, [q, mode])

  async function link(bookId: string) {
    if (busy) return
    setBusy(true)
    const res = await linkBookToEntry(bookId, entryId)
    setBusy(false)
    if ('error' in res) {
      toast.error(libraryErrorText(res.error, t))
      return
    }
    toast.success(t(isAdmin ? 'bk_linked' : 'bk_linked_waiting'))
    onDone()
  }

  return (
    <div role="dialog" aria-label={t('bk_menu_book')} data-testid="line-book-panel" style={{ display: 'grid', gap: 10, padding: 14, border: '1px solid var(--bd2)', borderRadius: 12, background: 'var(--bg1)' }}>
      {unsavedDialog}
      <div style={{ fontWeight: 600 }}>{t('bk_menu_book')}</div>
      <div style={{ display: 'flex', gap: 6 }}>
        <button type="button" className="btn sm" aria-pressed={mode === 'pick'} onClick={() => setMode('pick')} style={{ minHeight: 44, opacity: mode === 'pick' ? 1 : 0.6 }}>
          {t('bk_link_existing')}
        </button>
        <button type="button" className="btn sm" aria-pressed={mode === 'new'} onClick={() => setMode('new')} data-testid="line-book-new" style={{ minHeight: 44, opacity: mode === 'new' ? 1 : 0.6 }}>
          {t('bk_link_new')}
        </button>
      </div>
      {mode === 'pick' ? (
        <div style={{ display: 'grid', gap: 6 }}>
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('bk_link_existing_ph')} aria-label={t('bk_link_existing_ph')} autoFocus style={{ minHeight: 44, boxSizing: 'border-box', padding: 10, fontSize: 15 }} data-testid="line-book-search" />
          {results.map((r) => (
            <button key={r.id} type="button" disabled={busy} onClick={() => void link(r.id)} data-testid="line-book-result" style={rowSt}>
              <span style={{ overflowWrap: 'anywhere' }}>{r.title}</span>
              <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{r.author ?? t('bk_no_author')}</span>
            </button>
          ))}
        </div>
      ) : (
        <BookForm book={null} entryId={entryId} seedTitle={firstWords} onCancel={attemptClose} onDirty={setDirty} saveRef={saveRef} onSaved={() => onDone()} />
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button type="button" className="btn ghost sm" onClick={attemptClose} style={{ minHeight: 44 }}>
          {t('bk_close')}
        </button>
      </div>
    </div>
  )
}
