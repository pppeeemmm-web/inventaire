'use client'

// One book's page: a drawer on the desk, a full sheet on the phone (docs/archive/design/2026-11-30/ReadingList.md §3). The form
// (BookForm → the door save_reading), where the copy is, its moments (the Journal lines that name it, as their own cards —
// each also lives on its day), the idea it started, the works it fed, other books by the author. Reads GET /api/library.

import { useCallback, useEffect, useRef, useState, useTransition, type CSSProperties } from 'react'
import Link from 'next/link'
import { useI18n } from '@/lib/i18n/context'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { useEscapeClose } from '@/hooks/useEscapeClose'
import { useUnsavedCloseGuard } from '@/hooks/useUnsavedCloseGuard'
import { toast } from '@/lib/ui/toast'
import { todayCalendarDayInParis } from '@/lib/session-calendar-day'
import { EntryCard } from '@/components/journal/JournalStream'
import { WorkRef } from '@/components/atelier/WorkRef'
import type { BookDesk } from '@/lib/library/read'
import { deleteBook } from '@/app/atelier/(portal)/library/actions'
import { BookForm } from './BookForm'
import { BookExpense } from './BookExpense'
import { libraryErrorText, statusLabel } from './library-ui'

const h3: CSSProperties = { fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--tx3)', margin: '16px 0 6px' }
const rowSt: CSSProperties = { display: 'flex', gap: 8, alignItems: 'center', padding: '6px 0', borderBottom: '1px solid var(--bd)', fontSize: 13, minHeight: 44, width: '100%', background: 'none', border: 0, borderBlockEnd: '1px solid var(--bd)', textAlign: 'left', color: 'var(--tx)', cursor: 'pointer' }

export function BookPage({ id, onClose, onChanged, onOpenBook }: { id: string; onClose: () => void; onChanged: () => void; onOpenBook?: (id: string) => void }) {
  const { t, lang } = useI18n()
  const narrow = useMediaQuery('(max-width: 767px)')
  const [desk, setDesk] = useState<BookDesk | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [pending, start] = useTransition()
  const saveRef = useRef<(() => Promise<boolean>) | null>(null)
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'

  const load = useCallback(async () => {
    const r = await fetch(`/api/library?id=${id}`, { cache: 'no-store' }).catch(() => null)
    const j = r ? ((await r.json().catch(() => ({ error: 'failed' }))) as BookDesk | { error: string }) : ({ error: 'failed' } as const)
    if ('error' in j) {
      setFailed(j.error)
      return
    }
    setFailed(null)
    setDesk(j)
  }, [id])

  useEffect(() => {
    setDesk(null)
    setDirty(false)
    void load()
  }, [load])

  const { attemptClose, unsavedDialog } = useUnsavedCloseGuard({ isDirty: dirty, onClose, performSave: async () => (saveRef.current ? saveRef.current() : true) })
  useEscapeClose(true, attemptClose)

  const shortDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })

  async function remove() {
    if (!window.confirm(t('bk_delete_confirm'))) return
    const res = await deleteBook(id)
    if ('error' in res) {
      toast.error(libraryErrorText(res.error, t))
      return
    }
    toast.success(t('bk_deleted'))
    onChanged()
    onClose()
  }

  const shell: CSSProperties = narrow
    ? { position: 'fixed', inset: 0, zIndex: 900, background: 'var(--bg0)', overflowY: 'auto', padding: '12px 16px max(24px, env(safe-area-inset-bottom))' }
    : { position: 'fixed', top: 0, right: 0, bottom: 0, width: 'min(520px, 100vw)', zIndex: 900, background: 'var(--bg0)', borderLeft: '1px solid var(--bd2)', boxShadow: '-8px 0 24px rgba(0,0,0,.18)', overflowY: 'auto', padding: '16px 20px 32px' }

  const d = desk
  return (
    <>
      <div role="dialog" aria-label={d?.book.title ?? t('bk_title')} data-testid="book-page" style={shell}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
          <div style={{ flex: 1, minWidth: 0, fontWeight: 600, fontSize: 17, overflowWrap: 'anywhere' }}>{d?.book.title ?? ''}</div>
          <button type="button" className="btn ghost sm" onClick={attemptClose} aria-label={t('bk_close')} data-testid="book-close" style={{ minHeight: 44, minWidth: 44 }}>
            ✕
          </button>
        </div>
        {failed ? <p style={{ color: 'var(--tx3)' }}>{libraryErrorText(failed, t)}</p> : null}
        {!d && !failed ? <p style={{ color: 'var(--tx3)' }}>{t('bk_loading')}</p> : null}
        {d ? (
          <>
            <div style={{ fontSize: 12.5, color: 'var(--tx3)', marginBottom: 10 }}>{statusLabel(d.book.status, t)}</div>
            <BookForm
              book={d.book}
              onDirty={setDirty}
              saveRef={saveRef}
              onSaved={() => {
                void load()
                onChanged()
              }}
            />
            <div style={h3}>{t('bk_exp_title')}</div>
            <BookExpense book={d.book} expense={d.expense} onChanged={() => { void load(); onChanged() }} />
            <div style={h3}>{t('bk_sec_moments')} · {d.moments.length}</div>
            {d.moments.length === 0 ? (
              <p style={{ color: 'var(--tx3)', fontSize: 13 }}>{t('bk_no_moments')}</p>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                {d.moments.map((e) => (
                  <div key={e.id}>
                    <div style={{ fontSize: 12, color: 'var(--ac)', margin: '0 0 4px 2px' }}>
                      <a href={`/atelier/journal?day=${e.event_on}`} style={{ color: 'inherit' }}>{shortDay(e.event_on)} ↗</a>
                    </div>
                    <EntryCard
                      e={e}
                      isAdmin={d.isAdmin}
                      pending={pending}
                      today={todayCalendarDayInParis()}
                      refresh={load}
                      reloadTop={load}
                      run={(fn, done) =>
                        start(async () => {
                          const res = await fn()
                          if ('error' in res) toast.error(String(res.error))
                          else if (done) toast.success(done)
                          await load()
                        })
                      }
                    />
                  </div>
                ))}
              </div>
            )}
            {d.idea ? (
              <>
                <div style={h3}>{t('bk_sec_idea')}</div>
                <Link href={`/atelier/concepts?concept=${d.idea.id}`} style={{ ...rowSt, textDecoration: 'none' }}>
                  💡 {d.idea.title}
                </Link>
              </>
            ) : null}
            {d.works.length ? (
              <>
                <div style={h3}>{t('bk_sec_works')}</div>
                {d.works.map((w) => (
                  <div key={w.id} style={{ minHeight: 44, display: 'flex', alignItems: 'center' }}>
                    <WorkRef id={w.id}>{w.title?.trim() || `#${w.id}`}</WorkRef>
                  </div>
                ))}
              </>
            ) : null}
            {d.sameAuthor.length ? (
              <>
                <div style={h3}>{t('bk_sec_same_author')}</div>
                {d.sameAuthor.map((o) => (
                  <button key={o.id} type="button" style={rowSt} onClick={() => onOpenBook?.(o.id)}>
                    <span style={{ flex: 1, minWidth: 0 }}>{o.title}</span>
                    <span style={{ color: 'var(--tx3)', fontSize: 12 }}>{statusLabel(o.status, t)}</span>
                  </button>
                ))}
              </>
            ) : null}
            <div style={{ marginTop: 24 }}>
              <button type="button" className="btn ghost sm" onClick={() => void remove()} data-testid="book-delete" style={{ minHeight: 44, color: 'var(--rd, #c0392b)' }}>
                {t('bk_delete')}
              </button>
            </div>
          </>
        ) : null}
      </div>
      {unsavedDialog}
    </>
  )
}
