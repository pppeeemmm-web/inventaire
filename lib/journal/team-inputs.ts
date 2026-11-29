import 'server-only'

// Team inputs (design docs/design/2026-11-29/TeamInputs.md, SQL supabase/sql/team_inputs.sql): what a team member put
// in waits for Pem (`journal_entry.review`). Reads only — not Server Actions (principle 6); the decide door is
// `decideTeamInput` (entry-actions). Admin only: a team member gets null / an empty list (RLS would show them only
// their own items anyway). Counts are asked of the database (principle 7).

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { contactListLabel } from '@/lib/contacts/contact-display'
import { latestCorrections } from '@/lib/journal-corrections'
import { plantedFromLink } from '@/lib/ideas/planted'

type Supabase = Awaited<ReturnType<typeof createClient>>
type Loose = { from: (t: string) => any }

export type WaitingCount = { inputs: number; links: number }

export type WaitingLink = {
  linkId: number
  kind: 'oeuvre' | 'concept' | 'contact'
  targetId: string
  title: string | null
  /** An idea the author planted from this moment: confirmed with « Accepter » (decideTeamInput), not on its own. */
  own?: boolean
}

export type WaitingInput = {
  id: number
  createdAt: string
  day: string
  review: 'pending' | 'parked' | 'refused'
  medium: 'note' | 'voice' | 'photo' | 'scan'
  body: string
  author: string
  audioKey: string | null
  imageKey: string | null
  document: { id: string; name: string; storagePath: string | null } | null
  links: WaitingLink[]
}

export type WaitingList = {
  /** Oldest first: what has waited longest comes first. */
  pending: WaitingInput[]
  parked: WaitingInput[]
  refused: WaitingInput[]
  /** Links a team member suggested on an input already in the stream. */
  links: Array<WaitingLink & { entryId: number; day: string; snippet: string; author: string }>
}

async function isAdminCaller(supabase: Supabase): Promise<boolean> {
  const { data } = await supabase.rpc('is_admin')
  return data === true
}

/** The small count of what waits for Pem (overview, phone header). Null for a team member or a failed read. */
export async function readWaitingCount(): Promise<WaitingCount | null> {
  const supabase = await createClient()
  if (!(await isAdminCaller(supabase))) return null
  const loose = supabase as unknown as Loose
  const [inputs, links] = await Promise.all([
    loose.from('journal_entry').select('id', { count: 'exact', head: true }).eq('review', 'pending').is('corrects_id', null).is('hidden_at', null),
    loose
      .from('journal_entry_link')
      .select('id, journal_entry!journal_entry_link_entry_id_fkey!inner(review, hidden_at)', { count: 'exact', head: true })
      .eq('proposed_by', 'team')
      .is('target_entry_id', null)
      .is('validated_at', null)
      .is('rejected_at', null)
      .is('journal_entry.review', null)
      .is('journal_entry.hidden_at', null),
  ])
  if (inputs.error || links.error) {
    await logError('team inputs: waiting count failed', inputs.error ?? links.error, { source: 'journal.readWaitingCount' })
    return null
  }
  return { inputs: inputs.count ?? 0, links: links.count ?? 0 }
}

/** The « À décider » list: waiting, parked and refused inputs, plus suggested links on accepted ones. */
export async function readWaitingInputs(): Promise<WaitingList | { error: string }> {
  const supabase = await createClient()
  if (!(await isAdminCaller(supabase))) return { error: 'admin_only' }
  const loose = supabase as unknown as Loose

  // What waits comes in its own read, oldest first, so a long « Plus tard » / « Refusés » history never pushes a new
  // input out of the list; those two folds read their newest 100.
  const cols = 'id, created_at, event_on, kind, body, review, author_id, voice_note_id, photo_id, document_id, provenance'
  const [waitingRes, decidedRes] = await Promise.all([
    loose.from('journal_entry').select(cols).eq('review', 'pending').is('corrects_id', null).is('hidden_at', null).order('created_at', { ascending: true }).limit(200),
    loose.from('journal_entry').select(cols).in('review', ['parked', 'refused']).is('corrects_id', null).is('hidden_at', null).order('created_at', { ascending: false }).limit(100),
  ])
  const error = waitingRes.error ?? decidedRes.error
  if (error) {
    await logError('team inputs: list failed', error, { source: 'journal.readWaitingInputs' })
    return { error: error.message }
  }
  const roots = [...(waitingRes.data ?? []), ...(decidedRes.data ?? [])]
  type Root = {
    id: number; created_at: string; event_on: string; kind: string; body: string; review: WaitingInput['review']
    author_id: string | null; voice_note_id: string | null; photo_id: string | null; document_id: string | null; provenance: string
  }
  const rows = (roots ?? []) as Root[]
  const ids = rows.map((r) => r.id)

  const [fixRes, linkRes, openLinkRes] = await Promise.all([
    ids.length
      ? loose.from('journal_entry').select('id, corrects_id, body, created_at, hidden_at').in('corrects_id', ids)
      : Promise.resolve({ data: [] }),
    ids.length
      ? loose.from('journal_entry_link').select('id, entry_id, oeuvre_id, concept_id, contact_id, created_at').in('entry_id', ids).eq('proposed_by', 'team').is('target_entry_id', null).is('validated_at', null).is('rejected_at', null)
      : Promise.resolve({ data: [] }),
    loose
      .from('journal_entry_link')
      .select('id, entry_id, oeuvre_id, concept_id, contact_id, journal_entry!journal_entry_link_entry_id_fkey!inner(event_on, body, author_id, review, hidden_at)')
      .eq('proposed_by', 'team')
      // A suite / cite (entry → entry) is not a link to a work, an idea or a person.
      .is('target_entry_id', null)
      .is('validated_at', null)
      .is('rejected_at', null)
      .is('journal_entry.review', null)
      .is('journal_entry.hidden_at', null)
      .order('created_at', { ascending: true })
      .limit(100),
  ])
  type LinkRow = { id: number; entry_id: number; oeuvre_id: number | null; concept_id: string | null; contact_id: number | null; created_at?: string }
  type OpenLinkRow = LinkRow & { journal_entry: { event_on: string; body: string; author_id: string | null } }
  const links = (linkRes.data ?? []) as LinkRow[]
  const openLinks = (openLinkRes.data ?? []) as OpenLinkRow[]
  const allLinks: LinkRow[] = [...links, ...openLinks]

  const workIds = [...new Set(allLinks.map((l) => l.oeuvre_id).filter((x): x is number => x != null))]
  const conceptIds = [...new Set(allLinks.map((l) => l.concept_id).filter((x): x is string => !!x))]
  const contactIds = [...new Set(allLinks.map((l) => l.contact_id).filter((x): x is number => x != null))]
  const photoIds = rows.map((r) => r.photo_id).filter((x): x is string => !!x)
  const voiceIds = rows.map((r) => r.voice_note_id).filter((x): x is string => !!x)
  const docIds = rows.map((r) => r.document_id).filter((x): x is string => !!x)
  const authorIds = [...new Set([...rows.map((r) => r.author_id), ...openLinks.map((l) => l.journal_entry.author_id)].filter((x): x is string => !!x))]

  const [works, concepts, contacts, photos, voices, docs, authors] = await Promise.all([
    workIds.length ? loose.from('Oeuvres').select('OeuvreID, Titre').in('OeuvreID', workIds) : Promise.resolve({ data: [] }),
    conceptIds.length ? loose.from('concept').select('id, titre, created_by, created_at').in('id', conceptIds) : Promise.resolve({ data: [] }),
    contactIds.length ? loose.from('Contact').select('*').in('ContactID', contactIds) : Promise.resolve({ data: [] }),
    photoIds.length ? loose.from('inspiration_photo').select('id, image_key').in('id', photoIds) : Promise.resolve({ data: [] }),
    voiceIds.length ? loose.from('voice_note').select('id, audio_r2_key').in('id', voiceIds) : Promise.resolve({ data: [] }),
    docIds.length ? loose.from('document').select('id, name, storage_path').in('id', docIds) : Promise.resolve({ data: [] }),
    authorIds.length ? loose.from('Contact').select('*').in('auth_user_id', authorIds) : Promise.resolve({ data: [] }),
  ])
  const workTitle = new Map(((works.data ?? []) as Array<{ OeuvreID: number; Titre: string | null }>).map((w) => [w.OeuvreID, w.Titre]))
  const conceptTitle = new Map(((concepts.data ?? []) as Array<{ id: string; titre: string | null }>).map((c) => [c.id, c.titre]))
  const ideaOf = new Map(((concepts.data ?? []) as Array<{ id: string; created_by: string | null; created_at: string }>).map((c) => [c.id, c]))
  const contactName = new Map(
    ((contacts.data ?? []) as Array<Record<string, unknown>>).map((c) => [Number(c.ContactID), contactListLabel(c as Parameters<typeof contactListLabel>[0], { fallback: `#${c.ContactID}` })]),
  )
  const photoKey = new Map(((photos.data ?? []) as Array<{ id: string; image_key: string }>).map((p) => [p.id, p.image_key]))
  const audioKey = new Map(((voices.data ?? []) as Array<{ id: string; audio_r2_key: string | null }>).map((v) => [v.id, v.audio_r2_key]))
  const docOf = new Map(((docs.data ?? []) as Array<{ id: string; name: string | null; storage_path: string | null }>).map((d) => [d.id, d]))
  const authorName = new Map<string, string>()
  for (const c of (authors.data ?? []) as Array<Record<string, unknown>>) {
    if (c.auth_user_id) authorName.set(String(c.auth_user_id), contactListLabel(c as Parameters<typeof contactListLabel>[0], { fallback: '—' }))
  }

  const linkOf = (l: LinkRow): WaitingLink =>
    l.oeuvre_id != null
      ? { linkId: l.id, kind: 'oeuvre', targetId: String(l.oeuvre_id), title: workTitle.get(l.oeuvre_id) ?? null }
      : l.contact_id != null
        ? { linkId: l.id, kind: 'contact', targetId: String(l.contact_id), title: contactName.get(l.contact_id) ?? null }
        : { linkId: l.id, kind: 'concept', targetId: String(l.concept_id), title: conceptTitle.get(String(l.concept_id)) ?? null }

  const fixed = latestCorrections((fixRes.data ?? []) as Array<{ corrects_id: number | null; body: string; created_at: string; hidden_at: string | null }>)
  const items: WaitingInput[] = rows.map((r) => {
    const doc = r.document_id ? docOf.get(r.document_id) : undefined
    return {
      id: r.id,
      createdAt: r.created_at,
      day: r.event_on,
      review: r.review,
      medium: r.photo_id ? 'photo' : r.document_id ? 'scan' : r.voice_note_id ? 'voice' : 'note',
      body: fixed.get(r.id) ?? r.body,
      author: (r.author_id && authorName.get(r.author_id)) || '—',
      audioKey: r.voice_note_id ? audioKey.get(r.voice_note_id) ?? null : null,
      imageKey: r.photo_id ? photoKey.get(r.photo_id) ?? null : null,
      document: doc ? { id: doc.id, name: doc.name ?? '', storagePath: doc.storage_path } : null,
      links: links
        .filter((l) => l.entry_id === r.id)
        .map((l) => ({ ...linkOf(l), ...(l.concept_id && l.created_at && plantedFromLink({ created_at: l.created_at }, ideaOf.get(l.concept_id), r.author_id) ? { own: true } : {}) })),
    }
  })
  return {
    pending: items.filter((i) => i.review === 'pending'),
    parked: items.filter((i) => i.review === 'parked'),
    refused: items.filter((i) => i.review === 'refused'),
    links: openLinks.map((l) => ({
      ...linkOf(l),
      entryId: l.entry_id,
      day: l.journal_entry.event_on,
      snippet: l.journal_entry.body.slice(0, 140),
      author: (l.journal_entry.author_id && authorName.get(l.journal_entry.author_id)) || '—',
    })),
  }
}
