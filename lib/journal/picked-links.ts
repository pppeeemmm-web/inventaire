import 'server-only'

import { logError } from '@/lib/error-reporter/server'
import type { createClient } from '@/lib/supabase/server'

type Supabase = Awaited<ReturnType<typeof createClient>>

/**
 * A target chosen in the shared `#` / `@` picker (components/journal/LinkPicker.tsx). `name`: an `@word` that matched
 * no contact — no link row, a lookup queued for the studio PC (queueNameLookups below).
 */
export type PickedLink = { kind: 'oeuvre' | 'concept' | 'contact' | 'name' | 'document'; id: number | string }

/** A lookup word as the door `queue_name_lookup` takes it (ai_job_web.sql): 2–80 characters, no space, no `#` / `@`. */
const NAME_RE = /^[^\s#@]{2,80}$/

/** The picker's lookups only (kind `name`), deduplicated; anything malformed is dropped. */
export function nameLookupsOf(links: ReadonlyArray<PickedLink> | null | undefined): string[] {
  const out = new Map<string, string>()
  for (const l of links ?? []) {
    if (l?.kind !== 'name') continue
    const name = String(l.id ?? '').trim()
    if (NAME_RE.test(name) && !out.has(name.toLowerCase())) out.set(name.toLowerCase(), name)
  }
  return [...out.values()].slice(0, 10)
}

/** The picker's real links only (lookups removed), for a door that validates its own link list. */
export function withoutNameLookups<T extends { kind: string }>(links: ReadonlyArray<T> | null | undefined): T[] {
  return (links ?? []).filter((l) => l?.kind !== 'name')
}

/** The words around `@name` in the text (the agent searches the name with them: « Tintoretto at Thyssen Museum Madrid »). */
export function contextAround(text: string, name: string): string {
  const i = text.toLowerCase().indexOf(`@${name.toLowerCase()}`)
  if (i < 0) return name
  const before = text.slice(Math.max(0, i - 140), i)
  const after = text.slice(i + 1 + name.length, i + 1 + name.length + 140)
  const cut = (s: string, fromEnd: boolean) => {
    const words = s.split(/\s+/).filter(Boolean)
    return (fromEnd ? words.slice(-12) : words.slice(0, 12)).join(' ')
  }
  return `${cut(before, true)} ${name} ${cut(after, false)}`.replace(/[#@]/g, '').replace(/\s+/g, ' ').trim().slice(0, 300)
}

/**
 * Queues one studio-PC lookup per `@name` that matched nothing, for the Journal entry that carries the text
 * (queue_name_lookup, supabase/sql/ai_job_web.sql: the author or an admin, the word still written in the entry or one
 * of its corrections; a second save answers the job already there). A word erased since is skipped quietly
 * (`not_in_text`); any other refusal is answered, never a silent « ok » (principle 3).
 */
export async function queueNameLookups(
  supabase: Supabase,
  entryId: number | null | undefined,
  names: ReadonlyArray<string>,
  source: string,
): Promise<string | undefined> {
  if (!names.length || entryId == null || !Number.isInteger(entryId) || entryId <= 0) return undefined
  const { data: texts } = await supabase.from('journal_entry').select('body, voice_note_id, hidden_at, corrects_id').or(`id.eq.${entryId},corrects_id.eq.${entryId}`).limit(20)
  // A hidden correction (discarded) feeds no name proposal (Kaizen #85).
  const bodies = (texts ?? []).filter((r) => r.corrects_id == null || !r.hidden_at).map((r) => String(r.body ?? ''))
  // A voice note's `@` is often typed in its subject (the door reads it there too).
  const noteIds = [...new Set((texts ?? []).map((r) => r.voice_note_id).filter((x): x is string => !!x))]
  if (noteIds.length) {
    const { data: notes } = await supabase.from('voice_note').select('subject').in('id', noteIds)
    for (const n of notes ?? []) if (n.subject) bodies.push(String(n.subject))
  }
  const loose = supabase as unknown as { rpc: (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> }
  let failed: string | undefined
  for (const name of names) {
    const body = bodies.find((b) => b.toLowerCase().includes(`@${name.toLowerCase()}`)) ?? ''
    const { data, error } = await loose.rpc('queue_name_lookup', { p_entry: entryId, p_name: name, p_context: contextAround(body, name) })
    // A database without the door (PGRST202): the text and its links are saved and no lookup is offered — not an
    // error on every save.
    if (error && (error as { code?: string }).code === 'PGRST202') return undefined
    const refused = (data as { refused?: string } | null)?.refused
    if (error || (refused && refused !== 'not_in_text')) {
      // A code the screens turn into words (lib/journal/link-error-text.ts): « lookup:<why>:<name> », never a raw
      // database message — the record itself is saved.
      failed = `lookup:${error ? 'failed' : refused}:${name}`
      await logError('name lookup not queued', error ?? new Error(String(refused)), { source, metadata: { entryId, name } })
    }
  }
  return failed
}

/**
 * Writes the targets picked with `#` / `@` as real links of one Journal entry (principle 13), one row each so a
 * duplicate (23505: already linked) skips only itself. Used by the doors that save typed text: a written note
 * (`createJournalEntry`, and through it ideas, trials, suites), a correction, a planted idea and a voice note's subject
 * (`updateVoiceNoteDetails`, `createVoiceNote`). Its `name` lookups are queued for the studio PC in the same call.
 * Answers the first failure, never a silent « ok » (principle 3).
 * `documents`: a picked Bibliothèque book (`kind: 'document'`) becomes a document link — only the Journal's own writers
 * (a note, a correction, a voice note) pass it; the Todo and idea writers refuse it (`bad_link`).
 */
export async function insertPickedLinks(
  supabase: Supabase,
  entryId: number,
  userId: string,
  links: ReadonlyArray<PickedLink> | null | undefined,
  source: string,
  opts: { documents?: boolean } = {},
): Promise<string | undefined> {
  let linkError: string | undefined
  const picked = new Map<string, Record<string, unknown>>()
  for (const l of links ?? []) {
    const id = String(l?.id ?? '')
    if (l?.kind === 'name') continue
    if (l?.kind === 'oeuvre' && /^\d{1,9}$/.test(id)) picked.set(`o${id}`, { oeuvre_id: Number(id) })
    else if (l?.kind === 'contact' && /^\d{1,9}$/.test(id)) picked.set(`c${id}`, { contact_id: Number(id) })
    else if (l?.kind === 'concept' && /^[0-9a-f-]{36}$/i.test(id)) picked.set(`i${id}`, { concept_id: id })
    else if (l?.kind === 'document' && opts.documents && /^[0-9a-f-]{36}$/i.test(id)) picked.set(`d${id}`, { document_id: id.toLowerCase() })
    else linkError = 'bad_link'
  }
  const now = new Date().toISOString()
  // `contact_id` is not in the generated types until journal_step_b2.sql is live.
  const loose = supabase as unknown as { from: (t: string) => { insert: (r: unknown) => PromiseLike<{ error: { code?: string; message: string } | null }> } }
  for (const target of picked.values()) {
    const { error } = await loose
      .from('journal_entry_link')
      .insert({ entry_id: entryId, ...target, created_by: userId, proposed_by: 'pem', validated_at: now })
    if (error && error.code === '23505' && !('document_id' in target)) {
      // Already a row on this line for that target. The PC may have proposed it, or Pem refused it (journal_name_links.sql,
      // Kaizen #69): Pem's own pick ticks it; a team member is told « déjà proposé — Pem décide ». A link already ticked
      // answers 'nothing' — fine. Before that SQL is live (PGRST202) a duplicate is skipped, as before.
      const rpc = supabase as unknown as { rpc: (f: string, a: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }> }
      const { data, error: tickErr } = await rpc.rpc('journal_accept_proposed_link', { p_entry: entryId, p_contact: null, p_oeuvre: null, p_concept: null, ...prefixed(target) })
      const refused = (data as { refused?: string } | null)?.refused
      if (tickErr && tickErr.code !== 'PGRST202') {
        linkError = tickErr.message
        await logError('journal entry picked link: tick a proposal failed', tickErr, { source, metadata: { entryId } })
      } else if (refused === 'forbidden') {
        // Only a row the PC proposed (or Pem refused) is « déjà proposé »: a link already ticked is fine, said nothing.
        const look = supabase as unknown as { from: (t: string) => { select: (c: string) => { eq: (c: string, v: unknown) => { is: (c: string, v: null) => { in: (c: string, v: string[]) => PromiseLike<{ data: Array<Record<string, unknown>> | null }> } } } } }
        const { data: open } = await look.from('journal_entry_link').select('id, contact_id, oeuvre_id, concept_id').eq('entry_id', entryId).is('validated_at', null).in('proposed_by', ['ai', 'team'])
        const key = Object.entries(target).filter(([k]) => k === 'contact_id' || k === 'oeuvre_id' || k === 'concept_id')
        if ((open ?? []).some((r) => key.every(([k, v]) => r[k] === v))) linkError = 'proposed'
      }
    } else if (error && error.code !== '23505') {
      linkError = error.message
      await logError('journal entry picked link failed', error, { source, metadata: { entryId } })
    }
  }
  return (await queueNameLookups(supabase, entryId, nameLookupsOf(links), source)) ?? linkError
}

/** A picked target as the door's arguments: `contact_id` → `p_contact`, `oeuvre_id` → `p_oeuvre`, `concept_id` → `p_concept`. */
function prefixed(target: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if ('contact_id' in target) out.p_contact = target.contact_id
  if ('oeuvre_id' in target) out.p_oeuvre = target.oeuvre_id
  if ('concept_id' in target) out.p_concept = target.concept_id
  return out
}

/** The picker's links as sent in a FormData field (`links`, JSON); anything else is no links. */
export function parsePickedLinks(raw: FormDataEntryValue | null): PickedLink[] {
  if (typeof raw !== 'string' || !raw.trim()) return []
  try {
    const v = JSON.parse(raw) as unknown
    return Array.isArray(v) ? (v.slice(0, 30) as PickedLink[]) : []
  // eslint-disable-next-line pem-i18n/no-silent-catch -- a field the picker did not write is no links; the text still saves
  } catch {
    return []
  }
}
