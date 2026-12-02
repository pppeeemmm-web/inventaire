'use server'

// Phone menu sheet (docs/archive/design/2026-11-18/PhoneNav.notes.md, option A): the tile counts, the account
// line and the « #numéro ou titre » search. Read when the sheet first opens, never on first paint.
// Head counts only, team guard (RLS still applies). The Fil count is its own call: `countFil` reads the
// whole Fil (admin only), so the other tiles never wait on it.

import { createClient } from '@/lib/supabase/server'
import { accentTolerantPattern, matchesAllTokens, searchTokens } from '@/lib/search/fold'
import { getSidebarCounts, type SidebarCounts } from '@/app/atelier/sidebar-counts-actions'
import { countFil } from '@/app/atelier/fil/actions'
import { getSessionUserDisplay } from '@/lib/session-user'
import { kaizenUnseenCounts } from '@/app/atelier/(portal)/kaizen/actions'

export type PhoneMenuData = SidebarCounts & {
  works: number
  ideas: number
  ripe: number
  /** Kaizen « opérationnel » entries others added since I last opened it — the desktop sidebar's count. */
  kaizenOps: number
  isAdmin: boolean
  name: string
}

export async function getPhoneMenuData(): Promise<PhoneMenuData | { error: string }> {
  const supabase = await createClient()
  const [{ data: isTeam }, { data: isAdmin }] = await Promise.all([supabase.rpc('is_team'), supabase.rpc('is_admin')])
  if (!isTeam) return { error: 'forbidden' }
  const [under, works, ideas, ripe, who, kaizen] = await Promise.all([
    getSidebarCounts(),
    supabase.from('Oeuvres').select('OeuvreID', { count: 'exact', head: true }).is('deleted_at', null),
    supabase.from('concept').select('id', { count: 'exact', head: true }),
    supabase.from('concept').select('id', { count: 'exact', head: true }).eq('maturity', 'mure'),
    getSessionUserDisplay(),
    kaizenUnseenCounts().catch(() => ({ error: 'kaizen' })),
  ])
  if ('error' in under) return under
  const err = works.error ?? ideas.error ?? ripe.error
  if (err) return { error: err.message }
  return {
    ...under,
    works: works.count ?? 0,
    ideas: ideas.count ?? 0,
    ripe: ripe.count ?? 0,
    // Open ⚑ App reports, the same number as the desk menu (171c41e) — one meaning on phone and desk.
    kaizenOps: 'error' in kaizen ? 0 : kaizen.appOpen,
    isAdmin: isAdmin === true,
    name: who.fullName || who.displayName,
  }
}

/** Fil tile « n à trier »; null = not admin or the read failed (the tile then shows no number). */
export async function getPhoneMenuFilCount(): Promise<number | null> {
  return countFil().catch(() => null)
}

export type MenuWork = { id: number; title: string | null; thumb: string | null }

/** « 120 », « #120 » → that number; otherwise a title match. Team only (RLS). */
export async function searchMenuWorks(q: string): Promise<MenuWork[]> {
  const term = q.trim().replace(/^#/, '').trim()
  if (!term) return []
  const supabase = await createClient()
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return []
  if (/^\d+$/.test(term)) {
    const { data } = await supabase.from('Oeuvres').select('OeuvreID, Titre, txtImageNameLink').is('deleted_at', null).eq('OeuvreID', Number(term)).limit(8)
    return (data ?? []).map((w) => ({ id: w.OeuvreID, title: w.Titre, thumb: w.txtImageNameLink }))
  }
  // Words, not one raw string: every word typed must be in the title, in any order, accents ignored
  // (« gerard tra » finds « Traquandi Gérard »). The database narrows with a wider pattern, the check below is exact.
  const tokens = searchTokens(term.slice(0, 80)).slice(0, 6)
  if (!tokens.length) return []
  let query = supabase.from('Oeuvres').select('OeuvreID, Titre, txtImageNameLink').is('deleted_at', null)
  for (const t of tokens) {
    const pattern = accentTolerantPattern(t)
    if (pattern) query = query.ilike('Titre', pattern)
  }
  const { data } = await query.order('OeuvreID', { ascending: false }).limit(300)
  const exact = (data ?? [])
    .filter((w) => matchesAllTokens(w.Titre, tokens))
    .slice(0, 8)
    .map((w) => ({ id: w.OeuvreID, title: w.Titre, thumb: w.txtImageNameLink }))
  if (exact.length >= 8 || term.length < 3) return exact
  // A misspelling (« tracandi ») finds nothing above: similar titles after the exact ones (T-180, fuzzy_search.sql —
  // the reader's own Oeuvres rules apply). Until that SQL is live the door errors and only the exact hits are shown.
  const { data: similar, error } = await supabase.rpc('search_works_fuzzy' as never, { p_q: term, p_limit: 8 } as never)
  if (error) return exact
  const seen = new Set(exact.map((w) => w.id))
  const more = ((similar ?? []) as unknown as Array<{ OeuvreID: number; Titre: string | null; txtImageNameLink: string | null }>)
    .filter((w) => !seen.has(w.OeuvreID))
    .map((w) => ({ id: w.OeuvreID, title: w.Titre, thumb: w.txtImageNameLink }))
  return [...exact, ...more].slice(0, 8)
}
