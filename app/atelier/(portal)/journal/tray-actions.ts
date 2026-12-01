'use server'

// « Sur ce PC » — which of the tray's photos are already in the Journal (Kaizen #88 / #87). The tray remembers what
// THIS browser sent; a photo put on a day from the phone, from another browser or after IndexedDB was cleared
// stayed on offer. `inspiration_photo.id` is the agent's one-time id (the `client_id` of the door
// `addInspirationPhoto`), so one read answers. A read only: it writes nothing and shows the reader's own rows
// (RLS), so a photo the reader cannot see is simply not reported.

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'

type Err = { error: string }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const CHUNK = 200

/** The ids (of those asked) that are already a Journal photo. Errors: 'auth' | 'db' (logged). */
export async function trayAlreadyInJournal(ids: string[]): Promise<{ ids: string[] } | Err> {
  const asked = [...new Set((Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === 'string' && UUID_RE.test(x)).map((x) => x.toLowerCase()))].slice(0, 2000)
  if (!asked.length) return { ids: [] }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const found: string[] = []
  for (let i = 0; i < asked.length; i += CHUNK) {
    const { data, error } = await supabase.from('inspiration_photo').select('id').in('id', asked.slice(i, i + CHUNK))
    if (error) {
      await logError('tray: inspiration_photo read failed', error, { source: 'journal.tray.already' })
      return { error: 'db' }
    }
    for (const r of data ?? []) found.push(String(r.id).toLowerCase())
  }
  return { ids: found }
}
