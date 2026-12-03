import 'server-only'

import type { createClient } from '@/lib/supabase/server'

type Db = Awaited<ReturnType<typeof createClient>>

/**
 * Who may read a contact card's sections (works, papers, orders, links, timeline, journal…): a private card
 * (`Contact.is_private`, People.md) is admin only, although Contact RLS lets the team read the row itself.
 * A card the caller cannot see at all (RLS) or that does not exist answers false too. Asked with the caller's
 * own RLS client, after its team check. One check for the card's GET door (`/api/open/contact`) and every
 * section action a refused card could still reach, so neither leaks alone. null = the database could not answer
 * (the door then says 500, not « refused »; an action treats it as a refusal).
 */
export async function canReadContactCard(supabase: Db, contactId: number, isAdmin?: boolean): Promise<boolean | null> {
  const [admin, { data, error }] = await Promise.all([
    isAdmin === undefined ? supabase.rpc('is_admin').then((r) => r.data === true) : Promise.resolve(isAdmin),
    supabase.from('Contact').select('ContactID, is_private').eq('ContactID', contactId).maybeSingle(),
  ])
  if (error) return null
  if (!data) return false
  return data.is_private !== true || admin
}
