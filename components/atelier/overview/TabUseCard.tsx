'use client'

// Overview (admin) — « Onglets — 30 jours »: per tab, the days it was opened and the opens (MasterPlan §5 item 7).
// Counted: the Atelier shell tabs and the phone /hub (as « Journal »), on the deployed app only.
// The input for the January « subtraction list ». Read once when the card shows; the count itself is
// written by `bump_tab_use` (TeamPortalClient on each tab opened, the phone /hub as « journal »).

import { useEffect, useState } from 'react'
import { useI18n } from '@/lib/i18n/context'
import type { DictKey } from '@/lib/i18n/dictionary'
import { getTabUse30d, type TabUseRow } from '@/app/atelier/tab-use-actions'
import { openReadOr } from '@/lib/atelier/open-reads'
import { overviewOpenKey } from '@/lib/atelier/open-read-keys'
import { FitList } from '@/components/atelier/overview/FitList'

/** The tab's name as the Atelier menu shows it (keys of TABS_RAW in TeamPortalClient). */
const TAB_LABEL_KEY: Record<string, DictKey> = {
  overview: 'overview', inventory: 'inventory', reports: 'tab_reports', constellation: 'constellation',
  chronologie: 'chrono_tab', production: 'production', logistics: 'logistics', sales: 'nav_tab_orders',
  exhibitions: 'exhibitions', vault: 'vault', library: 'bk_tab', contacts: 'contacts', pipeline: 'pipeline', map: 'map',
  fiscal: 'fiscal', concepts: 'concepts', themes: 'themes', slideshows: 'ss_tab', site: 'portfolio_subtab_website',
  portfolio: 'portfolio_subtab_portfolio', analytics: 'portfolio_subtab_analytics', broadcast: 'tab_broadcast',
  stock: 'tab_stock', notes: 'tab_notes', journal: 'tab_journal', 'kaizen-ops': 'kaizen_group_ops',
  system: 'tab_system', aide: 'aide_tab', ai: 'ai_tab', audit: 'tab_audit',
}

export function TabUseCard({ rowHeight = 28, fit = false }: { rowHeight?: number; fit?: boolean }) {
  const { t } = useI18n()
  const [state, setState] = useState<{ rows: TabUseRow[] } | { error: string } | null>(null)

  useEffect(() => {
    let live = true
    openReadOr(overviewOpenKey.tabUse, () => getTabUse30d()) // the Overview's one read (T-188); else the action
      .then((r) => { if (live) setState(r) })
      .catch((e: unknown) => { if (live) setState({ error: e instanceof Error ? e.message : String(e) }) })
    return () => { live = false }
  }, [])

  const label = (tab: string) => (TAB_LABEL_KEY[tab] ? t(TAB_LABEL_KEY[tab]) : tab)
  const cell = { padding: '0 8px', height: rowHeight, display: 'flex', alignItems: 'center' } as const
  if (state == null) return <div data-testid="tab-use-loading" style={{ ...cell, color: 'var(--tx3)' }}>{t('tu_loading')}</div>
  if ('error' in state) return <div data-testid="tab-use-error" style={{ ...cell, color: 'var(--rust)' }}>{t('tu_error')}</div>
  if (state.rows.length === 0) return <div data-testid="tab-use-empty" style={{ padding: '6px 12px', color: 'var(--tx3)' }}>{t('tu_empty')}</div>
  const grid = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 52px 52px', alignItems: 'center', height: rowHeight } as const
  const num = { padding: '0 8px', textAlign: 'right' } as const
  const lines = state.rows.map((r) => (
    <div key={r.tab} data-testid={`tab-use-${r.tab}`} style={{ ...grid, borderBottom: '1px solid var(--bg2)' }}>
      <span title={label(r.tab)} style={{ padding: '0 8px', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label(r.tab)}</span>
      <span style={num}>{r.days}</span>
      <b style={{ ...num, fontWeight: 600 }}>{r.opens}</b>
    </div>
  ))
  // Desk one-screen grid: never scrolls inside — FitList shows what fits and says « + n autres » (as Ideas).
  return (
    <div data-testid="tab-use-table" style={{ flex: fit ? '1 1 0' : 'none', minHeight: 0, display: 'flex', flexDirection: 'column', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
      <div style={{ ...grid, flex: 'none', color: 'var(--tx2)', fontSize: 11, fontWeight: 600, borderBottom: '1px solid var(--bd)' }}>
        <span style={{ padding: '0 8px' }}>{t('tu_tab')}</span>
        <span style={num}>{t('tu_days')}</span>
        <span style={num}>{t('tu_opens')}</span>
      </div>
      <FitList items={lines} enabled={fit} style={{ flex: fit ? '1 1 0' : 'none' }} />
    </div>
  )
}
