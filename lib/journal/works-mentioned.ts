import type { createClient } from '@/lib/supabase/server'
import { withoutKaizenRefs } from '@/lib/journal/kaizen-ref'

/** The works a text names as `#12` (existing works only), sorted — a Journal line's typed work links (same as Kaizen).
 *  A `#12` inside a web address (…/page#12) is not a work mention (shared links land here, 29/11). */
export async function worksMentioned(
  supabase: Awaited<ReturnType<typeof createClient>>,
  text: string,
): Promise<number[]> {
  const plain = withoutKaizenRefs(text).replace(/(?:https?:\/\/|www\.)\S+/gi, ' ')
  const ids = [...new Set([...plain.matchAll(/#\s?(\d{1,5})/g)].map((m) => Number(m[1])))]
  if (!ids.length) return []
  const { data } = await supabase.from('Oeuvres').select('OeuvreID').in('OeuvreID', ids)
  return (data ?? []).map((r) => r.OeuvreID).sort((a, b) => a - b)
}
