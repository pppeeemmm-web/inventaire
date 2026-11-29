'use client'

// Fiscal — expenses tracker + French BNC tax framework for artists.
// Régimes: Micro-BNC (abattement 34%) or Déclaration contrôlée (réel).
// URSSAF cotisations ~21.1%. TVA franchise thresholds.

import { useState, useEffect, useMemo, useLayoutEffect, type CSSProperties } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useI18n } from '@/lib/i18n/context'
import { compareContactsByName, contactListLabel, pickableContacts } from '@/lib/contacts/contact-display'
import { WorkChip } from '@/components/atelier/WorkChip'
import { interpolateMessage } from '@/lib/i18n/message-core'
import { useUnsavedCloseGuard } from '@/hooks/useUnsavedCloseGuard'
import type { Oeuvre } from '@/lib/types/database'
import type { Agg, Dim } from '@/lib/pivot'
import { buildPivot } from '@/lib/pivot'
import { PivotPanel } from '@/components/atelier/PivotPanel'
import { fetchSalesIncome } from '@/lib/sales/income'
import { FiscalSales } from './FiscalSales'
import { MoneyApart } from './MoneyApart'
import { FiscalByYear } from './FiscalByYear'
import { ReceiptsBook } from './ReceiptsBook'
import { fetchExpenseWorkLinks, setExpenseWorkLinks, type ExpenseWorkLink } from '@/app/atelier/(portal)/fiscal/cost-actions'
import { ExpenseFiles } from '@/components/atelier/supplies/ExpenseFiles'
import { SUPPLY_ORDERS_SQL_LIVE } from '@/lib/supply-orders'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { useIsAdmin } from '@/hooks/useIsAdmin'

// ── Constants ──────────────────────────────────────────────────────────

const YEAR_NOW = new Date().getFullYear()

// French BNC thresholds (2024/2025)
const MICRO_BNC_SEUIL  = 77_700   // CA max pour micro-BNC
const TVA_FRANCHISE    = 36_800   // Franchise TVA services/arts
const TVA_FRANCHISE_2  = 44_500   // Seuil majoré tolérance
const URSSAF_RATE      = 0.211    // ~21.1% sur revenus bruts
const MICRO_ABATTEMENT = 0.34     // Abattement forfaitaire micro-BNC

const CATEGORIES = [
  'Matériaux artistiques',
  'Outillage & équipement',
  'Atelier (loyer / charges)',
  'Transport & déplacement',
  'Communication',
  'Documentation & formation',
  'Promotion & marketing',
  'Frais bancaires & assurances',
  'Informatique & logiciels',
  'Autres frais professionnels',
].sort((a, b) => a.localeCompare(b, 'fr'))

// ── Types ──────────────────────────────────────────────────────────────

interface Expense {
  id:          number
  date:        string
  libelle:     string
  category:    string | null
  type:        'bill' | 'receipt' | 'docket' | 'other' | null
  contact_id:  number | null
  montant_ht:  number | null
  tva_rate:    number | null
  montant_ttc: number
  notes:       string | null
  receipt_ref: string | null
  fiscal_year: number | null
}

interface Props {
  oeuvres: Oeuvre[]
  contacts?: { ContactID: number; NomInstitution: string | null; Nom: string | null; Prénom: string | null }[]
  /** For « Ventes » (figures moved from the former Sales tab, R7). */
  statusLabelMap?: Record<number, string>
  cM?: Record<number, string>
  tM?: Record<number, string>
}

// ── Helpers ────────────────────────────────────────────────────────────

const FIS: React.CSSProperties = {
  padding: '6px 9px', fontSize: 11,
  background: 'var(--bg0)', border: '1px solid var(--bd)',
  color: 'var(--tx)', outline: 'none', width: '100%',
}

function fmt(n: number, decimals = 0) {
  return n.toLocaleString('fr-FR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
}
// No-break space before « € »: an amount never wraps its sign onto a second line (375 px, stress test round 3).
function fmtEur(n: number) { return `${fmt(n, 2)} €` }

function Badge({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span style={{
      fontSize: 8, letterSpacing: 1, textTransform: 'uppercase',
      padding: '2px 7px', border: `1px solid ${ok ? 'var(--green)' : 'var(--rust)'}`,
      color: ok ? 'var(--green)' : 'var(--rust)', whiteSpace: 'nowrap',
    }}>{label}</span>
  )
}

function StatCard({ label, value, sub, warn }: { label: string; value: string; sub?: string; warn?: boolean }) {
  return (
    <div style={{
      border: `1px solid ${warn ? 'var(--rust)' : 'var(--bd)'}`,
      padding: '14px 18px', background: 'var(--bg1)',
    }}>
      <div className="t-label" style={{ marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: warn ? 'var(--rust)' : 'var(--tx)', letterSpacing: -0.5 }}>
        {value}
      </div>
      {sub && <div className="t-mono-sm" style={{ color: 'var(--tx3)', marginTop: 4, fontSize: 10 }}>{sub}</div>}
    </div>
  )
}

// ── Main component ─────────────────────────────────────────────────────

export function Fiscal({ oeuvres, contacts = [], statusLabelMap = {}, cM = {}, tM = {} }: Props) {
  const { t } = useI18n()
  const narrow = useMediaQuery('(max-width: 767px)')
  // Phone: the expenses table scrolls inside its own frame (both ways); the Date column stays, above the other headers.
  const stickyFirst: CSSProperties | undefined = narrow ? { position: 'sticky', left: 0, zIndex: 2, background: 'var(--bg1)' } : undefined
  // Cost per work is admin-only (owner enters costs alone for now).
  const [isAdmin, setIsAdmin] = useState(false)
  useEffect(() => {
    let cancelled = false
    void createClient().rpc('is_admin').then(({ data }: { data: unknown }) => { if (!cancelled) setIsAdmin(Boolean(data)) })
    return () => { cancelled = true }
  }, [])
  const [year,     setYear]     = useState(YEAR_NOW)
  const [regime,   setRegime]   = useState<'micro' | 'reel'>('micro')
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [sortKey,  setSortKey]  = useState<string>('date')
  const [sortDir,  setSortDir]  = useState<'asc' | 'desc'>('desc')
  const toggleSort = (k: string) => {
    if (sortKey === k) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSortKey(k)
      setSortDir('asc')
    }
  }
  const [loading,  setLoading]  = useState(true)
  const [section,  setSection]  = useState<'dashboard' | 'by_year' | 'sales' | 'receipts' | 'expenses' | 'framework'>('dashboard')
  const [editing,  setEditing]  = useState<Expense | 'new' | null>(null)

  useEffect(() => {
    setLoading(true)
    const sb = createClient()
    ;sb.from('expense')
      .select('*')
      .eq('fiscal_year', year)
      .order('date', { ascending: false })
      .then(({ data, error }: { data: Expense[] | null; error: { message: string } | null }) => {
        if (error) {
          console.error('[Fiscal] expense fetch error:', error.message)
          // Table may not exist yet — surface a clear message instead of empty list
          if (error.message?.includes('does not exist')) {
            console.warn('[Fiscal] Table `expense` missing in DB. Run fix_expense_and_document.sql.')
          }
        }
        setExpenses(data ?? [])
        setLoading(false)
      })
  }, [year])

  // Recettes: money received this year — sale orders + payments are the truth, not Oeuvres status.
  const [recettes, setRecettes] = useState(0)
  // House rule (LEGAL_POLICY decision 6): only definitive money counts; the rest is shown apart.
  const [moneyApart, setMoneyApart] = useState({ held: 0, toRefund: 0 })
  useEffect(() => {
    let cancelled = false
    void fetchSalesIncome(createClient(), year).then((income) => {
      if (cancelled) return
      if (income.error) console.error('[Fiscal] sales income error:', income.error)
      setRecettes(income.total)
      setMoneyApart({ held: income.held, toRefund: income.toRefund })
    })
    return () => { cancelled = true }
  }, [year])

  const totalDepenses = useMemo(() =>
    expenses.reduce((s, e) => s + Number(e.montant_ttc), 0),
    [expenses],
  )

  const totalDepensesHT = useMemo(() =>
    expenses.reduce((s, e) => s + Number(e.montant_ht ?? e.montant_ttc), 0),
    [expenses],
  )

  // Tax estimates
  const bnc = regime === 'micro'
    ? recettes * (1 - MICRO_ABATTEMENT)
    : Math.max(0, recettes - totalDepensesHT)

  const urssaf       = recettes * URSSAF_RATE
  const impotAssiette = Math.max(0, bnc - urssaf)  // simplified
  const tvaOk        = recettes < TVA_FRANCHISE
  const microOk      = recettes < MICRO_BNC_SEUIL

  const catDim: Dim<Expense> = useMemo(
    () => ({
      id: 'category',
      label: t('category'),
      get: (e) => e.category ?? t('pivotOther'),
    }),
    [t],
  )
  const sumTtcAgg: Agg<Expense> = useMemo(
    () => ({
      id: 'sumTtc',
      label: t('amount'),
      kind: 'sum',
      get: (e) => Number(e.montant_ttc),
    }),
    [t],
  )

  const fiscalPivotDims: Dim<Expense>[] = useMemo(
    () => [
      catDim,
      {
        id: 'month',
        label: t('pivotDimMonth'),
        get: (e) => (e.date?.length >= 7 ? e.date.slice(0, 7) : '—'),
      },
      {
        id: 'kind',
        label: t('pivotDimExpenseKind'),
        get: (e) => e.type ?? '—',
      },
    ],
    [t, catDim],
  )

  const fiscalPivotValues: Agg<Expense>[] = useMemo(
    () => [
      sumTtcAgg,
      { id: 'countExp', label: t('pivotCount'), kind: 'count' },
    ],
    [t, sumTtcAgg],
  )

  const catPivot = useMemo(
    () => buildPivot(expenses, { rowDims: [catDim], values: [sumTtcAgg] }),
    [expenses, catDim, sumTtcAgg],
  )

  const catBreakdown = useMemo(
    () =>
      catPivot.rows
        .map((name, i) => [name, catPivot.rowTotals[i][0] ?? 0] as [string, number])
        .sort((a, b) => b[1] - a[1]),
    [catPivot],
  )

  const sortedExpenses = useMemo(() => {
    const list = [...expenses]
    list.sort((a, b) => {
      const dir = sortDir === 'asc' ? 1 : -1
      if (sortKey === 'date')     return (new Date(a.date).getTime() - new Date(b.date).getTime()) * dir
      if (sortKey === 'label')    return (a.libelle || '').localeCompare(b.libelle || '') * dir
      if (sortKey === 'category') return (a.category || '').localeCompare(b.category || '') * dir
      if (sortKey === 'ht')       return ((a.montant_ht || 0) - (b.montant_ht || 0)) * dir
      if (sortKey === 'tva')      return ((a.tva_rate || 0) - (b.tva_rate || 0)) * dir
      if (sortKey === 'ttc')      return (a.montant_ttc - b.montant_ttc) * dir
      if (sortKey === 'ref')      return (a.receipt_ref || '').localeCompare(b.receipt_ref || '') * dir
      return 0
    })
    return list
  }, [expenses, sortKey, sortDir])

  const years = useMemo(() => {
    const ys = new Set<number>()
    for (let y = YEAR_NOW; y >= YEAR_NOW - 5; y--) ys.add(y)
    return [...ys]
  }, [])

  const navBtn = (s: typeof section, label: string) => (
    <button
      onClick={() => setSection(s)}
      style={{
        padding: narrow ? '12px 12px' : '12px 20px', background: 'none', border: 'none',
        whiteSpace: 'nowrap', flexShrink: 0,
        borderBottom: section === s ? '2px solid var(--ac)' : '2px solid transparent',
        color: section === s ? 'var(--ac)' : 'var(--tx3)',
        cursor: 'pointer', fontSize: 10, letterSpacing: 1.5,
        textTransform: 'uppercase', fontFamily: 'inherit',
        fontWeight: section === s ? 600 : 400,
      }}
    >{label}</button>
  )

  return (
    <div data-testid="atelier-fiscal-root" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, overflow: 'hidden' }}>

      {editing !== null && (
        <ExpenseModal
          expense={editing === 'new' ? null : editing}
          year={year}
          contacts={contacts}
          works={isAdmin ? oeuvres : null}
          onClose={() => setEditing(null)}
          onSaved={(e) => {
            // An expense dated in another year leaves this year's list.
            setExpenses((prev) => {
              const rest = prev.filter((x) => x.id !== e.id)
              if (e.fiscal_year !== year) return rest
              return editing === 'new' ? [e, ...prev] : prev.map((x) => x.id === e.id ? e : x)
            })
            setEditing(null)
          }}
          onDeleted={(id) => {
            setExpenses((prev) => prev.filter((x) => x.id !== id))
            setEditing(null)
          }}
        />
      )}

      {/* Sub-nav — on the phone the tabs scroll sideways in their own row and the year / regime pickers wrap below */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 0, flexWrap: narrow ? 'wrap' : undefined,
        borderBottom: '1px solid var(--bd)', background: 'var(--bg1)', flexShrink: 0,
        padding: narrow ? '0 8px' : '0 28px', justifyContent: 'space-between',
      }}>
        <div style={narrow ? { display: 'flex', flexBasis: '100%', minWidth: 0, overflowX: 'auto' } : { display: 'flex' }}>
          {navBtn('dashboard', t('dashboard'))}
          {navBtn('by_year', t('fiscal_by_year_tab'))}
          {navBtn('sales', t('fiscal_sales_tab'))}
          {navBtn('receipts', t('rb_tab'))}
          {navBtn('expenses', `${t('expenses')} (${expenses.length})`)}
          {navBtn('framework', t('framework'))}
        </div>
        <div style={{ display: section === 'by_year' || section === 'sales' ? 'none' : 'flex', ...(narrow ? { flexDirection: 'column' as const, alignItems: 'stretch', gap: 8, flexBasis: '100%', padding: '6px 4px 8px' } : { alignItems: 'center', gap: 10 }) }}>
          {/* Year selector (By year shows every year, so it is hidden there) */}
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}
            style={{ ...FIS, width: 'auto', padding: '4px 8px', fontSize: 10, ...(narrow ? { width: '100%', minHeight: 44, fontSize: 16 } : null) }}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          {/* Regime selector (the receipts book does not depend on it) */}
          {section !== 'receipts' && <select value={regime} onChange={(e) => setRegime(e.target.value as 'micro' | 'reel')}
            style={{ ...FIS, width: 'auto', padding: '4px 8px', fontSize: 10, ...(narrow ? { width: '100%', minHeight: 44, fontSize: 16 } : null) }}>
            <option value="micro">Micro-BNC</option>
            <option value="reel">{t('fiscal_regime_reel')}</option>
          </select>}
        </div>
      </div>

      {/* ── Dashboard ── */}
      {section === 'dashboard' && (
        <div style={{ flex: 1, overflow: 'auto', padding: narrow ? '16px' : '28px 32px' }}>

          {/* KPI row */}
          <div style={{ display: 'grid', gridTemplateColumns: narrow ? '1fr' : 'repeat(3, 1fr)', gap: 1, border: '1px solid var(--bd)', marginBottom: 24 }}>
            <StatCard label={t('income')} value={fmtEur(recettes)} sub={`Ventes ${year}`} />
            <StatCard label={t('expenses')} value={fmtEur(totalDepenses)} sub={`TTC (${expenses.length})`} />
            <StatCard label="BNC" value={fmtEur(bnc)} sub={regime === 'micro' ? 'Net (abattement 34%)' : 'Réel (CA - Frais)'} />
          </div>
          <MoneyApart held={moneyApart.held} toRefund={moneyApart.toRefund} fmtEur={fmtEur} />

          {/* Thresholds */}
          <div style={{ marginBottom: 24 }}>
            <div className="t-label" style={{ marginBottom: 12 }}>{t('reminders')} {year}</div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Badge label={`Micro-BNC : ${microOk ? 'Éligible' : 'Dépassé'}`} ok={microOk} />
              <Badge label={`TVA franchise : ${tvaOk ? 'Exonéré' : 'TVA due'}`} ok={tvaOk} />
              {!tvaOk && recettes < TVA_FRANCHISE_2 && (
                <Badge label="Dans seuil majoré de tolérance" ok={true} />
              )}
            </div>
            <div className="t-mono-sm" style={{ color: 'var(--tx3)', marginTop: 8, fontSize: 9, lineHeight: 1.8 }}>
              Micro-BNC ≤ {fmt(MICRO_BNC_SEUIL)} € · Franchise TVA ≤ {fmt(TVA_FRANCHISE)} € · Seuil majoré {fmt(TVA_FRANCHISE_2)} €
            </div>
          </div>

          {/* Expenses by category */}
          {catBreakdown.length > 0 && (
            <div style={{ marginBottom: 24 }}>
              <div className="t-label" style={{ marginBottom: 12 }}>{t('expenses')} par catégorie</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {catBreakdown.map(([cat, total]) => {
                  const pct = totalDepenses > 0 ? total / totalDepenses : 0
                  return (
                    <div key={cat} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div className="t-mono-sm" style={narrow ? { flex: '0 1 40%', minWidth: 0, color: 'var(--tx2)', fontSize: 10 } : { minWidth: 220, color: 'var(--tx2)', fontSize: 10 }}>{cat}</div>
                      <div style={{ flex: 1, height: 4, background: 'var(--bg2)', borderRadius: 2 }}>
                        <div style={{ width: `${pct * 100}%`, height: '100%', background: 'var(--ac)', borderRadius: 2 }} />
                      </div>
                      <div className="t-mono-sm" style={{ minWidth: 80, textAlign: 'right', color: 'var(--tx3)', fontSize: 10, whiteSpace: 'nowrap' }}>
                        {fmtEur(total)}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Résumé fiscal simplifié */}
          <div style={{ border: '1px solid var(--bd)', padding: 20, background: 'var(--bg1)', maxWidth: 520 }}>
            <div className="t-label" style={{ marginBottom: 12 }}>Synthèse fiscale estimée — {year}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {[
                ['Recettes brutes', fmtEur(recettes)],
                regime === 'micro'
                  ? [`Abattement forfaitaire (34%)`, `− ${fmtEur(recettes * MICRO_ABATTEMENT)}`]
                  : [`Charges réelles déductibles`, `− ${fmtEur(totalDepensesHT)}`],
                ['BNC net', fmtEur(bnc), true],
                ['Cotisations URSSAF', `− ${fmtEur(urssaf)}`],
                ['Assiette IR (estimée)', fmtEur(impotAssiette), true],
              ].map(([label, value, bold]) => (
                <div key={label as string} style={{
                  display: 'flex', justifyContent: 'space-between',
                  padding: '5px 0', borderBottom: '1px solid var(--bd)',
                  fontWeight: bold ? 600 : 400,
                }}>
                  <span className="t-mono-sm" style={{ color: 'var(--tx3)', fontSize: 10 }}>{label}</span>
                  <span style={{ fontSize: 11, color: bold ? 'var(--tx)' : 'var(--tx2)', whiteSpace: 'nowrap' }}>{value}</span>
                </div>
              ))}
            </div>
            <div className="t-mono-sm" style={{ color: 'var(--tx3)', marginTop: 10, fontSize: 9, lineHeight: 1.7 }}>
              Estimations indicatives. Consultez un expert-comptable pour votre situation personnelle.
              Barème IR selon votre tranche (non inclus ici).
            </div>
          </div>

          <details style={{ marginTop: 20 }}>
            <summary className="t-label" style={{ cursor: 'pointer', marginBottom: 8, listStylePosition: 'outside' }}>
              {t('pivotAdvanced')}
            </summary>
            <PivotPanel<Expense>
              rows={expenses}
              availableDims={fiscalPivotDims}
              availableValues={fiscalPivotValues}
              defaultRowDimId="category"
              defaultColDimId="month"
              defaultValueIds={['sumTtc', 'countExp']}
              exportFileName={`fiscal-expenses-${year}`}
            />
          </details>
        </div>
      )}

      {/* ── Expenses list ── */}
      {section === 'expenses' && (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          <div style={{
            padding: narrow ? '10px 16px' : '10px 28px', borderBottom: '1px solid var(--bd)',
            display: 'flex', gap: 10, alignItems: 'center', flexShrink: 0, flexWrap: 'wrap',
          }}>
            <div className="t-mono-sm" style={{ color: 'var(--tx3)' }}>
              {expenses.length} dépense{expenses.length > 1 ? 's' : ''} · Total {fmtEur(totalDepenses)} TTC
            </div>
            <div style={{ flex: 1 }} />
            <button className="btn ghost sm" onClick={() => setEditing('new')}>
              + Nouvelle dépense
            </button>
          </div>

          {loading ? (
            <div style={{ padding: 32 }} className="t-mono-sm">Chargement…</div>
          ) : expenses.length === 0 ? (
            <div style={{ padding: 32, color: 'var(--tx3)' }} className="t-mono-sm">
              {interpolateMessage(t('fiscal_no_expenses_year'), { year })}
            </div>
          ) : (
            <div style={{ flex: 1, overflow: 'auto' }} data-phone-scroll-x={narrow ? '' : undefined}>
              <table className="tbl">
                <thead>
                  <tr>
                    <th onClick={() => toggleSort('date')} style={{ cursor: 'pointer', ...stickyFirst }}>{t('date')} <SortInd k="date" current={sortKey} dir={sortDir} /></th>
                    <th onClick={() => toggleSort('label')} style={{ cursor: 'pointer' }}>{t('label')} <SortInd k="label" current={sortKey} dir={sortDir} /></th>
                    <th onClick={() => toggleSort('category')} style={{ cursor: 'pointer' }}>{t('category')} <SortInd k="category" current={sortKey} dir={sortDir} /></th>
                    <th onClick={() => toggleSort('ht')} style={{ textAlign: 'right', cursor: 'pointer' }}>HT <SortInd k="ht" current={sortKey} dir={sortDir} /></th>
                    <th onClick={() => toggleSort('tva')} style={{ textAlign: 'right', cursor: 'pointer' }}>TVA % <SortInd k="tva" current={sortKey} dir={sortDir} /></th>
                    <th onClick={() => toggleSort('ttc')} style={{ textAlign: 'right', cursor: 'pointer' }}>TTC <SortInd k="ttc" current={sortKey} dir={sortDir} /></th>
                    <th onClick={() => toggleSort('ref')} style={{ cursor: 'pointer' }}>Ref. <SortInd k="ref" current={sortKey} dir={sortDir} /></th>
                  </tr>
                </thead>
                <tbody>
                  {sortedExpenses.map((e) => (
                    <tr key={e.id} onClick={() => setEditing(e)} style={{ cursor: 'pointer' }}>
                      <td className="t-mono-sm" style={{ whiteSpace: 'nowrap', color: 'var(--tx3)', ...stickyFirst }}>
                        {new Date(e.date).toLocaleDateString('fr-FR')}
                      </td>
                      <td>{e.libelle}</td>
                      <td className="t-mono-sm" style={{ color: 'var(--tx3)', fontSize: 10 }}>{e.category ?? '—'}</td>
                      <td className="t-mono-sm" style={{ textAlign: 'right', color: 'var(--tx3)', whiteSpace: 'nowrap' }}>
                        {e.montant_ht != null ? fmtEur(Number(e.montant_ht)) : '—'}
                      </td>
                      <td className="t-mono-sm" style={{ textAlign: 'right', color: 'var(--tx3)' }}>
                        {e.tva_rate != null && Number(e.tva_rate) > 0 ? `${e.tva_rate}%` : '—'}
                      </td>
                      <td className="t-mono-sm" style={{ textAlign: 'right', fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {fmtEur(Number(e.montant_ttc))}
                      </td>
                      <td className="t-mono-sm" style={{ color: 'var(--tx3)', fontSize: 10 }}>{e.receipt_ref ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Tax framework reference ── */}
      {section === 'by_year' && <FiscalByYear fmtEur={fmtEur} />}
      {section === 'sales' && <FiscalSales oeuvres={oeuvres} statusLabelMap={statusLabelMap} cM={cM} tM={tM} />}

      {section === 'receipts' && <ReceiptsBook year={year} />}

      {section === 'framework' && (
        <div style={{ flex: 1, overflow: 'auto', padding: narrow ? '16px' : '28px 32px', maxWidth: 760 }}>
          <div className="t-label" style={{ marginBottom: 20 }}>{t('taxFramework')}</div>

          <FrameworkBlock title="Régime Micro-BNC" accent>
            <FRow2 label="Condition" value={`CA ≤ ${fmt(MICRO_BNC_SEUIL)} € par an`} />
            <FRow2 label="Abattement" value="34% forfaitaire sur les recettes brutes" />
            <FRow2 label="Base imposable" value="66% des recettes → soumis au barème IR" />
            <FRow2 label="Avantage" value="Pas de comptabilité des charges réelles" />
            <FRow2 label="Déclaration" value="Formulaire 2042 C PRO" />
          </FrameworkBlock>

          <FrameworkBlock title="Déclaration contrôlée (BNC réel)">
            <FRow2 label="Condition" value={`CA > ${fmt(MICRO_BNC_SEUIL)} € ou sur option`} />
            <FRow2 label="Base imposable" value="Recettes − charges professionnelles réelles" />
            <FRow2 label="Déclaration" value="Formulaire 2035" />
            <FRow2 label="Avantage" value="Déduction des vraies charges (atelier, matériaux, transport…)" />
            <FRow2 label="Obligation" value="Livre de recettes + registre des achats" />
          </FrameworkBlock>

          <FrameworkBlock title="URSSAF — Sécurité sociale des artistes-auteurs">
            <FRow2 label="Taux global" value={`≈ ${(URSSAF_RATE * 100).toFixed(1)}% des revenus bruts`} />
            <FRow2 label="Détail" value="Maladie (8.23%) + Retraite complémentaire (12.88%) + autres" />
            <FRow2 label="Assiette minimum" value="≈ 600 × SMIC horaire (~6 500 €) pour affiliation" />
            <FRow2 label="Déclaration" value="Déclaration revenus artistes-auteurs en ligne (URSSAF.fr)" />
          </FrameworkBlock>

          <FrameworkBlock title="TVA">
            <FRow2 label="Franchise en base" value={`Exonération si CA < ${fmt(TVA_FRANCHISE)} €/an (seuil majoré ${fmt(TVA_FRANCHISE_2)} €)`} />
            <FRow2 label="Taux réduit œuvres" value="5,5% sur les œuvres originales (peintures, sculptures, dessins, photos originales)" />
            <FRow2 label="Taux normal" value="20% sur services (cours, reproductions, licences)" />
            <FRow2 label="Si assujetti" value="Déclaration CA3 mensuelle ou trimestrielle" />
          </FrameworkBlock>

          <FrameworkBlock title="Charges déductibles (régime réel)">
            <FRow2 label="Matériaux" value="Toiles, pigments, supports, encres, argile, etc." />
            <FRow2 label="Outillage" value="Pinceaux, outils, équipement de studio" />
            <FRow2 label="Atelier" value="Loyer (proratisé si domicile), charges, assurance" />
            <FRow2 label="Déplacements" value="Vernissages, livraisons, foires — barème kilométrique ou réel" />
            <FRow2 label="Documentation" value="Livres d'art, abonnements professionnels" />
            <FRow2 label="Frais bancaires" value="Frais de compte professionnel, commissions" />
            <FRow2 label="Téléphone / Internet" value="Quote-part professionnelle" />
            <FRow2 label="Non déductibles" value="Amendes, pénalités, dépenses personnelles" />
          </FrameworkBlock>

          <div className="t-mono-sm" style={{ color: 'var(--tx3)', marginTop: 20, fontSize: 9, lineHeight: 1.8, padding: '12px 16px', border: '1px solid var(--bd)' }}>
            ⚠ Informations indicatives basées sur la législation 2024/2025. Consultez un expert-comptable
            ou le site impots.gouv.fr pour votre situation personnelle. Seuils révisés chaque année.
          </div>
        </div>
      )}
    </div>
  )
}

// ── Framework sub-components ───────────────────────────────────────────

function FrameworkBlock({ title, children, accent }: { title: string; children: React.ReactNode; accent?: boolean }) {
  return (
    <div style={{
      marginBottom: 20, border: `1px solid ${accent ? 'var(--ac)' : 'var(--bd)'}`,
      padding: '14px 18px', background: 'var(--bg1)',
    }}>
      <div style={{
        fontSize: 9, letterSpacing: 1.5, textTransform: 'uppercase',
        color: accent ? 'var(--ac)' : 'var(--tx3)', marginBottom: 10,
      }}>{title}</div>
      {children}
    </div>
  )
}

function FRow2({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: 'flex', gap: 10, padding: '4px 0', borderBottom: '1px solid var(--bd)' }}>
      <div className="t-mono-sm" style={{ minWidth: 160, color: 'var(--tx3)', flexShrink: 0, fontSize: 10 }}>{label}</div>
      <div style={{ fontSize: 11, color: 'var(--tx2)', lineHeight: 1.5 }}>{value}</div>
    </div>
  )
}

// ── Expense modal ──────────────────────────────────────────────────────

function ExpenseModal({
  expense, year, contacts, works, onClose, onSaved, onDeleted,
}: {
  expense:   Expense | null
  year:      number
  contacts:  { ContactID: number; NomInstitution: string | null; Nom: string | null; Prénom: string | null }[]
  /** Admin only: catalogue for "cost per work" links; null hides the section. */
  works:     Oeuvre[] | null
  onClose:   () => void
  onSaved:   (e: Expense) => void
  onDeleted: (id: number) => void
}) {
  const { t, lang } = useI18n()
  const isAdmin = useIsAdmin()
  const isNew = !expense
  

  const [form, setForm] = useState({
    date:        expense?.date        ?? `${year}-01-01`,
    libelle:     expense?.libelle     ?? '',
    category:    expense?.category    ?? '',
    type:        expense?.type       ?? 'receipt',
    contact_id:  String(expense?.contact_id ?? ''),
    montant_ht:  String(expense?.montant_ht  ?? ''),
    tva_rate:    String(expense?.tva_rate    ?? '0'),
    montant_ttc: String(expense?.montant_ttc ?? ''),
    notes:       expense?.notes       ?? '',
    receipt_ref: expense?.receipt_ref ?? '',
  })
  const [busy, setBusy] = useState(false)
  const [err,  setErr]  = useState<string | null>(null)
  const [confirmDel, setConfirmDel] = useState(false)

  // Cost per work (expense_oeuvre) — loaded for an existing expense, saved after the expense.
  const [links, setLinks] = useState<ExpenseWorkLink[]>([])
  const [linksBaseline, setLinksBaseline] = useState('[]')
  const [workQuery, setWorkQuery] = useState('')
  useEffect(() => {
    if (!works || !expense) return
    let cancelled = false
    void fetchExpenseWorkLinks(expense.id).then((rows) => {
      if (cancelled) return
      setLinks(rows)
      setLinksBaseline(JSON.stringify(rows))
    })
    return () => { cancelled = true }
  }, [works, expense])
  const workHits = useMemo(() => {
    const q = workQuery.trim().toLowerCase()
    if (!works || !q) return []
    const linked = new Set(links.map((l) => l.oeuvre_id))
    return works
      .filter((w) => !linked.has(w.OeuvreID) && (String(w.OeuvreID).startsWith(q) || (w.Titre ?? '').toLowerCase().includes(q)))
      .slice(0, 8)
  }, [works, workQuery, links])

  // Auto-compute TTC from HT + TVA rate
  function handleHtOrTva(field: 'montant_ht' | 'tva_rate', val: string) {
    const updated = { ...form, [field]: val }
    const ht  = parseFloat(updated.montant_ht)
    const tva = parseFloat(updated.tva_rate)
    if (!isNaN(ht) && !isNaN(tva)) {
      updated.montant_ttc = (ht * (1 + tva / 100)).toFixed(2)
    }
    setForm(updated)
  }

  async function handleSave(): Promise<boolean> {
    setBusy(true); setErr(null)
    try {
      const sb = createClient()
      const payload = {
        date:        form.date,
        // The list and the Overview filter on fiscal_year; the table has no default or trigger for it.
        fiscal_year: Number(form.date.slice(0, 4)) || null,
        libelle:     form.libelle   || null,
        category:    form.category  || null,
        type:        form.type      || 'receipt',
        contact_id:  form.contact_id ? parseInt(form.contact_id) : null,
        montant_ht:  form.montant_ht  ? parseFloat(form.montant_ht)  : null,
        tva_rate:    form.tva_rate    ? parseFloat(form.tva_rate)    : 0,
        montant_ttc: parseFloat(form.montant_ttc),
        notes:       form.notes       || null,
        receipt_ref: form.receipt_ref || null,
      }
      if (isNaN(payload.montant_ttc)) throw new Error('Montant TTC invalide')

      if (isNew) {
        const { data, error } = await sb.from('expense')
          .insert(payload).select().single()
        if (error) throw new Error(error.message)
        if (!data) throw new Error('Aucune donnée retournée par la base')
        if (!(await saveLinks((data as Expense).id))) return false
        onSaved(data as Expense)
      } else {
        const { data, error } = await sb.from('expense')
          .update(payload).eq('id', expense!.id).select().single()
        if (error) throw new Error(error.message)
        if (!data) throw new Error('Aucune donnée retournée par la base')
        if (!(await saveLinks(expense!.id))) return false
        onSaved(data as Expense)
      }
      return true
    } catch (e) { setErr(String(e)); return false }
    finally { setBusy(false) }
  }

  /** Write the work links only when they changed (admin). */
  async function saveLinks(expenseId: number): Promise<boolean> {
    if (!works || JSON.stringify(links) === linksBaseline) return true
    const res = await setExpenseWorkLinks(expenseId, links)
    if ('error' in res) { setErr(res.error); return false }
    setLinksBaseline(JSON.stringify(links))
    return true
  }

  async function handleDelete() {
    setBusy(true); setErr(null)
    try {
      const sb = createClient()
      const { error } = await sb.from('expense').delete().eq('id', expense!.id)
      if (error) throw new Error(error.message)
      onDeleted(expense!.id)
    } catch (e) { setErr(String(e)); setBusy(false) }
  }

  function f(k: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
      setForm((p) => ({ ...p, [k]: e.target.value }))
  }

  const expenseKey = expense?.id ?? 'new'
  const formPayload = useMemo(() => JSON.stringify(form), [form])
  const [baselinePayload, setBaselinePayload] = useState<string | null>(null)
  useLayoutEffect(() => {
    setBaselinePayload(formPayload)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenseKey])
  const isDirty = (baselinePayload != null && formPayload !== baselinePayload) || JSON.stringify(links) !== linksBaseline

  const performSave = async () => handleSave()

  const { attemptClose, unsavedDialog } = useUnsavedCloseGuard({
    isDirty,
    onClose,
    performSave,
  })

  return (
    <>
    {unsavedDialog}
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 300,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
      }}
      onClick={attemptClose}
    >
      <div
        style={{
          background: 'var(--bg1)', border: '1px solid var(--bd)',
          width: '100%', maxWidth: 520,
          maxHeight: '90vh', overflow: 'auto', padding: 28,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 20, alignItems: 'center' }}>
          <div style={{ fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--tx3)' }}>
            {isNew ? 'Nouvelle dépense' : `Modifier dépense #${expense!.id}`}
          </div>
          <button type="button" className="btn ghost sm" onClick={attemptClose} disabled={busy} aria-label={t('close')}>✕</button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <div className="t-label" style={{ marginBottom: 3 }}>Date</div>
              <input type="date" value={form.date} onChange={f('date')} style={FIS} />
            </div>
            <div>
              <div className="t-label" style={{ marginBottom: 3 }}>Catégorie</div>
              <select value={form.category} onChange={f('category')} style={FIS}>
                <option value="">— Choisir</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <div className="t-label" style={{ marginBottom: 3 }}>Type</div>
              <select value={form.type || ''} onChange={f('type')} style={FIS}>
                <option value="receipt">Ticket / Docket</option>
                <option value="bill">Facture</option>
                <option value="docket">{t('fiscal_doc_type_docket')}</option>
                <option value="other">Autre</option>
              </select>
            </div>
            <div>
              <div className="t-label" style={{ marginBottom: 3 }}>Contact / Fournisseur</div>
              <select value={form.contact_id} onChange={f('contact_id')} style={FIS}>
                <option value="">— Aucun</option>
                {/* « Privé » contacts are not offered to the team (Pem 2026-11-19); the current value stays. */}
                {[...pickableContacts(contacts, { isAdmin, keepIds: [form.contact_id] })].sort(compareContactsByName(lang)).map(c => (
                  <option key={c.ContactID} value={c.ContactID}>
                    {contactListLabel(c)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="t-label" style={{ marginBottom: 3 }}>Libellé</div>
            <input value={form.libelle} onChange={f('libelle')} placeholder={t('fiscal_expense_desc_placeholder')} style={FIS} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px 1fr', gap: 8, alignItems: 'end' }}>
            <div>
              <div className="t-label" style={{ marginBottom: 3 }}>Montant HT (€)</div>
              <input
                type="number" step="0.01" value={form.montant_ht}
                onChange={(e) => handleHtOrTva('montant_ht', e.target.value)}
                placeholder="0.00" style={FIS}
              />
            </div>
            <div>
              <div className="t-label" style={{ marginBottom: 3 }}>TVA %</div>
              <input
                type="number"
                min={0}
                max={100}
                step={0.01}
                list="expense-tva-presets"
                value={form.tva_rate}
                onChange={(e) => handleHtOrTva('tva_rate', e.target.value)}
                placeholder="0–100"
                title="Saisie libre ou suggestion (raccourcis 0 %, 5,5 %, 10 %, 20 %)"
                style={FIS}
              />
              <datalist id="expense-tva-presets">
                <option value="0" />
                <option value="5.5" />
                <option value="10" />
                <option value="20" />
              </datalist>
            </div>
            <div>
              <div className="t-label" style={{ marginBottom: 3 }}>Montant TTC (€) *</div>
              <input
                type="number" step="0.01" value={form.montant_ttc}
                onChange={f('montant_ttc')}
                placeholder="0.00" style={FIS}
              />
            </div>
          </div>

          <div>
            <div className="t-label" style={{ marginBottom: 3 }}>{t('fiscal_receipt_ref_label')}</div>
            <input value={form.receipt_ref} onChange={f('receipt_ref')} placeholder="ex: FACT-2025-003, Ticket Leroy Merlin…" style={FIS} />
          </div>

          {SUPPLY_ORDERS_SQL_LIVE && expense ? (
            <ExpenseFiles expenseId={expense.id} label={expense.receipt_ref || expense.libelle || ''} date={expense.date} />
          ) : null}

          <div>
            <div className="t-label" style={{ marginBottom: 3 }}>Notes</div>
            <textarea value={form.notes} onChange={f('notes')} rows={2}
              style={{ ...FIS, resize: 'vertical', lineHeight: 1.5 }}
              placeholder="Notes libres…" />
          </div>

          {works ? (
            <div data-testid="expense-work-links" style={{ borderTop: '1px solid var(--bd)', paddingTop: 10 }}>
              <div className="t-label" style={{ marginBottom: 3 }}>{t('fiscal_cost_works_label')}</div>
              <div style={{ fontSize: 10, color: 'var(--tx3)', marginBottom: 6 }}>{t('fiscal_cost_works_hint')}</div>
              {links.map((l) => (
                <div key={l.oeuvre_id} style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ flex: 1, minWidth: 0, display: 'flex' }}>
                    <WorkChip id={l.oeuvre_id} size="chip" />
                  </span>
                  <input
                    type="number" step="0.01" min={0}
                    value={l.amount ?? ''}
                    onChange={(e) => {
                      const v = e.target.value === '' ? null : parseFloat(e.target.value)
                      setLinks((p) => p.map((x) => x.oeuvre_id === l.oeuvre_id ? { ...x, amount: v != null && !isNaN(v) ? v : null } : x))
                    }}
                    placeholder={t('fiscal_cost_amount_ph')}
                    aria-label={t('fiscal_cost_amount_ph')}
                    style={{ ...FIS, width: 90 }}
                  />
                  <button type="button" className="btn ghost sm" title={t('fiscal_cost_remove')} aria-label={t('fiscal_cost_remove')}
                    onClick={() => setLinks((p) => p.filter((x) => x.oeuvre_id !== l.oeuvre_id))}>✕</button>
                </div>
              ))}
              <input value={workQuery} onChange={(e) => setWorkQuery(e.target.value)}
                placeholder={t('fiscal_cost_works_search_ph')} aria-label={t('fiscal_cost_works_search_ph')} style={FIS} />
              {workHits.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--bd)', borderTop: 'none' }}>
                  {workHits.map((w) => (
                    <button key={w.OeuvreID} type="button" className="btn ghost sm"
                      style={{ justifyContent: 'flex-start', textAlign: 'left', border: 'none', borderRadius: 0 }}
                      onClick={() => { setLinks((p) => [...p, { oeuvre_id: w.OeuvreID, amount: null }]); setWorkQuery('') }}>
                      #{w.OeuvreID} {w.Titre ?? ''}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>

        {err && <div style={{ fontSize: 11, color: 'var(--rust)', marginTop: 10 }}>{err}</div>}

        <div style={{ display: 'flex', gap: 8, marginTop: 20, justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            {!isNew && (
              confirmDel ? (
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span className="t-mono-sm" style={{ color: 'var(--rust)', fontSize: 10 }}>{t('fiscal_delete_confirm')}</span>
                  <button className="btn ghost sm" style={{ color: 'var(--rust)', borderColor: 'var(--rust)' }}
                    onClick={() => void handleDelete()} disabled={busy}>Oui</button>
                  <button className="btn ghost sm" onClick={() => setConfirmDel(false)}>Non</button>
                </div>
              ) : (
                <button className="btn ghost sm" style={{ color: 'var(--rust)', borderColor: 'var(--rust)' }}
                  onClick={() => setConfirmDel(true)}>Supprimer</button>
              )
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn ghost sm" onClick={attemptClose} disabled={busy}>Annuler</button>
            <button type="button" className="btn primary sm" onClick={() => void handleSave()} disabled={busy}>
              {busy ? '…' : isNew ? 'Créer' : 'Enregistrer'}
            </button>
          </div>
        </div>
      </div>
    </div>
    </>
  )
}

function SortInd({ k, current, dir }: { k: string; current: string; dir: 'asc' | 'desc' }) {
  if (k !== current) return <span style={{ opacity: 0.2, marginLeft: 4, fontSize: 11 }}>↕</span>
  return <span style={{ color: 'var(--ac)', marginLeft: 4, fontSize: 11 }}>{dir === 'asc' ? '↑' : '↓'}</span>
}
