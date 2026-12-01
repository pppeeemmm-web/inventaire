'use server'

// Usage count per tab (MasterPlan §5 item 7, docs/archive/design/2026-11-29/FreezeSteps.md step 7). One door in the
// database (`bump_tab_use`, supabase/sql/tab_use.sql) writes; the admin reads 30 days on the Overview.
// Counted: the Atelier shell tabs (desk + phone) and the phone /hub (as « journal »); other screens are not.

import { createClient } from '@/lib/supabase/server'
import { todayCalendarDayInParis } from '@/lib/session-calendar-day'

const TAB_ID = /^[a-z][a-z-]{0,39}$/

/** n + 1 for (today in Paris, tab, me). The door refuses outsiders and bad names; the caller never waits on it.
 *  Only the deployed app counts (production build, previews included): `npm run dev` and the e2e runs talk to the
 *  live database too and would fill Pem's list with test opens — they get `skipped`. */
export async function bumpTabUse(tab: string): Promise<{ ok: true } | { skipped: 'dev' } | { error: string }> {
  if (!TAB_ID.test(tab)) return { error: 'bad_tab' }
  if (process.env.NODE_ENV !== 'production' && process.env.TAB_USE_DEV !== '1') return { skipped: 'dev' }
  const supabase = await createClient()
  const { error } = await supabase.rpc('bump_tab_use', { p_tab: tab })
  return error ? { error: error.message } : { ok: true }
}

export type TabUseRow = { tab: string; days: number; opens: number }

const PAGE = 1000 // PostgREST cuts a read at max_rows (1000 by default) without an error: read in pages.
const MAX_PAGES = 20

/** Admin only (RLS returns no row to anyone else): per tab, the days it was opened and the opens, last 30 days
 *  in Paris. Summed here over at most tabs × people × 30 rows; a grouped read in SQL would need its own OK. */
export async function getTabUse30d(): Promise<{ rows: TabUseRow[] } | { error: string }> {
  const supabase = await createClient()
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (!isAdmin) return { error: 'forbidden' }
  const today = todayCalendarDayInParis()
  const since = new Date(Date.parse(`${today}T12:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10)
  const byTab = new Map<string, { days: Set<string>; opens: number }>()
  for (let page = 0; ; page++) {
    if (page >= MAX_PAGES) return { error: 'too_many_rows' }
    const { data, error } = await supabase
      .from('tab_use')
      .select('day, tab, user_id, n')
      .gte('day', since)
      .order('day').order('tab').order('user_id')
      .range(page * PAGE, page * PAGE + PAGE - 1)
    if (error) return { error: error.message }
    for (const r of data ?? []) {
      const cur = byTab.get(r.tab) ?? { days: new Set<string>(), opens: 0 }
      cur.days.add(r.day)
      cur.opens += r.n
      byTab.set(r.tab, cur)
    }
    if ((data ?? []).length < PAGE) break
  }
  const rows = [...byTab].map(([tab, v]) => ({ tab, days: v.days.size, opens: v.opens }))
  rows.sort((a, b) => b.opens - a.opens || b.days - a.days || a.tab.localeCompare(b.tab))
  return { rows }
}
