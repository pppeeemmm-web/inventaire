'use server'

// F6 « open on top » on the phone /hub (scope sheet C1, spike decision A, Pem 02/12): the real work card, loaded
// on the tap — never on /hub's first load. One read per tap: the work (+ its theme / group ids); on the FIRST tap
// only, the small lookups the card's pickers need (the client keeps them for the visit). Never the address list
// (the slow read): the card reads the holder's own addresses after paint (`lazyAddresses`).
// Read only: every write stays the card's own doors (saveWork, …).

import { createClient } from '@/lib/supabase/server'
import { fetchAtelierShellPostPaint } from '@/app/atelier/atelier-data-actions'
import { fetchOeuvreById } from '@/app/atelier/works/actions'
import type { Oeuvre } from '@/lib/types/database'

export type HubWorkCardLookups = Omit<Awaited<ReturnType<typeof fetchAtelierShellPostPaint>>, 'addresses'> & { isAdmin: boolean }

export type HubWorkCardPayload =
  | { ok: true; work: Oeuvre; themeIds: number[]; groupIds: string[]; lookups: HubWorkCardLookups | null }
  | { ok: false; error: 'forbidden' | 'not_found' }

export async function loadHubWorkCard(oeuvreId: number, withLookups: boolean): Promise<HubWorkCardPayload> {
  const supabase = await createClient()
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { ok: false, error: 'forbidden' }
  const id = Number(oeuvreId)
  if (!Number.isInteger(id) || id <= 0) return { ok: false, error: 'not_found' }
  const [work, themeRes, groupRes, lookups, adminRes] = await Promise.all([
    fetchOeuvreById(id),
    supabase.from('oeuvre_theme').select('theme_id').eq('oeuvre_id', id),
    supabase.from('working_group_work').select('group_id').eq('oeuvre_id', id),
    withLookups ? fetchAtelierShellPostPaint(supabase, { withAddresses: false }) : Promise.resolve(null),
    withLookups ? supabase.rpc('is_admin') : Promise.resolve(null),
  ])
  if (!work) return { ok: false, error: 'not_found' }
  let shared: HubWorkCardLookups | null = null
  if (lookups) {
    // The (empty) address list is not sent.
    shared = {
      contacts: lookups.contacts,
      techniques: lookups.techniques,
      supports: lookups.supports,
      formats: lookups.formats,
      themes: lookups.themes,
      statuses: lookups.statuses,
      groups: lookups.groups,
      presentations: lookups.presentations,
      studioPlaces: lookups.studioPlaces,
      isAdmin: adminRes?.data === true,
    }
  }
  return {
    ok: true,
    work,
    themeIds: (themeRes.data ?? []).map((r) => r.theme_id as number),
    groupIds: (groupRes.data ?? []).map((r) => r.group_id as string),
    lookups: shared,
  }
}
