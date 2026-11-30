import 'server-only'

import type { SupabaseClient } from '@supabase/supabase-js'
import { NON_BUSINESS_SPHERES } from './non-business-spheres'

/**
 * ContactIDs of cards whose every sphere is non-business (lib/contacts/non-business-spheres.ts): an « Auteur » card
 * with no other sphere. Business pickers and lists drop them; two small reads, never the whole contact table.
 */
export async function nonBusinessOnlyContactIds(supabase: SupabaseClient<any, any, any>): Promise<Set<number>> {
  const { data: spheres } = await supabase.from('contact_sphere').select('id, key')
  const rows = (spheres ?? []) as { id: number; key: string }[]
  const softIds = rows.filter((s) => NON_BUSINESS_SPHERES.includes(s.key)).map((s) => s.id)
  if (!softIds.length) return new Set()
  const businessIds = rows.filter((s) => !NON_BUSINESS_SPHERES.includes(s.key)).map((s) => s.id)
  const { data: soft } = await supabase.from('contact_tag').select('contact_id').in('sphere_id', softIds).limit(5000)
  const candidates = new Set(((soft ?? []) as { contact_id: number }[]).map((r) => r.contact_id))
  if (!candidates.size || !businessIds.length) return candidates
  const { data: biz } = await supabase.from('contact_tag').select('contact_id').in('sphere_id', businessIds).in('contact_id', [...candidates]).limit(5000)
  for (const r of (biz ?? []) as { contact_id: number }[]) candidates.delete(r.contact_id)
  return candidates
}
