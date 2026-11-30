'use client'

// Revenue & expenses → « Ventes » (TODO R7 v2: « the revenue-by-year chart and the sales pivot
// move out of Orders into Revenue & expenses »). Moved from the former Sales tab: sold works,
// revenue, average price, consigned count, revenue by year (last 8), pivot of sold works.
// Read from the works (status « Vendu » / « Consigné »), not from the orders.
// A work sold by a provenance step (a past sale from Pem, supabase/sql/provenance_step.sql) counts at the price typed in
// that step (PrixFinal) or nothing — never its catalogue price — and in the step's year (Pem 2026-11-30).

import { useEffect, useMemo, useState } from 'react'
import { listStepSales } from '@/app/atelier/works/provenance-actions'
import { useI18n } from '@/lib/i18n/context'
import { statusOf, yearOf, type StatusKey } from '@/lib/data'
import type { Oeuvre } from '@/lib/types/database'

/** The sale's year: the delivery, else the work's own year when it is a year (« c. 1999 » counts with 1999); a
 * decade is not a year of sale, so it reads as unknown. */
const saleYear = (o: Oeuvre): number | null =>
  o.DateLivraison ? Number(o.DateLivraison.slice(0, 4)) : o.annee_precision === 'decade' ? null : yearOf(o.Année)
import type { Agg, Dim } from '@/lib/pivot'
import { PivotPanel } from '@/components/atelier/PivotPanel'
import { ReportLinkButton } from '@/components/atelier/ReportLinkButton'
import { useMediaQuery } from '@/lib/useMediaQuery'

interface Props {
  oeuvres: Oeuvre[]
  statusLabelMap: Record<number, string>
  cM: Record<number, string>
  tM: Record<number, string>
}

export function FiscalSales({ oeuvres, statusLabelMap, cM, tM }: Props) {
  const { t, lang } = useI18n()
  const narrow = useMediaQuery('(max-width: 767px)')
  /** work id → the year of the provenance step that sold it; null = not read yet / not answered. */
  const [stepSales, setStepSales] = useState<Map<number, string> | null>(null)
  useEffect(() => {
    let live = true
    void listStepSales().then((r) => {
      if (live && 'ok' in r) setStepSales(new Map(r.sales.map((s) => [s.oeuvreId, s.on.slice(0, 4)])))
    })
    return () => { live = false }
  }, [])
  const priceOf = (o: Oeuvre): number => (stepSales?.has(o.OeuvreID) ? (o.PrixFinal ?? 0) : (o.PrixFinal ?? o.Prix ?? 0))
  const yearOfSale = (o: Oeuvre): string =>
    stepSales?.get(o.OeuvreID) ?? String(saleYear(o) ?? '?')

  const { soldWorks, consignedCount, totalRevenue, avgPrice, byYear } = useMemo(() => {
    const sold: Oeuvre[] = []
    let consigned = 0
    for (const o of oeuvres) {
      const key: StatusKey = statusOf(o, statusLabelMap)
      if (key === 'sold') sold.push(o)
      if (key === 'consigned') consigned++
    }
    const rev = sold.reduce((acc, o) => acc + priceOf(o), 0)
    // The average is over the sales whose price is known (a past sale with no price counts as sold, not as 0 €).
    const priced = sold.filter((o) => !(stepSales?.has(o.OeuvreID) && o.PrixFinal == null)).length
    const avg = priced > 0 ? Math.round(rev / priced) : 0
    const yearMap: Record<string, { count: number; revenue: number }> = {}
    for (const o of sold) {
      const yr = yearOfSale(o)
      if (!yearMap[yr]) yearMap[yr] = { count: 0, revenue: 0 }
      yearMap[yr].count++
      yearMap[yr].revenue += priceOf(o)
    }
    return {
      soldWorks: sold,
      consignedCount: consigned,
      totalRevenue: rev,
      avgPrice: avg,
      byYear: Object.entries(yearMap).sort((a, b) => a[0].localeCompare(b[0])).slice(-8),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- priceOf / yearOfSale read stepSales
  }, [oeuvres, statusLabelMap, stepSales])

  const maxRevYear = byYear.length > 0 ? Math.max(...byYear.map(([, v]) => v.revenue)) : 0
  const fmt = (n: number) => (n === 0 ? '—' : `€ ${n.toLocaleString(lang === 'fr' ? 'fr-FR' : 'en-GB')}`)

  const dims: Dim<Oeuvre>[] = useMemo(() => [
    { id: 'year', label: t('year'), get: (o) => yearOfSale(o) },
    { id: 'buyer', label: t('buyer'), get: (o) => (o.AcheteurID != null ? (cM[o.AcheteurID] ?? `#${o.AcheteurID}`) : '—') },
    { id: 'technique', label: t('technique'), get: (o) => (o.Technique != null ? (tM[o.Technique] ?? String(o.Technique)) : '—') },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yearOfSale reads stepSales
  ], [t, cM, tM, stepSales])

  const values: Agg<Oeuvre>[] = useMemo(() => [
    { id: 'count', label: t('pivotCount'), kind: 'count' },
    { id: 'sumRev', label: `${t('pivotSum')} (${t('revenue')})`, kind: 'sum', get: (o) => priceOf(o) },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- priceOf reads stepSales
  ], [t, stepSales])

  return (
    <div style={{ flex: 1, overflow: 'auto', padding: narrow ? '16px' : '28px 32px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <ReportLinkButton source="sales" />
      </div>
      <div style={{
        display: 'grid', gridTemplateColumns: narrow ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))',
        borderTop: '1px solid var(--bd)', borderBottom: '1px solid var(--bd)',
      }}>
        <KpiCard label={t('sold')} value={String(soldWorks.length)} detail={t('salesSoldWorksDetail')} />
        <KpiCard label={t('revenue')} value={fmt(totalRevenue)} detail={t('salesRevenueDetail')} border />
        <KpiCard label={t('salesAvgPriceLabel')} value={fmt(avgPrice)} detail={t('salesAvgPriceDetail')} border />
        <KpiCard label={t('consigned')} value={String(consignedCount)} detail={t('salesConsignedDetail')} border />
      </div>

      {byYear.length > 0 && (
        <div className="panel pad-sm">
          <div className="t-label" style={{ marginBottom: 12 }}>{t('salesRevenueByYear')}</div>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, height: 120 }}>
            {byYear.map(([yr, { count, revenue }]) => {
              const pct = maxRevYear > 0 ? (revenue / maxRevYear) * 100 : 0
              return (
                <div key={yr} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: 'var(--tx3)', textAlign: 'center' }}>{revenue > 0 ? fmt(revenue) : '—'}</div>
                  <div style={{ flex: 1, width: '100%', display: 'flex', alignItems: 'flex-end' }}>
                    <div style={{ width: '100%', height: `${pct}%`, background: revenue > 0 ? 'var(--ac)' : 'var(--bd)', minHeight: revenue > 0 ? 2 : 0 }} />
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--tx3)' }}>{yr}</div>
                  {count > 0 && <div style={{ fontSize: 10, color: 'var(--tx3)', marginTop: -2 }}>{`${count}×`}</div>}
                </div>
              )
            })}
          </div>
        </div>
      )}

      <PivotPanel<Oeuvre>
        rows={soldWorks}
        availableDims={dims}
        availableValues={values}
        defaultRowDimId="year"
        defaultColDimId="buyer"
        defaultValueIds={['count', 'sumRev']}
        title={t('pivot')}
        exportFileName="sales-sold-pivot"
      />
    </div>
  )
}

function KpiCard({ label, value, detail, border = false }: { label: string; value: string; detail?: string; border?: boolean }) {
  return (
    <div style={{ padding: '18px 20px', borderLeft: border ? '1px solid var(--bd)' : undefined }}>
      <div className="stat">
        <span className="l">{label}</span>
        <span className="v">{value}</span>
        {detail && <span className="d" style={{ fontSize: 11, color: 'var(--tx3)', marginTop: 4 }}>{detail}</span>}
      </div>
    </div>
  )
}
