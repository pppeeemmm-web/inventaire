'use client'

// Editions — the one copy picker every order door uses (docs/archive/design/2026-11-28/Editions.md §3): the order form
// (also opened from an event's works table and the work card's gift) and the Pipeline's new sale / deposit. Per edition: set (num / EA / HC / PP / BAT),
// a number (one copy) or a count (numbers not known), the studio's count and the numbers still free across the
// whole edition (all runs). The rules are the database's (editions.sql); createWorkOrder receives `copy_lines`.

import { useEffect, useMemo, useState } from 'react'
import { useI18n } from '@/lib/i18n/context'
import type { DictKey } from '@/lib/i18n/dictionary'
import { fetchEditionSources, fetchEditionStudio, fetchEditionsOf, type EditionSource } from '@/app/atelier/works/edition-actions'
import { editionAnnounced, PROOF_SETS, type CopySet, type EditionInfo } from '@/lib/editions'

/** One copy row of an edition: a number (one copy) or a count (numbers not known). */
export type CopyRow = { set: CopySet; n: string; count: string }
/** What createWorkOrder reads from `copy_lines`. */
export type CopyLine = { oeuvre_id: number; copy_set: CopySet; copy_n: number | null; copies: number }
export type EditionWork = { id: number; ed: EditionInfo }

const COPY_SET_LABEL: Record<CopySet, DictKey> = { num: 'ed_set_num', ea: 'ed_set_ea', hc: 'ed_set_hc', pp: 'ed_set_pp', bat: 'ed_set_bat' }
const EMPTY_ROW: CopyRow = { set: 'num', n: '', count: '1' }

/** « 1–6, 9–20, 22 » — numbers 1..printed not taken, the first few runs of them. */
export function freeNumbers(printed: number, taken: number[], max = 6): string {
  const busy = new Set(taken)
  const out: string[] = []
  let start = 0
  for (let n = 1; n <= printed + 1; n++) {
    const free = n <= printed && !busy.has(n)
    if (free && !start) start = n
    if (!free && start) {
      if (out.length === max) { out.push('…'); break }
      out.push(start === n - 1 ? String(start) : `${start}–${n - 1}`)
      start = 0
    }
  }
  return out.join(', ')
}

/** Which of these works are editions (for doors whose works come without it). Null while asking. */
export function useEditionsOf(ids: number[]): EditionWork[] | null {
  const key = [...new Set(ids)].sort((a, b) => a - b).join(',')
  const [list, setList] = useState<EditionWork[] | null>(key ? null : [])
  useEffect(() => {
    if (!key) { setList([]); return }
    let live = true
    setList(null)
    void fetchEditionsOf(key.split(',').map(Number)).then((r) => { if (live) setList(r.map((x) => ({ id: x.oeuvre_id, ed: x.edition }))) })
    return () => { live = false }
  }, [key])
  return list
}

export interface EditionCopies {
  editions: EditionWork[]
  rows: Record<number, CopyRow[]>
  setRows: React.Dispatch<React.SetStateAction<Record<number, CopyRow[]>>>
  /** Studio count per `id|set`. */
  studio: Record<string, number>
  /** Free numbers per `id|set`, across all runs (« 1–6, 9–20 »). */
  free: Record<string, string>
  /** Open deposits holding copies of these editions (a sale can come out of one). */
  sources: EditionSource[]
  parentId: string
  setParentId: (id: string) => void
  /** Copies on the rows of one edition. */
  count: (id: number) => number
  /** The person typed something (not only the empty row the picker adds). */
  typed: [string, CopyRow[]][]
  /** The rows as `copy_lines`, or null when a number / count is not a whole number ≥ 1. */
  lines: () => CopyLine[] | null
}

export function useEditionCopies(editions: EditionWork[]): EditionCopies {
  const [rows, setRows] = useState<Record<number, CopyRow[]>>({})
  const [parentId, setParentId] = useState('')
  const [sources, setSources] = useState<EditionSource[]>([])
  const [studio, setStudio] = useState<Record<string, number>>({})
  const [free, setFree] = useState<Record<string, string>>({})
  const key = editions.map((e) => e.id).join(',')
  useEffect(() => {
    const ids = key ? key.split(',').map(Number) : []
    setRows((cur) => {
      const next: Record<number, CopyRow[]> = {}
      for (const id of ids) next[id] = cur[id] ?? [EMPTY_ROW]
      return next
    })
    if (!ids.length) { setSources([]); setStudio({}); setFree({}); setParentId(''); return }
    let live = true
    void Promise.all([fetchEditionSources(ids), fetchEditionStudio(ids)]).then(([src, st]) => {
      if (!live) return
      setSources(src)
      setStudio(Object.fromEntries(st.map((r) => [`${r.oeuvre_id}|${r.copy_set}`, r.studio])))
      setFree(Object.fromEntries(st.map((r) => [`${r.oeuvre_id}|${r.copy_set}`, freeNumbers(r.printed, r.taken)])))
    })
    return () => { live = false }
  }, [key])

  return useMemo(() => {
    const count = (id: number) => (rows[id] ?? []).reduce((n, r) => n + (r.n ? 1 : Math.max(0, Math.trunc(Number(r.count) || 0))), 0)
    const typed = Object.entries(rows).filter(([, rs]) => rs.some((r) => r.n || (r.count && r.count !== '1') || r.set !== 'num'))
    const lines = () => {
      const out = editions.flatMap((e) => (rows[e.id] ?? []).map((r) => ({
        oeuvre_id: e.id, copy_set: r.set, copy_n: r.n.trim() ? Number(r.n) : null, copies: r.n.trim() ? 1 : Number(r.count),
      })))
      return out.some((l) => (l.copy_n != null && !(Number.isInteger(l.copy_n) && l.copy_n >= 1)) || !(Number.isInteger(l.copies) && l.copies >= 1))
        ? null : out
    }
    return { editions, rows, setRows, studio, free, sources, parentId, setParentId, count, typed, lines }
  }, [editions, rows, studio, free, sources, parentId])
}

/** The copy rows of one edition. `fromDeposit`: the copies come out of a reseller's deposit (no studio hint). */
export function EditionCopyRows({ id, ed, state, narrow, fromDeposit = false }: {
  id: number; ed: EditionInfo; state: EditionCopies; narrow: boolean; fromDeposit?: boolean
}) {
  const { t } = useI18n()
  const rows = state.rows[id] ?? []
  const sets: CopySet[] = ['num', ...PROOF_SETS.filter((s) => (ed[s] ?? 0) > 0)]
  const small = { minHeight: 44, fontSize: 14, boxSizing: 'border-box' as const }
  const setRow = (i: number, patch: Partial<CopyRow>) =>
    state.setRows((m) => ({ ...m, [id]: (m[id] ?? []).map((r, j) => (j === i ? { ...r, ...patch } : r)) }))
  const usedSets = [...new Set(rows.map((r) => r.set))]
  return (
    <div data-testid="order-edition-copies" style={{ margin: '0 0 8px 12px', paddingLeft: 10, borderLeft: '2px solid var(--bd2)', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ fontSize: 12, color: 'var(--tx3)' }}>
        {`${t(ed.kind === 'limited' ? 'ed_kind_limited' : 'ed_kind_open')}${editionAnnounced(ed, t) ? ` · ${editionAnnounced(ed, t)}` : ''}`}
        {!fromDeposit && state.studio[`${id}|num`] != null ? ` · ${t('ord_ed_free_fmt').replace('{n}', String(state.studio[`${id}|num`]))}` : ''}
      </div>
      {!fromDeposit && usedSets.map((s) => state.free[`${id}|${s}`] ? (
        <div key={s} data-testid="order-edition-free" style={{ fontSize: 12, color: 'var(--tx3)' }}>
          {t('ord_ed_free_nums_fmt').replace('{set}', s === 'num' ? '' : `${t(COPY_SET_LABEL[s])} `).replace('{list}', state.free[`${id}|${s}`])}
        </div>
      ) : null)}
      {rows.map((r, i) => (
        <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          {sets.length > 1 && (
            <select className="input" aria-label={t('ord_ed_set')} value={r.set} onChange={(e) => setRow(i, { set: e.target.value as CopySet })} style={{ ...small, width: narrow ? 110 : 130 }}>
              {sets.map((s) => <option key={s} value={s}>{t(COPY_SET_LABEL[s])}</option>)}
            </select>
          )}
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--tx3)' }}>
            {t('ord_ed_number')}
            <input className="input" type="number" inputMode="numeric" min={1} value={r.n} onChange={(e) => setRow(i, { n: e.target.value })} style={{ ...small, width: 80 }} />
          </label>
          {!r.n && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--tx3)' }}>
              {t('ord_ed_count')}
              <input className="input" type="number" inputMode="numeric" min={1} value={r.count} onChange={(e) => setRow(i, { count: e.target.value })} style={{ ...small, width: 80 }} />
            </label>
          )}
          {rows.length > 1 && (
            <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={() => state.setRows((m) => ({ ...m, [id]: (m[id] ?? []).filter((_, j) => j !== i) }))}>{t('ord_ed_remove_copy')}</button>
          )}
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={() => state.setRows((m) => ({ ...m, [id]: [...(m[id] ?? []), EMPTY_ROW] }))}>{t('ord_ed_add_copy')}</button>
        <span style={{ fontSize: 11, color: 'var(--tx3)', flex: 1, minWidth: 180 }}>{t('ord_ed_number_hint')}</span>
      </div>
    </div>
  )
}

/** « Épreuves venant de » — the studio or a reseller's open deposit (a sale only, every work an edition). */
export function EditionSourcePicker({ state }: { state: EditionCopies }) {
  const { t } = useI18n()
  const orders = [...new Map(state.sources.map((s) => [s.order_id, s])).values()]
  if (!orders.length) return null
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--tx3)', marginTop: 8 }}>
      {t('ord_ed_from')}
      <select className="input" data-testid="order-edition-source" value={state.parentId} onChange={(e) => state.setParentId(e.target.value)} style={{ minHeight: 44, fontSize: 15 }}>
        <option value="">{t('ord_ed_from_studio')}</option>
        {orders.map((s) => (
          <option key={s.order_id} value={s.order_id}>
            {t('ord_ed_from_fmt').replace('{ref}', s.ref ?? '').replace('{name}', s.party_name)
              .replace('{n}', String(state.sources.filter((x) => x.order_id === s.order_id).reduce((n, x) => n + x.held, 0)))}
          </option>
        ))}
      </select>
    </label>
  )
}
