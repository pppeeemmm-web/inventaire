'use client'

// Œuvres on the phone (docs/archive/design/2026-11-28/PhonePattern.md, last section): the shared search / chips toolbar, the
// « Filtres » sheet, « n sur N », rows or a 3-column grid in pages of 40, a long press selects. Filter, sort and
// selection state stay in Inventory; every write goes through the same calls as the desk.

import { formatAnnee } from '@/lib/dated'
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { useRouter } from 'next/navigation'
import { useI18n } from '@/lib/i18n/context'
import type { Oeuvre } from '@/lib/types/database'
import { batchEdit } from '@/app/atelier/selection/actions'
import { toast } from '@/lib/ui/toast'
import { ImageLoupe } from '@/components/atelier/ImageLoupe'
import { MissingThumb, WorkThumb } from '@/components/atelier/WorkThumb'
import { WorkStateChip } from '@/components/atelier/WorkStateChip'
import { ReportLinkButton } from '@/components/atelier/ReportLinkButton'
import { PhoneListToolbar, PhoneChip } from '@/components/shared/phone/PhoneListToolbar'
import { PhoneSheet } from '@/components/shared/phone/PhoneSheet'
import { isColourQueryActive, type ColourQuery } from '@/lib/colour-filter'
import { ColourFilterPanel, type ColourRank } from './ColourFilterPanel'

const PAGE = 40
const HOLD_MS = 500
const QUICK_STATES = ['available', 'en_production', 'catalogued']

type Opt = [string, string]
export type InvPhoneFilter = { key: 'status' | 'theme' | 'group' | 'period' | 'place' | 'source'; label: string; value: string; set: (v: string) => void; options: Opt[] }
export type InvPhoneSort = 'id_desc' | 'id_asc' | 'title' | 'year_desc' | 'year_asc' | 'state'

export function InventoryPhone({
  rows, catalogueTotal, loaded, q, setQ, filters, colour, sort, setSort, view, setView, selection, setSelection,
  onSelectAll, onGiveSource, sources, sourceBusy, onTrash, onClear, onOpen, onLoadMore, tM, statusLabelMap, filterKey, deskOnly, onClearDeskOnly,
}: {
  rows: Oeuvre[]
  catalogueTotal: number | undefined
  loaded: number
  q: string
  setQ: (q: string) => void
  filters: InvPhoneFilter[]
  colour: { query: ColourQuery; setQuery: (q: ColourQuery) => void; rank: ColourRank; setRank: (r: ColourRank) => void; matches: number | null; loading: boolean; onOpen: () => void }
  sort: InvPhoneSort
  setSort: (s: InvPhoneSort) => void
  view: 'list' | 'grid'
  setView: (v: 'list' | 'grid') => void
  selection: Set<number>
  setSelection: (s: Set<number>) => void
  onSelectAll: () => void
  onGiveSource: (sourceId: number) => void
  sources: { id: number; name: string }[]
  sourceBusy: boolean
  onTrash: () => void
  onClear: () => void
  onOpen: (o: Oeuvre) => void
  onLoadMore?: () => void
  tM: Record<number, string>
  statusLabelMap: Record<number, string>
  /** Changes when a filter or the search changes: the list starts again at its first page. */
  filterKey: string
  /** Desk-only filters still on (« Filtres + » rows, e.g. handed over from Overview; technique / support): shown as one chip that clears them. */
  deskOnly: number
  onClearDeskOnly: () => void
}) {
  const { t, lang } = useI18n()
  const router = useRouter()
  const [sheet, setSheet] = useState<'filters' | 'more' | 'source' | null>(null)
  const [selecting, setSelecting] = useState(selection.size > 0)
  const [shown, setShown] = useState(PAGE)
  const sentinel = useRef<HTMLDivElement>(null)
  const hold = useRef<{ timer: number | null; fired: boolean }>({ timer: null, fired: false })
  const [bc, setBc] = useState<Record<number, boolean>>({})
  const [bcBusy, setBcBusy] = useState<number | null>(null)

  useEffect(() => { setShown(PAGE) }, [filterKey])
  useEffect(() => { if (selection.size === 0) setSelecting(false) }, [selection.size])

  // Pages of 40: the next page of what is loaded, then the next keyset chunk from the portal.
  useEffect(() => {
    const el = sentinel.current
    if (!el) return
    const obs = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      if (shown < rows.length) setShown((n) => n + PAGE)
      else onLoadMore?.()
    }, { rootMargin: '400px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [shown, rows.length, onLoadMore])

  const toggle = (oid: number) => {
    const next = new Set(selection)
    if (next.has(oid)) next.delete(oid)
    else next.add(oid)
    setSelection(next)
  }
  const press = (o: Oeuvre) => ({
    onPointerDown: () => {
      hold.current.fired = false
      hold.current.timer = window.setTimeout(() => {
        hold.current.fired = true
        setSelecting(true)
        toggle(o.OeuvreID)
      }, HOLD_MS)
    },
    onPointerUp: () => { if (hold.current.timer) window.clearTimeout(hold.current.timer) },
    onPointerLeave: () => { if (hold.current.timer) window.clearTimeout(hold.current.timer) },
    onPointerCancel: () => { if (hold.current.timer) window.clearTimeout(hold.current.timer) },
    onContextMenu: (e: MouseEvent) => e.preventDefault(),
    onClick: () => {
      if (hold.current.fired) { hold.current.fired = false; return }
      if (selecting) toggle(o.OeuvreID)
      else onOpen(o)
    },
  })

  async function toggleBroadcast(oid: number, next: boolean) {
    setBc((p) => ({ ...p, [oid]: next }))
    setBcBusy(oid)
    try {
      const r = await batchEdit([oid], { broadcast_ready: next })
      if ('error' in r) {
        toast.error(r.error)
        setBc((p) => { const n = { ...p }; delete n[oid]; return n })
        return
      }
      router.refresh()
    } finally {
      setBcBusy(null)
    }
  }

  const active = filters.filter((f) => f.value !== 'all')
  const colourOn = isColourQueryActive(colour.query)
  const activeCount = active.length + (colourOn ? 1 : 0) + (deskOnly ? 1 : 0)
  const optLabel = (f: InvPhoneFilter) => f.options.find(([v]) => v === f.value)?.[1] ?? f.value
  const stateFilter = filters.find((f) => f.key === 'status')
  // One-tap states while no filter is on (fixed for the tab, as on Stock): the working stages.
  const quick = stateFilter ? QUICK_STATES.flatMap((k) => stateFilter.options.filter(([v]) => v === k)) : []
  const chips = activeCount ? (
    <>
      {active.map((f) => <PhoneChip key={f.key} label={optLabel(f)} active onClick={() => f.set('all')} />)}
      {colourOn ? <PhoneChip label={t('inv_colour_btn')} active onClick={() => colour.setQuery({ include: [], exclude: [], nearby: false })} /> : null}
      {deskOnly ? <PhoneChip label={`${t('filters')} + (${deskOnly})`} active onClick={onClearDeskOnly} testId="inventory-phone-desk-filters" /> : null}
    </>
  ) : quick.map(([v, l]) => <PhoneChip key={v} label={l} onClick={() => stateFilter?.set(v)} />)

  const countLine = t('inv_phone_count_fmt').replace('{n}', String(rows.length)).replace('{total}', String(catalogueTotal ?? loaded))
  const partial = catalogueTotal != null && loaded < catalogueTotal
  const sorts: [InvPhoneSort, string][] = [
    ['id_desc', t('inv_phone_sort_id_desc')], ['id_asc', t('inv_phone_sort_id_asc')], ['title', t('inv_phone_sort_title')],
    ['year_desc', t('inv_phone_sort_year_desc')], ['year_asc', t('inv_phone_sort_year_asc')], ['state', t('inv_phone_sort_state')],
  ]
  const page = rows.slice(0, shown)
  const square = { minWidth: 44, minHeight: 44 }
  const summary: CSSProperties = { minHeight: 48, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }

  const thumb = (o: Oeuvre, size: number) => o.txtImageNameLink ? (
    <ImageLoupe file={o.txtImageNameLink} alt={o.Titre ?? ''} style={{ width: '100%', height: '100%' }}>
      <WorkThumb file={o.txtImageNameLink} alt={o.Titre ?? ''} size={size} displaySize="100%" />
    </ImageLoupe>
  ) : <MissingThumb id={o.OeuvreID} onOpen={() => onOpen(o)} />

  return (
    <div data-testid="inventory-phone" style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '6px 12px 0' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div className="t-mono-sm" data-testid="inventory-phone-count" style={{ flex: 1, minWidth: 0, color: 'var(--tx3)' }}>
          {countLine}
          {partial ? <span> · {t('inv_phone_loaded_fmt').replace('{n}', String(loaded))}</span> : null}
        </div>
        {/* In sight, not in « … » (2026-11-29): in grid view a long press shows the big picture (every thumbnail does), so
            this is the way into selecting there. Tapped again with nothing selected, it ends selecting. */}
        <button type="button" className="btn ghost sm" data-testid="inventory-phone-select" aria-pressed={selecting}
          aria-label={selecting ? t('inv_phone_select_end') : t('inv_phone_select')} title={selecting ? t('inv_phone_select_end') : t('inv_phone_select')}
          onClick={() => setSelecting(!selecting || selection.size > 0)}
          style={{ ...square, fontSize: 18, color: selecting ? 'var(--ac)' : undefined }}>
          {selecting ? '☑' : '☐'}
        </button>
        <div role="group" style={{ display: 'flex', border: '1px solid var(--bd)', borderRadius: 10, overflow: 'hidden' }}>
          {(['list', 'grid'] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} aria-label={v === 'list' ? t('listView') : t('gridView')} onClick={() => setView(v)}
              style={{ ...square, border: 0, background: view === v ? 'var(--tx)' : 'var(--bg1)', color: view === v ? 'var(--bg0)' : 'var(--tx3)', fontSize: 16 }}>
              {v === 'list' ? '≡' : '▦'}
            </button>
          ))}
        </div>
        <button type="button" className="btn ghost sm" aria-label={t('phone_more_actions')} onClick={() => setSheet('more')} style={square}>…</button>
        <button type="button" className="btn primary sm" aria-label={t('newWork')} onClick={() => router.push('/atelier/works/new')} style={{ ...square, borderRadius: 22, fontSize: 20 }}>+</button>
      </div>

      <PhoneListToolbar
        query={q}
        onQuery={setQ}
        placeholder={`${t('search')}${t('inventorySearchIdHint')}`}
        activeCount={activeCount}
        onOpenFilters={() => setSheet('filters')}
        chips={chips}
        testId="inventory-phone-toolbar"
      />

      {view === 'list' ? (
        <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
          {page.map((o) => {
            const sel = selection.has(o.OeuvreID)
            const live = bc[o.OeuvreID] ?? !!(o as { broadcast_ready?: boolean }).broadcast_ready
            const sub = [o.Technique != null ? tM[o.Technique] ?? '' : '', formatAnnee(o.Année, o.annee_precision, o.annee_circa, lang === 'en' ? 'en-GB' : 'fr-FR')].filter(Boolean).join(' · ')
            return (
              <li key={o.OeuvreID} data-testid={`inventory-phone-row-${o.OeuvreID}`} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 64, borderBottom: '1px solid var(--bd)', background: sel ? 'color-mix(in srgb, var(--ac) 14%, transparent)' : undefined }}>
                <div style={{ width: 52, height: 52, flexShrink: 0, borderRadius: 8, overflow: 'hidden', background: 'var(--bg2)' }}>{thumb(o, 128)}</div>
                <button type="button" {...press(o)} aria-pressed={selecting ? sel : undefined}
                  style={{ flex: 1, minWidth: 0, minHeight: 60, display: 'flex', alignItems: 'center', gap: 8, border: 0, background: 'none', color: 'var(--tx)', font: 'inherit', textAlign: 'left', padding: 0, cursor: 'pointer', WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none' }}>
                  {selecting ? <span aria-hidden="true" style={{ width: 22, height: 22, flexShrink: 0, borderRadius: 11, border: '2px solid var(--ac)', background: sel ? 'var(--ac)' : 'transparent', color: 'var(--bg0)', fontSize: 13, display: 'grid', placeItems: 'center' }}>{sel ? '✓' : ''}</span> : null}
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <span style={{ color: 'var(--tx3)', fontVariantNumeric: 'tabular-nums' }}>#{o.OeuvreID}</span> {o.Titre || '—'}
                    </span>
                    <span style={{ display: 'block', fontSize: 13, color: 'var(--tx3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</span>
                    <span style={{ display: 'block', marginTop: 2, overflow: 'hidden' }}><WorkStateChip o={o} statusLabelMap={statusLabelMap} compact /></span>
                  </span>
                </button>
                <label title={t('bc_quick_toggle_aria')} style={{ ...square, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                  <input type="checkbox" data-testid={`inv-broadcast-toggle-${o.OeuvreID}`} checked={live} disabled={bcBusy === o.OeuvreID}
                    onChange={() => { if (bcBusy !== o.OeuvreID) void toggleBroadcast(o.OeuvreID, !live) }}
                    aria-label={t('bc_quick_toggle_aria')} style={{ width: 22, height: 22, accentColor: 'var(--ac)' }} />
                </label>
              </li>
            )
          })}
        </ul>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 4 }}>
          {page.map((o) => {
            const sel = selection.has(o.OeuvreID)
            return (
              <div key={o.OeuvreID} data-testid={`inventory-phone-cell-${o.OeuvreID}`} style={{ position: 'relative', aspectRatio: '1', borderRadius: 6, overflow: 'hidden', background: 'var(--bg2)', outline: sel ? '3px solid var(--ac)' : undefined, outlineOffset: -3 }}>
                {thumb(o, 256)}
                <button type="button" onClick={() => (selecting ? toggle(o.OeuvreID) : onOpen(o))} aria-label={`#${o.OeuvreID} ${o.Titre ?? ''}`}
                  style={{ position: 'absolute', left: 0, right: 0, bottom: 0, minHeight: 44, border: 0, padding: '0 6px', textAlign: 'left', fontSize: 11, color: '#fff', background: 'linear-gradient(transparent, rgba(0,0,0,0.55))', textShadow: '0 1px 2px #000', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                  {selecting ? (sel ? '✓ ' : '○ ') : ''}#{o.OeuvreID}
                </button>
              </div>
            )
          })}
        </div>
      )}
      {rows.length === 0 ? (
        <div style={{ padding: '24px 0', textAlign: 'center' }}>
          <button type="button" className="btn ghost sm" onClick={onClear} style={{ minHeight: 44 }}>{t('phone_filters_clear')}</button>
        </div>
      ) : null}
      <div ref={sentinel} style={{ height: 1 }} />

      {/* The shell's selection dock (count, ✕, Actions) shows under this as soon as one work is selected:
          this row only adds what is the Œuvres tab's own (Pem's list: all, a source, the trash). */}
      {selecting ? (
        <div data-testid="inventory-phone-selection-bar" style={{ position: 'sticky', bottom: 0, zIndex: 6, margin: '8px -12px 0', padding: '8px 12px', background: 'var(--bg1)', borderTop: '1px solid var(--bd)', display: 'flex', gap: 6 }}>
          <button type="button" className="btn ghost sm" onClick={onSelectAll} style={{ flex: 1, minHeight: 44 }}>{t('inv_phone_select_all_fmt').replace('{n}', String(rows.length))}</button>
          {sources.length > 0 ? <button type="button" className="btn ghost sm" disabled={selection.size === 0 || sourceBusy} onClick={() => setSheet('source')} style={{ flex: 1, minHeight: 44 }}>{t('ps_source')}</button> : null}
          <button type="button" className="btn sm" disabled={selection.size === 0} onClick={onTrash} style={{ flex: 1, minHeight: 44, color: 'var(--rust)', border: '1px solid var(--rust)' }}>{t('inv_phone_trash')}</button>
          {selection.size === 0 ? <button type="button" className="btn ghost sm" aria-label={t('inv_phone_select_end')} onClick={() => setSelecting(false)} style={square}>✕</button> : null}
        </div>
      ) : null}

      {sheet === 'filters' ? (
        <PhoneSheet
          title={t('phone_filters')}
          onClose={() => setSheet(null)}
          testId="inventory-phone-filters"
          footer={<button type="button" className="btn primary" onClick={() => setSheet(null)} style={{ width: '100%', minHeight: 48 }}>{t('phone_filters_show_fmt').replace('{n}', t('inv_phone_works_fmt').replace('{n}', String(rows.length)))}</button>}
        >
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn ghost sm" onClick={onClear} disabled={!activeCount && !q} style={{ minHeight: 44 }}>{t('phone_filters_clear')}</button>
          </div>
          {/* Collapsed sections (Pem: « collapsible »): État open; the others show their choice and open on tap. */}
          {filters.map((f) => (
            <details key={f.key} open={f.key === 'status'} style={{ borderTop: '1px solid var(--bd)' }}>
              <summary style={summary}>
                <span className="t-eyebrow" style={{ color: 'var(--tx3)', flex: 1 }}>{f.label}</span>
                {f.value !== 'all' ? <span style={{ fontSize: 14, color: 'var(--ac)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{optLabel(f)}</span> : null}
                <span aria-hidden="true" style={{ color: 'var(--tx3)' }}>▾</span>
              </summary>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingBottom: 10 }}>
                {f.options.map(([v, l]) => <PhoneChip key={v} label={l} active={f.value === v} onClick={() => f.set(f.value === v ? 'all' : v)} />)}
              </div>
            </details>
          ))}
          <details onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) colour.onOpen() }} open={colourOn} style={{ borderTop: '1px solid var(--bd)' }}>
            <summary style={summary}><span className="t-eyebrow" style={{ color: 'var(--tx3)', flex: 1 }}>{t('inv_colour_btn')}</span><span aria-hidden="true" style={{ color: 'var(--tx3)' }}>▾</span></summary>
            <div style={{ margin: '0 -12px' }}>
              <ColourFilterPanel query={colour.query} setQuery={colour.setQuery} rank={colour.rank} setRank={colour.setRank} catalogueMatches={colour.matches} loading={colour.loading} narrow />
            </div>
          </details>
          <h3 className="t-eyebrow" style={{ color: 'var(--tx3)', margin: '0', padding: '14px 0 6px', borderTop: '1px solid var(--bd)' }}>{t('inv_phone_sort')}</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {sorts.map(([k, l]) => <PhoneChip key={k} label={l} active={sort === k} removable={false} onClick={() => setSort(k)} />)}
          </div>
        </PhoneSheet>
      ) : null}

      {sheet === 'source' ? (
        <PhoneSheet title={t('ps_bulk_source_label')} onClose={() => setSheet(null)} testId="inventory-phone-source">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {sources.map((s) => <PhoneChip key={s.id} label={s.name} onClick={() => { setSheet(null); onGiveSource(s.id) }} />)}
          </div>
        </PhoneSheet>
      ) : null}

      {sheet === 'more' ? (
        <PhoneSheet title={t('phone_more_actions')} onClose={() => setSheet(null)} testId="inventory-phone-more">
          <ReportLinkButton source="works" style={{ minHeight: 48, width: '100%' }} />
        </PhoneSheet>
      ) : null}
    </div>
  )
}
