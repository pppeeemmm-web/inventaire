'use client'

// « Édition » block on the work card (desk and phone: the same block, `narrow` stacks it).
// Saved on its own through its doors (app/atelier/works/edition-actions.ts), outside the drawer's
// baseline, like the production line. Counts come from the view `edition_stock` — never added up here.
// Design: docs/archive/design/2026-11-28/Editions.md §3.

import { useEffect, useState } from 'react'
import { useI18n } from '@/lib/i18n/context'
import type { DictKey } from '@/lib/i18n/dictionary'
import { copyLabel, editionAnnounced, PROOF_SETS, runRanges, SET_SHORT_KEY, type EditionKind, type ProofSet } from '@/lib/editions'
import {
  deleteEditionRun,
  fetchWorkEdition,
  saveEditionRun,
  setWorkEdition,
  type WorkEditionView,
} from '@/app/atelier/works/edition-actions'
import { SectionTitle } from './drawer-widgets'
import { openReadOr } from '@/lib/atelier/open-reads'
import { drawerOpenKey } from '@/lib/atelier/open-read-keys'

type PickContact = { ContactID: number }

const SET_KEY: Record<string, DictKey> = { num: 'ed_set_num', ea: 'ed_set_ea_long', hc: 'ed_set_hc_long', pp: 'ed_set_pp_long', bat: 'ed_set_bat_long' }
/** Setup field label per proof set (announced counts). */
const SETUP_KEY: Record<ProofSet, DictKey> = { ea: 'ed_ea', hc: 'ed_hc', pp: 'ed_pp', bat: 'ed_bat' }
type Counts = Record<ProofSet, string>
const emptyCounts = (): Counts => ({ ea: '', hc: '', pp: '', bat: '' })
const KIND_KEY: Record<string, DictKey> = {
  sale: 'ord_kind_sale', consignment: 'ord_kind_consignment', loan: 'ord_kind_loan', gift: 'ord_kind_gift', entrusted: 'ord_kind_entrusted',
}

export function WorkEditionBlock({
  oeuvreId,
  isAdmin,
  narrow,
  contacts,
  contactName,
}: {
  oeuvreId: number
  isAdmin: boolean
  narrow: boolean
  contacts: PickContact[]
  contactName: (id: number) => string
}) {
  const { t, lang } = useI18n()
  const [view, setView] = useState<WorkEditionView | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [setup, setSetup] = useState<({ kind: EditionKind; size: string } & Counts) | null>(null)
  const [run, setRun] = useState<({ id: number | null; made_on: string; prints: string; printer_id: string; process_id: string; note: string } & Counts) | null>(null)

  useEffect(() => {
    let live = true
    setView(null); setErr(null); setSetup(null); setRun(null)
    void openReadOr(drawerOpenKey.edition(oeuvreId), () => fetchWorkEdition(oeuvreId)).then((v) => {
      if (!live) return
      if ('error' in v) setErr(v.error)
      else setView(v)
    })
    return () => { live = false }
  }, [oeuvreId])

  const errText = (code: string) => {
    const key = code === 'admin_only' ? 'ed_admin_only' : code.replace(/:.*$/, '')
    const known = t(key as DictKey)
    return known && known !== key ? known : `${t('error_prefix')} ${code}`
  }

  async function act(p: Promise<{ ok: true; view: WorkEditionView } | { error: string }>, after?: () => void) {
    setBusy(true); setErr(null)
    try {
      const res = await p
      if ('error' in res) { setErr(res.error); return }
      setView(res.view); after?.()
    } finally {
      setBusy(false)
    }
  }

  if (!view) return err ? <div role="alert" style={{ fontSize: 12, color: 'var(--rust)' }}>{errText(err)}</div> : null
  const ed = view.edition
  const loc = lang === 'en' ? 'en-GB' : 'fr-FR'
  const num = (s: string) => (s.trim() === '' ? null : Number(s))
  const input = { minHeight: narrow ? 44 : 32, fontSize: narrow ? 15 : 13, width: '100%', boxSizing: 'border-box' as const }
  const label = { display: 'flex', flexDirection: 'column' as const, gap: 4, fontSize: 11, color: 'var(--tx3)', minWidth: 0 }
  const btn = { minHeight: narrow ? 44 : 30 }

  // ── Not an edition: the admin can mark it (only while it is on no order) ──
  if (!ed && !setup) {
    if (!isAdmin || view.on_orders) return null
    return (
      <details data-testid="work-edition-make" style={{ marginTop: 4 }}>
        <summary style={{ cursor: 'pointer', fontSize: 11, color: 'var(--tx3)', minHeight: narrow ? 44 : undefined, display: 'flex', alignItems: 'center' }}>{t('ed_make')}</summary>
        <div style={{ fontSize: 12, color: 'var(--tx3)', margin: '6px 0' }}>{t('ed_make_hint')}</div>
        <button type="button" className="btn sm" style={btn} onClick={() => setSetup({ kind: 'limited', size: '', ...emptyCounts() })}>{t('ed_make')}</button>
      </details>
    )
  }

  const setupForm = setup && (
    <div data-testid="work-edition-setup" style={{ display: 'grid', gridTemplateColumns: narrow ? '1fr 1fr' : 'repeat(4, 1fr)', gap: 8, marginBottom: 8 }}>
      <label style={label}>
        {t('ed_kind')}
        <select className="input" value={setup.kind} onChange={(e) => setSetup({ ...setup, kind: e.target.value as EditionKind })} style={input}>
          <option value="limited">{t('ed_kind_limited')}</option>
          <option value="open">{t('ed_kind_open')}</option>
        </select>
      </label>
      {setup.kind === 'limited' && (
        <label style={label}>
          {t('ed_size')}
          <input className="input" type="number" inputMode="numeric" min={1} value={setup.size} onChange={(e) => setSetup({ ...setup, size: e.target.value })} style={input} />
        </label>
      )}
      {PROOF_SETS.map((ps) => (
        <label key={ps} style={label}>
          {t(SETUP_KEY[ps])}
          <input className="input" type="number" inputMode="numeric" min={0} max={ps === 'bat' ? 1 : undefined} value={setup[ps]}
            onChange={(e) => setSetup({ ...setup, [ps]: e.target.value })} style={input} />
        </label>
      ))}
      <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn primary sm" disabled={busy} style={btn}
          onClick={() => void act(setWorkEdition(oeuvreId, { kind: setup.kind, size: num(setup.size), ea: num(setup.ea), hc: num(setup.hc), pp: num(setup.pp), bat: num(setup.bat) }), () => setSetup(null))}>
          {busy ? t('ed_saving') : t('ed_save')}
        </button>
        {ed && view.runs.length === 0 && view.copies.length === 0 && (
          <button type="button" className="btn ghost sm" disabled={busy} style={btn}
            onClick={() => void act(setWorkEdition(oeuvreId, { kind: null, size: null, ea: null, hc: null, pp: null, bat: null }), () => setSetup(null))}>{t('ed_undo')}</button>
        )}
        <button type="button" className="btn ghost sm" disabled={busy} style={btn} onClick={() => setSetup(null)}>{t('ed_cancel')}</button>
      </div>
    </div>
  )

  // A proof set shows when announced or printed.
  const hasSet = (ps: ProofSet) => !!ed && ((ed[ps] ?? 0) > 0 || view.stock.some((s) => s.copy_set === ps && s.printed > 0))
  const totalStudio = view.stock.reduce((n, s) => n + s.studio, 0)
  const totalPrinted = view.stock.reduce((n, s) => n + s.printed, 0)
  const fmt = (k: DictKey, n: number) => t(k).replace('{n}', String(n))
  // Numbers each run holds, counted across the whole edition (run 2 of « 20 then 10 » = 21–30).
  const ranges = runRanges(view.runs)
  const stockLine = (s: WorkEditionView['stock'][number]) => [
    s.announced ? fmt('ed_announced_fmt', s.announced) : null,
    fmt('ed_printed_fmt', s.printed),
    s.sold ? fmt('ed_sold_fmt', s.sold) : null,
    s.given ? fmt('ed_given_fmt', s.given) : null,
    s.reserved ? fmt('ed_reserved_fmt', s.reserved) : null,
    s.out_n ? fmt('ed_out_fmt', s.out_n) : null,
    fmt('ed_studio_fmt', s.studio),
  ].filter(Boolean).join(' · ')

  const runForm = run && (
    <div data-testid="work-edition-run-form" style={{ display: 'grid', gridTemplateColumns: narrow ? '1fr 1fr' : 'repeat(4, 1fr)', gap: 8, margin: '6px 0 8px' }}>
      <label style={label}>
        {t('ed_run_date')}
        <input className="input" type="date" value={run.made_on} onChange={(e) => setRun({ ...run, made_on: e.target.value })} style={input} />
      </label>
      <label style={label}>
        {t('ed_run_prints')}
        <input className="input" type="number" inputMode="numeric" min={0} value={run.prints} onChange={(e) => setRun({ ...run, prints: e.target.value })} style={input} />
      </label>
      {PROOF_SETS.filter(hasSet).map((ps) => (
        <label key={ps} style={label}>
          {t(SET_SHORT_KEY[ps])}
          <input className="input" type="number" inputMode="numeric" min={0} value={run[ps]} onChange={(e) => setRun({ ...run, [ps]: e.target.value })} style={input} />
        </label>
      ))}
      <label style={{ ...label, gridColumn: narrow ? '1 / -1' : 'span 2' }}>
        {t('ed_run_printer')}
        <select className="input" value={run.printer_id} onChange={(e) => setRun({ ...run, printer_id: e.target.value })} style={input}>
          <option value="">{t('ed_run_printer_none')}</option>
          {contacts.map((c) => <option key={c.ContactID} value={c.ContactID}>{contactName(c.ContactID)}</option>)}
        </select>
      </label>
      {view.events.length > 0 && (
        <label style={{ ...label, gridColumn: narrow ? '1 / -1' : 'span 2' }}>
          {t('ed_run_event')}
          <select className="input" value={run.process_id} onChange={(e) => setRun({ ...run, process_id: e.target.value })} style={input}>
            <option value="">{t('ed_run_printer_none')}</option>
            {view.events.map((ev) => <option key={ev.id} value={ev.id}>{ev.name}</option>)}
          </select>
        </label>
      )}
      <label style={{ ...label, gridColumn: '1 / -1' }}>
        {t('ed_run_note')}
        <input className="input" value={run.note} onChange={(e) => setRun({ ...run, note: e.target.value })} style={input} />
      </label>
      <div style={{ gridColumn: '1 / -1', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn primary sm" disabled={busy} style={btn}
          onClick={() => void act(saveEditionRun(oeuvreId, {
            id: run.id, made_on: run.made_on || null, prints: Number(run.prints || 0), ea: Number(run.ea || 0), hc: Number(run.hc || 0), pp: Number(run.pp || 0), bat: Number(run.bat || 0),
            printer_id: run.printer_id ? Number(run.printer_id) : null, process_id: run.process_id || null, note: run.note || null,
          }), () => setRun(null))}>
          {busy ? t('ed_saving') : t('ed_run_save')}
        </button>
        {run.id != null && (
          <button type="button" className="btn ghost sm" disabled={busy} style={btn}
            onClick={() => { if (window.confirm(t('ed_run_delete_confirm'))) void act(deleteEditionRun(oeuvreId, run.id!), () => setRun(null)) }}>{t('ed_run_delete')}</button>
        )}
        <button type="button" className="btn ghost sm" disabled={busy} style={btn} onClick={() => setRun(null)}>{t('ed_cancel')}</button>
      </div>
    </div>
  )

  return (
    <section data-testid="work-edition-block" style={{ marginTop: 6 }}>
      <SectionTitle title={t('ed_title')} />
      {ed && !setup && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 13, marginBottom: 6 }}>
          <span style={{ fontWeight: 600 }}>{t(ed.kind === 'limited' ? 'ed_kind_limited' : 'ed_kind_open')}</span>
          {editionAnnounced(ed, t) && <span>· {editionAnnounced(ed, t)}</span>}
          {totalPrinted > 0 && totalStudio === 0 && <span className="chip" style={{ color: 'var(--rust)' }}>{t('ed_sold_out')}</span>}
          <span style={{ flex: 1 }} />
          {isAdmin && (
            <button type="button" className="btn ghost sm" style={btn}
              onClick={() => setSetup({ kind: ed.kind, size: ed.size != null ? String(ed.size) : '', ...Object.fromEntries(PROOF_SETS.map((ps) => [ps, ed[ps] != null ? String(ed[ps]) : ''])) as Counts })}>
              {t('ed_edit')}
            </button>
          )}
        </div>
      )}
      {setupForm}
      {err && <div role="alert" style={{ fontSize: 12, color: 'var(--rust)', marginBottom: 6 }}>{errText(err)}</div>}

      {ed && (
        <>
          <div data-testid="work-edition-stock" style={{ border: '1px solid var(--bd)', borderRadius: 4, padding: '6px 8px', display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
            {totalPrinted === 0 && view.runs.length === 0 ? (
              <span style={{ color: 'var(--tx3)' }}>{t('ed_none_printed')}</span>
            ) : view.stock.filter((s) => s.copy_set === 'num' || hasSet(s.copy_set as ProofSet)).map((s) => (
              <div key={s.copy_set} style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: narrow ? 'wrap' : 'nowrap' }}>
                <span style={{ width: narrow ? 120 : 170, flex: 'none', color: 'var(--tx2)' }}>{t(SET_KEY[s.copy_set])}</span>
                <span style={{ minWidth: 0 }}>{stockLine(s)}</span>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
            <span className="t-label" style={{ flex: 1 }}>{t('ed_runs')}</span>
            {!run && (
              <button type="button" className="btn sm" data-testid="work-edition-run-add" style={btn}
                onClick={() => setRun({ id: null, made_on: new Date().toISOString().slice(0, 10), prints: '', ...emptyCounts(), printer_id: '', process_id: '', note: '' })}>
                {t('ed_run_add')}
              </button>
            )}
          </div>
          {runForm}
          {view.runs.map((r) => (
            <button key={r.id} type="button" onClick={() => setRun({
              id: r.id, made_on: r.made_on ?? '', prints: String(r.prints), ea: String(r.ea), hc: String(r.hc), pp: String(r.pp), bat: String(r.bat),
              printer_id: r.printer_id != null ? String(r.printer_id) : '', process_id: r.process_id ?? '', note: r.note ?? '',
            })} style={{
              display: 'flex', gap: 8, width: '100%', minHeight: narrow ? 44 : 28, alignItems: 'center', flexWrap: 'wrap',
              background: 'none', border: 'none', borderBottom: '1px solid var(--bd)', color: 'var(--tx)', cursor: 'pointer',
              textAlign: 'left', fontFamily: 'inherit', fontSize: 12, padding: '2px 0',
            }}>
              <span className="t-mono-sm">{t('ed_run_no_fmt').replace('{n}', String(r.run_no))}</span>
              {r.made_on && <span>{new Date(`${r.made_on}T12:00:00`).toLocaleDateString(loc)}</span>}
              <span>{[r.prints ? String(r.prints) : null, ...PROOF_SETS.map((ps) => (r[ps] ? `${r[ps]} ${t(SET_SHORT_KEY[ps])}` : null))].filter(Boolean).join(' + ')}</span>
              {ranges.get(r.id) && (
                <span className="t-mono-sm" data-testid="work-edition-run-range" style={{ color: 'var(--tx3)' }}>
                  ({[ranges.get(r.id)!.num ? t('ed_run_range_fmt').replace('{range}', ranges.get(r.id)!.num!) : null,
                    ...PROOF_SETS.map((ps) => (ranges.get(r.id)![ps] && (ed?.[ps] ?? 0) > 1 ? `${t(SET_SHORT_KEY[ps])} ${ranges.get(r.id)![ps]}` : null))].filter(Boolean).join(' · ')})
                </span>
              )}
              {r.printer_name && <span style={{ color: 'var(--tx2)' }}>· {r.printer_name}</span>}
              {r.process_name && <span style={{ color: 'var(--tx3)' }}>· ↗ {r.process_name}</span>}
              {r.note && <span style={{ color: 'var(--tx3)' }}>· {r.note}</span>}
            </button>
          ))}
          <div style={{ fontSize: 11, color: 'var(--tx3)', marginTop: 4 }}>{t('ed_run_cost_hint')}</div>

          <div className="t-label" style={{ marginTop: 10 }}>{t('ed_copies')}</div>
          {view.copies.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--tx3)' }}>{t('ed_copies_none')}</div>
          ) : view.copies.map((c) => {
            const off = c.order_status === 'cancelled' || c.line_status === 'returned'
            return (
              <div key={c.line_id} data-testid="work-edition-copy" style={{
                display: 'flex', gap: 8, fontSize: 12, minHeight: narrow ? 36 : 24, alignItems: 'center', flexWrap: 'wrap',
                borderBottom: '1px solid var(--bd)', color: off ? 'var(--tx3)' : 'var(--tx)', textDecoration: off ? 'line-through' : undefined,
              }}>
                <span className="t-mono-sm" style={{ minWidth: 64 }}>{copyLabel(c, ed, t)}</span>
                <span>{t(KIND_KEY[c.order_kind] ?? 'ord_kind_sale')}</span>
                <span className="t-mono-sm">{c.order_ref ?? ''}</span>
                {!off && <span style={{ color: 'var(--tx3)' }}>{t(`ord_st_${c.order_status}` as DictKey)}</span>}
                <span style={{ color: 'var(--tx2)' }}>· {c.party_name}</span>
                {c.parent_ref && <span style={{ color: 'var(--tx3)' }}>{t('ed_via_fmt').replace('{name}', c.parent_ref)}</span>}
                {off && <span>({t(c.order_status === 'cancelled' ? 'ed_line_status_cancelled' : 'ed_line_status_returned')})</span>}
              </div>
            )
          })}
        </>
      )}
    </section>
  )
}
