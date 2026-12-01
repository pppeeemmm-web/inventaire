import 'server-only'
// The item a stream colour is about (stream_mark.sql keys: a Journal line, a voice note, a Vault document), named for
// a list: its first words, its day, a link to that day of the Journal. One reader for « À décider » (a team member's
// waiting colour) and Bureau IA (the PC's guesses). Read with the caller's client: what they may not read is « gone ».
import type { createClient } from '@/lib/supabase/server'
import { isPlaceholderText } from '@/lib/journal/nothing-heard'
import { RESEARCH_DAY_COLUMNS, researchDay } from '@/lib/journal/research'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import { streamItemKeyId, type StreamItemKey } from '@/lib/journal/streams'

type Supabase = Awaited<ReturnType<typeof createClient>>
type Loose = { from: (t: string) => any }

export type StreamItemInfo = {
  kind: 'note' | 'voice' | 'scan' | 'research'
  /** Its first words (the latest correction of a line). */
  text: string
  day: string | null
  /** The Journal on that day (desk: the stream opens there; the phone lands on /hub). */
  href: string | null
}

const firstWords = (s: string | null | undefined, n = 120) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}
const hrefOf = (day: string | null) => (day ? `/atelier/journal?day=${day}` : null)

/** Parses a `stream` job's target (`entry:<id>` | `voice:<uuid>` | `document:<uuid>`). */
export function streamKeyOfTarget(target: string | null | undefined): StreamItemKey | null {
  const m = /^(entry|voice|document):(.+)$/.exec(String(target ?? ''))
  if (!m) return null
  if (m[1] === 'entry') return /^\d+$/.test(m[2]) ? { entry: Number(m[2]) } : null
  return /^[0-9a-f-]{36}$/i.test(m[2]) ? (m[1] === 'voice' ? { voice: m[2] } : { document: m[2] }) : null
}

/** The items' names by key id (`streamItemKeyId`); an item missing (deleted, or not the caller's to read) is absent. */
export async function describeStreamItems(supabase: Supabase, keys: StreamItemKey[]): Promise<Map<string, StreamItemInfo>> {
  const out = new Map<string, StreamItemInfo>()
  const loose = supabase as unknown as Loose
  const entries = [...new Set(keys.flatMap((k) => ('entry' in k ? [k.entry] : [])))]
  const voices = [...new Set(keys.flatMap((k) => ('voice' in k ? [k.voice] : [])))]
  const docs = [...new Set(keys.flatMap((k) => ('document' in k ? [k.document] : [])))]
  const [e, fixes, v, vLines, d] = await Promise.all([
    entries.length ? loose.from('journal_entry').select('id, body, event_on').in('id', entries) : Promise.resolve({ data: [] }),
    entries.length ? loose.from('journal_entry').select('corrects_id, body, created_at').in('corrects_id', entries).is('hidden_at', null) : Promise.resolve({ data: [] }),
    voices.length ? loose.from('voice_note').select('id, subject, transcript, created_at').in('id', voices) : Promise.resolve({ data: [] }),
    // A voice note the caller sees through its line only (another member's): named from that line.
    voices.length ? loose.from('journal_entry').select('voice_note_id, body, event_on').in('voice_note_id', voices).is('corrects_id', null) : Promise.resolve({ data: [] }),
    docs.length ? loose.from('document').select(`id, kind, name, doc_date, ${RESEARCH_DAY_COLUMNS}`).in('id', docs) : Promise.resolve({ data: [] }),
  ])
  const latest = new Map<number, { body: string; at: string }>()
  for (const f of (fixes.data ?? []) as Array<{ corrects_id: number; body: string; created_at: string }>) {
    const cur = latest.get(f.corrects_id)
    if (!cur || f.created_at > cur.at) latest.set(f.corrects_id, { body: f.body, at: f.created_at })
  }
  for (const r of (e.data ?? []) as Array<{ id: number; body: string; event_on: string }>) {
    out.set(streamItemKeyId({ entry: r.id }), { kind: 'note', text: firstWords(latest.get(r.id)?.body ?? r.body), day: r.event_on, href: hrefOf(r.event_on) })
  }
  const lineOf = new Map(((vLines.data ?? []) as Array<{ voice_note_id: string; body: string; event_on: string }>).map((l) => [l.voice_note_id, l]))
  for (const r of (v.data ?? []) as Array<{ id: string; subject: string | null; transcript: string | null; created_at: string }>) {
    const line = lineOf.get(r.id)
    const words = [r.subject, line && !isPlaceholderText(line.body) ? line.body : r.transcript].filter((x) => x && !isPlaceholderText(x)).join(' — ')
    const day = line?.event_on ?? calendarDayInParisFromIso(r.created_at)
    out.set(streamItemKeyId({ voice: r.id }), { kind: 'voice', text: firstWords(words), day, href: hrefOf(day) })
  }
  for (const [id, line] of lineOf) {
    const key = streamItemKeyId({ voice: id })
    if (!out.has(key) && !isPlaceholderText(line.body)) out.set(key, { kind: 'voice', text: firstWords(line.body), day: line.event_on, href: hrefOf(line.event_on) })
  }
  for (const r of (d.data ?? []) as Array<{ id: string; kind: string; name: string | null; doc_date: string | null; read_on: string | null; read_on_precision: string | null; read_on_circa: boolean | null; created_at: string }>) {
    const day = r.kind === 'recherche' ? researchDay(r) : calendarDayInParisFromIso(r.created_at)
    out.set(streamItemKeyId({ document: r.id }), { kind: r.kind === 'recherche' ? 'research' : 'scan', text: firstWords(r.name), day, href: hrefOf(day) })
  }
  return out
}
