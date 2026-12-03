'use server'

// « Dans le Journal » on a contact card: the Journal entries linked to this person, read from the graph
// (PLAN step 3): the person's node in `nodes`, then `tblrelations` rows with source_kind 'journal' (state fact or
// proposed) where the person is either end, then the other end's `journal_entry` nodes. Read only, team only,
// user client so the read rule hides what the reader may not see. `proposed` = no fact row for that entry.
// Read through a loose cast (graph tables / journal_graph.sql not live yet).

import { createClient } from '@/lib/supabase/server'
import { canReadContactCard } from '@/lib/contacts/card-read-guard'

/** `day` = the entry's first day; `precision` / `circa` say how it is known (printed with formatDated, lib/dated.ts). */
export type ContactJournalMention = { entryId: number; day: string; precision: string; circa: boolean; snippet: string; photoKey: string | null; proposed: boolean }

type Loose = { from: (t: string) => any }

function snippetOf(body: string): string {
  const s = body.replace(/\s+/g, ' ').trim()
  return s.length > 120 ? `${s.slice(0, 119).trimEnd()}…` : s
}

export async function readContactJournalMentions(
  contactId: number,
): Promise<{ ok: true; items: ContactJournalMention[] } | { error: string }> {
  if (!Number.isInteger(contactId) || contactId <= 0) return { error: 'not_found' }
  const supabase = await createClient()
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'auth' }
  // A private card is admin only: the same check as the card's GET door.
  if ((await canReadContactCard(supabase, contactId)) !== true) return { error: 'not_found' }
  const loose = supabase as unknown as Loose

  const { data: me, error: meErr } = await loose
    .from('nodes')
    .select('node_id')
    .eq('node_type', 'contact')
    .eq('source_pk', String(contactId))
    .maybeSingle()
  if (meErr) return { error: meErr.message }
  if (!me) return { ok: true, items: [] }
  const node: string = me.node_id

  const { data: rels, error: relErr } = await loose
    .from('tblrelations')
    .select('source_uid, target_uid, state, created_at')
    .eq('source_kind', 'journal')
    .in('state', ['fact', 'proposed'])
    .or(`source_uid.eq.${node},target_uid.eq.${node}`)
    .order('created_at', { ascending: false })
    .limit(100)
  if (relErr) return { error: relErr.message }
  type Rel = { source_uid: string; target_uid: string; state: string }
  // other end's node id -> fact? (a fact row wins over a proposed one); Map keeps most-recent-first order
  const otherState = new Map<string, boolean>()
  for (const r of (rels ?? []) as Rel[]) {
    const other = r.source_uid === node ? r.target_uid : r.source_uid
    const fact = r.state === 'fact'
    otherState.set(other, (otherState.get(other) ?? false) || fact)
  }
  if (!otherState.size) return { ok: true, items: [] }

  const { data: nodeRows, error: nodeErr } = await loose
    .from('nodes')
    .select('node_id, source_pk')
    .eq('node_type', 'journal_entry')
    .in('node_id', Array.from(otherState.keys()))
  if (nodeErr) return { error: nodeErr.message }
  const isFact = new Map<number, boolean>()
  const entryIds: number[] = []
  const nodeEntry = new Map<string, number>()
  for (const n of (nodeRows ?? []) as Array<{ node_id: string; source_pk: string }>) nodeEntry.set(n.node_id, Number(n.source_pk))
  for (const [nid, fact] of otherState) {
    const eid = nodeEntry.get(nid)
    if (eid == null || !Number.isFinite(eid)) continue
    if (!isFact.has(eid)) entryIds.push(eid)
    isFact.set(eid, (isFact.get(eid) ?? false) || fact)
  }
  if (!entryIds.length) return { ok: true, items: [] }

  const { data: entries, error: entErr } = await loose
    .from('journal_entry')
    .select('id, event_on, event_precision, event_circa, body, photo_id, hidden_at')
    .in('id', entryIds)
  if (entErr) return { error: entErr.message }

  const { data: fixes, error: fixErr } = await loose
    .from('journal_entry')
    .select('id, corrects_id, body, created_at')
    .in('corrects_id', entryIds)
    .is('hidden_at', null)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
  if (fixErr) return { error: fixErr.message }
  const latestFix = new Map<number, string>()
  for (const f of (fixes ?? []) as Array<{ corrects_id: number; body: string }>) {
    const k = Number(f.corrects_id)
    if (!latestFix.has(k)) latestFix.set(k, f.body)
  }

  type Entry = { id: number; event_on: string; event_precision: string | null; event_circa: boolean | null; body: string | null; photo_id: string | null; hidden_at: string | null }
  const visible = ((entries ?? []) as Entry[]).filter((e) => !e.hidden_at)
  const photoIds = Array.from(new Set(visible.map((e) => e.photo_id).filter((p): p is string => !!p)))
  const photoKey = new Map<string, string>()
  if (photoIds.length) {
    const { data: photos, error: phErr } = await loose
      .from('inspiration_photo')
      .select('id, image_key, hidden_at')
      .in('id', photoIds)
    if (phErr) return { error: phErr.message }
    for (const p of (photos ?? []) as Array<{ id: string; image_key: string | null; hidden_at: string | null }>) {
      if (!p.hidden_at && p.image_key) photoKey.set(p.id, p.image_key)
    }
  }

  const byId = new Map(visible.map((e) => [Number(e.id), e]))
  const items: ContactJournalMention[] = []
  for (const id of entryIds) {
    const e = byId.get(id)
    if (!e) continue
    items.push({
      entryId: id,
      day: String(e.event_on).slice(0, 10),
      precision: e.event_precision ?? 'day',
      circa: !!e.event_circa,
      snippet: snippetOf(latestFix.get(id) ?? e.body ?? ''),
      photoKey: e.photo_id ? (photoKey.get(e.photo_id) ?? null) : null,
      proposed: !isFact.get(id),
    })
  }
  // linked first, then proposed; each group keeps most recent link first
  return { ok: true, items: [...items.filter((i) => !i.proposed), ...items.filter((i) => i.proposed)] }
}
