'use client'

// Bibliothèque — other people's books by status (docs/archive/design/2026-11-30/ReadingList.md §3, mockup
// ReadingList.mockup.html). Desk: four columns (À trouver · À lire · En cours · Lu), « Laissé » folded under them; each
// column its own page of 30 and its own count from the database. Phone: one status at a time (chips with counts), 44 px
// rows. The book page opens beside / over the list (`?book=<id>` in the address, as `?concept=` for Idées).
// Reads: GET /api/library (not Server Actions — reads must not queue behind saves).

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { MAIN_ACTION_STYLE } from '@/lib/ui/main-action'
import { useUnsavedCloseGuard } from '@/hooks/useUnsavedCloseGuard'
import { formatDated } from '@/lib/dated'
import { READING_KINDS, type Book, type ReadingKind, type ReadingStatus } from '@/lib/library/books'
import type { LibraryCounts } from '@/lib/library/read'
import { BookPage } from './BookPage'
import { BookForm } from './BookForm'
import { COLUMN_STATUSES, kindLabel, statusLabel } from './library-ui'

type ColState = { rows: Book[]; more: boolean; loaded: boolean; failed: boolean }
const EMPTY: ColState = { rows: [], more: false, loaded: false, failed: false }
const ALL_STATUSES: readonly ReadingStatus[] = [...COLUMN_STATUSES, 'laisse']

const rowBtn: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, width: '100%', textAlign: 'left', background: 'var(--bg2)', border: '1px solid var(--bd)', borderRadius: 10, padding: '10px 12px', minHeight: 56, color: 'var(--tx)', cursor: 'pointer' }

function readSelected(): string | null {
  if (typeof window === 'undefined') return null
  return new URLSearchParams(window.location.search).get('book')
}

export function LibraryHome() {
  const { t, lang } = useI18n()
  const narrow = useMediaQuery('(max-width: 767px)')
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const [cols, setCols] = useState<Record<ReadingStatus, ColState>>({ a_trouver: EMPTY, a_lire: EMPTY, en_cours: EMPTY, lu: EMPTY, laisse: EMPTY })
  const [counts, setCounts] = useState<LibraryCounts | null>(null)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [kind, setKind] = useState<ReadingKind | ''>('')
  const [phoneStatus, setPhoneStatus] = useState<ReadingStatus>('a_lire')
  const [selected, setSelected] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  // « + Livre » filled from a cover (or by hand) and closed: asked, never lost (the same guard as the book page).
  const [addDirty, setAddDirty] = useState(false)
  const addSave = useRef<(() => Promise<boolean>) | null>(null)
  const { attemptClose: closeAdd, unsavedDialog: addDialog } = useUnsavedCloseGuard({
    isDirty: addDirty,
    onClose: () => {
      setAdding(false)
      setAddDirty(false)
    },
    performSave: async () => (addSave.current ? addSave.current() : true),
  })
  const [foldOpen, setFoldOpen] = useState(false)
  const seq = useRef(0)

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search), 250)
    return () => window.clearTimeout(id)
  }, [search])

  const qs = useCallback((extra: Record<string, string>) => new URLSearchParams({ q: debounced, ...(kind ? { kind } : {}), ...extra }).toString(), [debounced, kind])

  /** Reads one column's page (offset 0 = from the top). A stale answer (another search since) is dropped. */
  const loadCol = useCallback(
    async (s: ReadingStatus, offset = 0) => {
      const mine = seq.current
      const r = await fetch(`/api/library?${qs({ status: s, offset: String(offset) })}`, { cache: 'no-store' }).catch(() => null)
      if (mine !== seq.current) return
      const j = r && r.ok ? ((await r.json()) as { rows: Book[]; more: boolean }) : null
      setCols((c) => {
        if (!j) return { ...c, [s]: { ...c[s], loaded: true, failed: true } }
        const prev = offset ? c[s].rows : []
        return { ...c, [s]: { rows: [...prev, ...j.rows.filter((x) => !prev.some((p) => p.id === x.id))], more: j.more, loaded: true, failed: false } }
      })
    },
    [qs],
  )

  const loadCounts = useCallback(async () => {
    const mine = seq.current
    const r = await fetch(`/api/library?${qs({ counts: '1' })}`, { cache: 'no-store' }).catch(() => null)
    if (mine !== seq.current) return
    if (r && r.ok) setCounts((await r.json()) as LibraryCounts)
  }, [qs])

  const reload = useCallback(() => {
    seq.current += 1
    void loadCounts()
    const wanted = narrow ? [phoneStatus] : [...COLUMN_STATUSES, ...(foldOpen ? (['laisse'] as const) : [])]
    for (const s of wanted) void loadCol(s)
  }, [loadCounts, loadCol, narrow, phoneStatus, foldOpen])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => {
    setSelected(readSelected())
    const onPop = () => setSelected(readSelected())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const open = useCallback((id: string | null) => {
    setSelected(id)
    const u = new URL(window.location.href)
    if (id) u.searchParams.set('book', id)
    else u.searchParams.delete('book')
    window.history.pushState(null, '', u)
  }, [])

  const when = (b: Book) => (b.readOn ? formatDated(b.readOn, b.readOnPrecision, b.readOnCirca, locale, { monthStyle: 'short' }) : null)

  const card = (b: Book) => (
    <button key={b.id} type="button" onClick={() => open(b.id)} data-testid={`book-row-${b.id}`} style={{ ...rowBtn, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      {b.coverUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- a signed Vault link: next/image cannot optimise it
        <img src={b.coverUrl} alt="" loading="lazy" data-testid={`book-row-cover-${b.id}`} style={{ width: 32, height: 46, objectFit: 'cover', borderRadius: 3, border: '1px solid var(--bd)', flex: 'none' }} />
      ) : null}
      <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, minWidth: 0, flex: 1 }}>
        <span style={{ overflowWrap: 'anywhere', fontSize: 15 }}>{b.title}</span>
        <span style={{ fontSize: 12, color: 'var(--tx3)', overflowWrap: 'anywhere' }}>
          {b.authorName ? t('bk_by_author_fmt').replace('{author}', b.authorName) : t('bk_no_author')} · {kindLabel(b.kind, t)}
          {b.status === 'lu' && when(b) ? ` · ${when(b)}` : ''}
          {b.place ? ` · ${b.place}` : ''}
        </span>
      </span>
    </button>
  )

  const column = (s: ReadingStatus) => {
    const c = cols[s]
    return (
      <section key={s} data-testid={`library-col-${s}`} style={{ flex: '1 1 0', minWidth: 0, display: 'grid', gap: 8, alignContent: 'start' }}>
        <div className="t-eyebrow" style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>{statusLabel(s, t)}</span>
          <span data-testid={`library-count-${s}`}>{counts ? counts[s] : ''}</span>
        </div>
        {c.failed ? <p style={{ color: 'var(--tx3)', fontSize: 13 }}>{t('bk_read_failed')}</p> : null}
        {c.loaded && !c.failed && c.rows.length === 0 ? <p style={{ color: 'var(--tx3)', fontSize: 13, margin: 0 }}>{t('bk_empty_col')}</p> : null}
        {c.rows.map(card)}
        {c.more ? (
          <button type="button" className="btn ghost sm" onClick={() => void loadCol(s, c.rows.length)} style={{ minHeight: 44 }}>
            {t('bk_more')}
          </button>
        ) : null}
      </section>
    )
  }

  const total = counts ? ALL_STATUSES.reduce((n, s) => n + counts[s], 0) : null

  const filters = (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <input
        className="input"
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={t('bk_search')}
        aria-label={t('bk_search')}
        data-testid="library-search"
        style={{ flex: '1 1 200px', minWidth: 0, minHeight: 44, boxSizing: 'border-box', padding: 10, fontSize: 15 }}
      />
      <select className="input" value={kind} onChange={(e) => setKind(e.target.value as ReadingKind | '')} aria-label={t('bk_support')} data-testid="library-kind" style={{ minHeight: 44, padding: 10, fontSize: 15 }}>
        <option value="">{t('bk_all_supports')}</option>
        {[...READING_KINDS].sort((a, b) => kindLabel(a, t).localeCompare(kindLabel(b, t))).map((k) => (
          <option key={k} value={k}>{kindLabel(k, t)}</option>
        ))}
      </select>
      <button type="button" className="btn sm" onClick={() => setAdding(true)} data-testid="library-new" style={{ minHeight: 44, ...MAIN_ACTION_STYLE }}>
        {t('bk_new')}
      </button>
    </div>
  )

  return (
    <div data-testid="library-tab" style={{ flex: 1, minWidth: 0, overflow: 'auto', padding: 'max(16px, 2vw)', display: 'grid',
        // The book sheet is a 520 px panel fixed on the right (BookPage): on the desk the columns squeeze beside it
        // instead of running under it (Kaizen #93).
        ...(selected && !narrow ? { paddingRight: 'calc(min(520px, 100vw) + 16px)' } : {}), gap: 14, alignContent: 'start' }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 20 }}>{t('bk_title')}</h2>
        <p style={{ margin: '4px 0 0', color: 'var(--tx2)', fontSize: 13, maxWidth: 640, lineHeight: 1.5 }}>{t('bk_intro')}</p>
      </div>
      {filters}
      {addDialog}
      {adding ? (
        <div style={{ border: '1px solid var(--bd2)', borderRadius: 12, padding: 14, background: 'var(--bg1)', maxWidth: 560 }} data-testid="library-new-form">
          <div style={{ fontWeight: 600, marginBottom: 10 }}>{t('bk_new_title')}</div>
          <BookForm
            book={null}
            onCancel={closeAdd}
            onDirty={setAddDirty}
            saveRef={addSave}
            onSaved={(b) => {
              setAdding(false)
              setAddDirty(false)
              reload()
              open(b.id)
            }}
          />
        </div>
      ) : null}
      {total === 0 && !debounced && !kind ? <p style={{ color: 'var(--tx3)', fontSize: 14 }}>{t('bk_empty_all')}</p> : null}
      {narrow ? (
        <>
          <div role="tablist" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
            {ALL_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={phoneStatus === s}
                onClick={() => setPhoneStatus(s)}
                data-testid={`library-chip-${s}`}
                style={{ flex: 'none', minHeight: 44, padding: '0 14px', borderRadius: 22, border: '1px solid var(--bd2, var(--bd))', background: phoneStatus === s ? 'var(--ac)' : 'none', color: phoneStatus === s ? 'var(--bg0)' : 'var(--tx2)', fontSize: 14, cursor: 'pointer' }}
              >
                {statusLabel(s, t)}{counts ? ` ${counts[s]}` : ''}
              </button>
            ))}
          </div>
          <div style={{ display: 'grid', gap: 8 }} data-testid="library-phone-list">{column(phoneStatus)}</div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>{COLUMN_STATUSES.map(column)}</div>
          <div>
            <button
              type="button"
              className="btn ghost sm"
              aria-expanded={foldOpen}
              onClick={() => setFoldOpen((o) => !o)}
              data-testid="library-fold-laisse"
              style={{ minHeight: 44 }}
            >
              {t('bk_dropped_fold_fmt').replace('{n}', String(counts?.laisse ?? 0))}
            </button>
            {foldOpen ? <div style={{ maxWidth: 360, marginTop: 8 }}>{column('laisse')}</div> : null}
          </div>
        </>
      )}
      {selected ? <BookPage id={selected} onClose={() => open(null)} onChanged={reload} onOpenBook={open} /> : null}
    </div>
  )
}
