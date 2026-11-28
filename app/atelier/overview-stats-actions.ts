'use server'

// Overview counts over the WHOLE catalogue (TODO 18 « pipeline pulse on the server », 2026-11-16).
// The Overview counted the works loaded in the browser: the first 50 until the background load
// finished (~9 s dev, longer live). This read sends back only the totals. Read only; team guard.

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { HEALTH_GAPS, whereGap, type HealthGap } from '@/lib/atelier/health-gaps'
import { computeOverviewCounts, OVERVIEW_COUNT_SELECT, type OverviewCountRow, type OverviewCounts } from '@/lib/atelier/overview-counts'

/** Keyset pages under PostgREST's 1 000-row cap; stops after 20 pages (18 000 works). */
const PAGE = 900

export async function getOverviewCatalogueCounts(): Promise<OverviewCounts | null> {
  const supabase = await createClient()
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return null

  const rows: OverviewCountRow[] = []
  let before: number | null = null
  for (let i = 0; i < 20; i++) {
    let q = supabase
      .from('Oeuvres')
      .select(OVERVIEW_COUNT_SELECT)
      .is('deleted_at', null)
      .order('OeuvreID', { ascending: false })
      .limit(PAGE)
    if (before != null) q = q.lt('OeuvreID', before)
    const { data, error } = await q
    if (error) {
      await logError('getOverviewCatalogueCounts failed', error, { source: 'getOverviewCatalogueCounts' })
      return null
    }
    const page = (data ?? []) as unknown as OverviewCountRow[]
    rows.push(...page)
    if (page.length < PAGE) return computeOverviewCounts(rows, new Date().getFullYear())
    before = page[page.length - 1]!.OeuvreID
  }
  return null
}

/** « Santé des données »: one exact count per gap, asked of the database (principle 7) — never the loaded list. */
export type OverviewHealthCounts = Record<HealthGap, number>

export async function getOverviewHealthCounts(): Promise<OverviewHealthCounts | null> {
  const supabase = await createClient()
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return null
  const counted = await Promise.all(HEALTH_GAPS.map(async (gap) => {
    const { count, error } = await whereGap(
      supabase.from('Oeuvres').select('OeuvreID', { count: 'exact', head: true }).is('deleted_at', null),
      gap,
    )
    return { gap, count, error }
  }))
  const failed = counted.find((c) => c.error || c.count == null)
  if (failed) {
    await logError('getOverviewHealthCounts failed', failed.error, { source: 'getOverviewHealthCounts', metadata: { gap: failed.gap } })
    return null
  }
  return Object.fromEntries(counted.map((c) => [c.gap, c.count ?? 0])) as OverviewHealthCounts
}
