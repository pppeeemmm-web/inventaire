'use server'

import { isPlaceholderText } from '@/lib/journal/nothing-heard'
import { latestCorrections } from '@/lib/journal-corrections'
import { createClient } from '@/lib/supabase/server'
import { createServiceClient } from '@/lib/supabase/server'
import {
  EMBEDDING_MODEL,
  normalizeSearchQuery,
} from '@/lib/graph/embedding-config'
import {
  cacheQueryVector,
  enqueuePendingQueryEmbedding,
  getCachedQueryVector,
} from '@/lib/graph/query-embedding-cache'
import { resolveOllamaClientUrl } from '@/lib/contact-url-enrich'
import { logError } from '@/lib/error-reporter/server'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import { dbEntityToEntityRow } from '@/lib/graph/entity-rows'
import type { EntityRow } from '@/lib/graph/node-ref'

export type SemanticSearchHit = {
  nodeId: string
  nodeType: string
  label: string
  score: number
  legacyIntId: number | null
  /** journal_entry hits: the entry's day (YYYY-MM-DD), to open it in the Journal. */
  day?: string | null
}

export type SemanticSearchResult =
  | { error: string }
  | { ok: true; hits: SemanticSearchHit[]; unavailable?: boolean; pending?: boolean }

async function guardTeam() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' as const, supabase: null, isAdmin: false }
  const [{ data: isTeam }, { data: isAdmin }] = await Promise.all([supabase.rpc('is_team'), supabase.rpc('is_admin')])
  if (!isTeam) return { error: 'Accès refusé' as const, supabase: null, isAdmin: false }
  return { error: null, supabase, isAdmin: !!isAdmin }
}

function isLocalOllamaReachable(): boolean {
  return Boolean(
    process.env.OLLAMA_ORIGIN?.trim() ||
      process.env.OLLAMA_WEB_URL?.trim() ||
      process.env.OLLAMA_HOST?.trim() ||
      process.env.VERCEL !== '1',
  )
}

async function embedQueryViaOllama(text: string): Promise<number[]> {
  const res = await fetch(`${resolveOllamaClientUrl()}/api/embeddings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: EMBEDDING_MODEL, prompt: text }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) {
    throw new Error(`Ollama ${res.status}`)
  }
  const json = (await res.json()) as { embedding?: number[] }
  if (!Array.isArray(json.embedding)) {
    throw new Error('Invalid Ollama embedding response')
  }
  return json.embedding
}

async function resolveQueryVector(
  svc: ReturnType<typeof createServiceClient>,
  queryNorm: string,
): Promise<{ vector: number[] } | { pending: true } | { unavailable: true }> {
  const cached = await getCachedQueryVector(svc, queryNorm)
  if (cached) return { vector: cached }

  if (isLocalOllamaReachable()) {
    try {
      const vector = await embedQueryViaOllama(queryNorm)
      await cacheQueryVector(svc, queryNorm, vector)
      return { vector }
    } catch {
      // fall through to enqueue
    }
  }

  try {
    await enqueuePendingQueryEmbedding(svc, queryNorm)
    return { pending: true }
  } catch {
    return { unavailable: true }
  }
}

type VectorMatch = { node_id: string; node_type: string; score: number }

/** Nearest nodes by cosine similarity — pgvector `match_nodes` (supabase/sql/semantic_search_pgvector.sql). */
async function vectorSearch(
  svc: ReturnType<typeof createServiceClient>,
  vector: number[],
  limit: number,
): Promise<VectorMatch[]> {
  const { data, error } = await svc.rpc('match_nodes', {
    query_embedding: `[${vector.join(',')}]`,
    match_count: limit,
  })
  if (error) throw new Error(error.message)
  return (data ?? []) as VectorMatch[]
}

async function hydrateSemanticHits(
  svc: ReturnType<typeof createServiceClient>,
  results: VectorMatch[],
  isAdmin: boolean,
  viewer: Awaited<ReturnType<typeof createClient>>,
): Promise<SemanticSearchHit[]> {
  const nodeIds = results.map((r) => r.node_id).filter(Boolean)

  const { data: entities, error: entErr } = await svc
    .from('entity')
    .select('node_id, node_type, source_pk, created_at, display_label, title, is_public, legacy_int_id, legacy_uuid')
    .in('node_id', nodeIds)
  if (entErr) throw new Error(entErr.message)

  const byId = new Map<string, EntityRow>()
  for (const row of entities ?? []) {
    const parsed = dbEntityToEntityRow(row)
    if (parsed) byId.set(parsed.node_id, parsed)
  }

  // « Privé » contacts are not searchable by the team (Pem 2026-11-19; the service client reads them all).
  const hiddenContacts = new Set<string>()
  {
    const contactIds = [...byId.values()]
      .filter((e) => e.node_type === 'contact' && e.legacy_int_id != null)
      .map((e) => e.legacy_int_id as number)
    if (contactIds.length > 0) {
      // Archived people are hidden for everyone; private ones only for non-admins.
      const { data: priv, error: privErr } = await svc.from('Contact').select('ContactID, is_private, archived_at').in('ContactID', contactIds)
      if (privErr) throw new Error(privErr.message)
      for (const row of priv ?? []) {
        if (row.archived_at || (!isAdmin && row.is_private === true)) hiddenContacts.add(String(row.ContactID))
      }
    }
  }
  // Ideas the reader may see, asked with their own rights (team_inputs_ideas.sql: an idea a team member planted shows to
  // the rest of the team once Pem accepts its moment) — the service key above would skip that rule.
  const hiddenIdeas = new Set<string>()
  const ideaIds = [...byId.values()].filter((e) => e.node_type === 'concept' && e.legacy_uuid).map((e) => String(e.legacy_uuid))
  if (!isAdmin && ideaIds.length) {
    const { data: seen } = await viewer.from('concept').select('id').in('id', ideaIds)
    const ok = new Set((seen ?? []).map((c) => String(c.id)))
    for (const id of ideaIds) if (!ok.has(id)) hiddenIdeas.add(id)
  }
  const hidden = (nodeId: string) => {
    const e = byId.get(nodeId)
    if (e?.node_type === 'concept' && e.legacy_uuid && hiddenIdeas.has(String(e.legacy_uuid))) return true
    return e?.node_type === 'contact' && e.legacy_int_id != null && hiddenContacts.has(String(e.legacy_int_id))
  }

  // Journal entries open on their day: read event_on for those hits.
  const journalIds = [...byId.values()]
    .filter((e) => e.node_type === 'journal_entry' && e.legacy_int_id != null)
    .map((e) => e.legacy_int_id as number)
  const dayByEntry = new Map<number, string>()
  // A correction (« Corriger », lib/journal-corrections.ts) is found as its original: one hit per entry,
  // labelled with the latest corrected text; a hidden entry (or a correction of one) is not listed.
  const rootOf = new Map<number, number>()
  const hiddenEntry = new Set<number>()
  const fixedLabel = new Map<number, string>()
  if (journalIds.length > 0) {
    const { data: rows } = await svc.from('journal_entry').select('id, event_on, corrects_id, hidden_at').in('id', journalIds)
    for (const row of rows ?? []) {
      dayByEntry.set(Number(row.id), String(row.event_on))
      rootOf.set(Number(row.id), row.corrects_id != null ? Number(row.corrects_id) : Number(row.id))
      if (row.hidden_at) hiddenEntry.add(Number(row.id))
    }
    const roots = [...new Set(rootOf.values())]
    const [{ data: rootRows }, { data: fixes }, { data: readable }] = await Promise.all([
      // `review` (team_inputs.sql): a team member's input not yet accepted by Pem is found by no one (the service key
      // skips RLS here, so the rule is said again).
      svc.from('journal_entry').select('id, hidden_at, review, document_id, provenance' as 'id, hidden_at').in('id', roots),
      svc.from('journal_entry').select('corrects_id, body, created_at, hidden_at').in('corrects_id', roots),
      // Kaizen #43: a private line is found by its author only — asked with the reader's own rights (the read rule).
      viewer.from('journal_entry').select('id').in('id', roots),
    ])
    const canRead = new Set((readable ?? []).map((r) => Number(r.id)))
    for (const root of roots) if (!canRead.has(root)) hiddenEntry.add(root)
    for (const row of rootRows ?? []) {
      const r = row as { hidden_at: string | null; review?: string | null; document_id?: string | null; provenance?: string | null }
      // A team scan's stand-in entry is found as the scan, not as a note; a scan put in the Journal (provenance 'ai')
      // is found as its note, with its latest correction.
      if (r.hidden_at || r.review || (r.document_id && r.provenance !== 'ai')) hiddenEntry.add(Number(row.id))
    }
    for (const [root, body] of latestCorrections(fixes ?? [])) fixedLabel.set(root, body.replace(/\s+/g, ' ').trim().slice(0, 80))
  }
  const seenRoots = new Set<number>()

  return results
    .filter((r) => !hidden(r.node_id))
    .flatMap((r) => {
      const nodeId = r.node_id
      const ent = byId.get(nodeId)
      let entryId = ent?.legacy_int_id ?? null
      let fixed: string | undefined
      if (ent?.node_type === 'journal_entry' && entryId != null) {
        const root = rootOf.get(entryId) ?? entryId
        if (hiddenEntry.has(entryId) || hiddenEntry.has(root) || seenRoots.has(root)) return []
        seenRoots.add(root)
        entryId = root
        fixed = fixedLabel.get(root)
        // A voice-note placeholder (« rien entendu », « transcription à venir »): not a search hit.
        if (isPlaceholderText(fixed ?? (ent.display_label ?? ent.title ?? ''))) return []
      }
      return [{
        nodeId,
        nodeType: ent?.node_type ?? r.node_type,
        // Most works are untitled — show their number rather than the node uuid.
        label: fixed ?? ent?.display_label ?? ent?.title ?? (ent?.legacy_int_id != null ? `#${ent.legacy_int_id}` : nodeId),
        score: r.score,
        legacyIntId: entryId,
        day: ent?.legacy_int_id != null ? dayByEntry.get(ent.legacy_int_id) ?? null : null,
      }]
    })
    .filter((h) => h.nodeId)
}

export async function searchSemanticAtelier(query: string): Promise<SemanticSearchResult> {
  const { error: authErr, isAdmin, supabase: viewer } = await guardTeam()
  if (authErr || !viewer) return { error: authErr ?? 'auth' }

  const q = normalizeSearchQuery(query)
  if (q.length < 2) return { ok: true, hits: [] }

  try {
    const svc = createServiceClient()
    const resolved = await resolveQueryVector(svc, q)
    if ('pending' in resolved) return { ok: true, hits: [], pending: true }
    if ('unavailable' in resolved) return { ok: true, hits: [], unavailable: true }

    const results = await vectorSearch(svc, resolved.vector, 12)
    if (!results.length) return { ok: true, hits: [] }

    const hits = await hydrateSemanticHits(svc, results, isAdmin, viewer)
    return { ok: true, hits }
  } catch (err) {
    await logError('Semantic search failed', err, { source: 'search.searchSemanticAtelier' })
    return { ok: true, hits: [], unavailable: true }
  }
}

export type InspirationTextHit = { id: string; day: string; caption: string }

/**
 * Inspiration photos whose text contains the words typed (plain text match, no AI): « search through this
 * one field » (Pem 2026-11-21). Team reads through RLS; at most 6, newest day first; opens the Journal day.
 */
export async function searchInspirationText(query: string): Promise<InspirationTextHit[]> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return []
  // PostgREST reads `*` as « anything » in ilike and has no way to mean a real star: drop it.
  const q = String(query ?? '').replace(/\*/g, ' ').trim().slice(0, 80)
  if (q.length < 2) return []
  // `%`, `_` and the backslash are special in ILIKE: match them as typed.
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
  const { data, error } = await supabase
    .from('inspiration_photo')
    .select('id, day, caption')
    .ilike('caption', pattern)
    // A photo removed with its text is hidden (journal_step_b2.sql), never found again by search.
    .is('hidden_at' as never, null)
    .order('day', { ascending: false })
    .limit(12)
  if (error) {
    await logError('Inspiration text search failed', error, { source: 'search.searchInspirationText' })
    return []
  }
  // A team member's photo not yet accepted by Pem (team_inputs.sql) is found by no one: RLS hides it from the other team
  // members, and Pem would open a day where it is not shown.
  const ids = (data ?? []).map((r) => String(r.id))
  const { data: held } = ids.length
    ? await (supabase as unknown as { from: (t: string) => any }).from('journal_entry').select('photo_id').in('photo_id', ids).is('corrects_id', null).not('review', 'is', null)
    : { data: [] }
  const out = new Set(((held ?? []) as Array<{ photo_id: string }>).map((h) => String(h.photo_id)))
  return (data ?? [])
    .filter((r) => !out.has(String(r.id)))
    .slice(0, 6)
    .flatMap((r) => (r.caption ? [{ id: String(r.id), day: String(r.day), caption: r.caption }] : []))
}

export type JournalTextHit = { id: number; day: string; kind: string; text: string }

/**
 * Journal entries whose words contain what was typed (plain text match, no AI, works with the PC off):
 * written notes and voice notes — « find an input again by words » (InputsInterview 2026-11-29 §5). A voice
 * note matches on any of its versions (the phone's live words or the PC transcript) and shows its latest one,
 * like every Journal reader (lib/journal-corrections.ts). Read with the caller's rights: a team member finds
 * what the stream shows them. Hidden entries and placeholders are never listed. At most 6, newest day first.
 */
export async function searchJournalText(query: string): Promise<JournalTextHit[]> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return []
  const q = String(query ?? '').replace(/\*/g, ' ').trim().slice(0, 80)
  if (q.length < 2) return []
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
  const { data: matched, error } = await supabase
    .from('journal_entry')
    .select('id, corrects_id')
    .ilike('body', pattern)
    .is('hidden_at', null)
    .order('event_on', { ascending: false })
    .limit(40)
  if (error) {
    await logError('Journal text search failed', error, { source: 'search.searchJournalText' })
    return []
  }
  const roots = [...new Set((matched ?? []).map((r) => Number(r.corrects_id ?? r.id)))]
  if (!roots.length) return []
  const [{ data: rootRows, error: rootErr }, { data: fixes, error: fixErr }] = await Promise.all([
    // `review` (team_inputs.sql): a team input not yet accepted by Pem is found by no one, as in the other searches
    // (RLS already hides it from the other team members; Pem sees it in the Fil's « À décider »).
    // A team scan's stand-in entry (`document_id`) is found as the scan (searchScanText), never as a note; a scan put in
    // the Journal (provenance 'ai') is found here, as its note, with its latest correction.
    supabase.from('journal_entry').select('id, event_on, kind, body, hidden_at, review, document_id, provenance' as 'id, event_on, kind, body, hidden_at').in('id', roots),
    supabase.from('journal_entry').select('corrects_id, body, created_at, hidden_at').in('corrects_id', roots),
  ])
  if (rootErr || fixErr) {
    await logError('Journal text search failed', rootErr ?? fixErr, { source: 'search.searchJournalText' })
    return []
  }
  const latest = latestCorrections(fixes ?? [])
  return (rootRows ?? [])
    .filter((r) => {
      const x = r as { review?: string | null; document_id?: string | null; provenance?: string | null }
      return !r.hidden_at && !x.review && !(x.document_id && x.provenance !== 'ai')
    })
    .map((r) => ({ id: Number(r.id), day: String(r.event_on), kind: String(r.kind), text: (latest.get(Number(r.id)) ?? r.body ?? '').replace(/\s+/g, ' ').trim() }))
    .filter((h) => h.text && !isPlaceholderText(h.text))
    .sort((a, b) => b.day.localeCompare(a.day) || b.id - a.id)
    .slice(0, 6)
}

export type ScanTextHit = { id: string; day: string; name: string; snippet: string | null }

/**
 * Document scans whose name, or the text the PC read from them, contains the words typed (plain match, no AI) —
 * « find an input again by words: … scan texts » (InputsInterview 2026-11-29 §5). Same reading rule as the scan's
 * card (lib/journal/scans.ts, readScanText): the Vault documents are asked with the caller's rights; the PC's
 * readings (`ai_job`, admin only by RLS) with the service client after the team check. A scan whose text was put in
 * the Journal is found as that note (searchJournalText), never twice. At most 4, newest first; opens its day.
 */
export async function searchScanText(query: string): Promise<ScanTextHit[]> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return []
  const q = String(query ?? '').replace(/\*/g, ' ').trim().slice(0, 80)
  if (q.length < 2) return []
  const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
  const svc = createServiceClient() as unknown as { from: (t: string) => any }
  try {
    // Candidates: by name (own rights), by the PC's text (any reading; the latest one is checked below).
    const [byName, byMarkdown, byText] = await Promise.all([
      supabase.from('document').select('id').eq('kind', 'scan').ilike('name', pattern).limit(20),
      svc.from('ai_job').select('target_id').eq('kind', 'scan').eq('status', 'done').ilike('result->>markdown', pattern).order('done_at', { ascending: false }).limit(40),
      svc.from('ai_job').select('target_id').eq('kind', 'scan').eq('status', 'done').ilike('result->>text', pattern).order('done_at', { ascending: false }).limit(40),
    ])
    const firstErr = byName.error ?? byMarkdown.error ?? byText.error
    if (firstErr) throw firstErr
    const ids = [
      ...new Set(
        [...(byName.data ?? []).map((d: { id: string }) => d.id), ...[...(byMarkdown.data ?? []), ...(byText.data ?? [])].map((j: { target_id: string }) => j.target_id)]
          .filter(Boolean)
          .map(String),
      ),
    ]
    if (!ids.length) return []
    // Only the scans this person's Vault shows them.
    const { data: docs, error: docErr } = await supabase.from('document').select('id, name, created_at').eq('kind', 'scan').in('id', ids)
    if (docErr) throw docErr
    if (!docs?.length) return []
    // A team member's scan waiting for Pem (team_inputs.sql: its entry carries `document_id` and the mark) is found by
    // no one until accepted — the Vault shows the paper to the team, the search does not bring it to the Journal.
    const { data: held, error: heldErr } = await svc
      .from('journal_entry')
      .select('document_id')
      .in('document_id', docs.map((d) => String(d.id)))
      .is('corrects_id', null)
      .not('review', 'is', null)
    if (heldErr) throw heldErr
    const heldDocs = new Set(((held ?? []) as Array<{ document_id: string }>).map((h) => String(h.document_id)))
    // A scan whose entry is shown in the Journal is found as that note (searchJournalText), never twice; once its entry
    // is hidden, its reading is found here again.
    const { data: put, error: putErr } = await svc
      .from('journal_entry')
      .select('document_id')
      .in('document_id', docs.map((d) => String(d.id)))
      .eq('provenance', 'ai')
      .is('corrects_id', null)
      .is('hidden_at', null)
    if (putErr) throw putErr
    const putDocs = new Set(((put ?? []) as Array<{ document_id: string }>).map((p) => String(p.document_id)))
    const { data: jobs, error: jobErr } = await svc
      .from('ai_job')
      .select('target_id, decision, done_at, markdown:result->>markdown, text:result->>text')
      .eq('kind', 'scan')
      .eq('status', 'done')
      .in('target_id', docs.map((d) => String(d.id)))
      .order('done_at', { ascending: true })
      .limit(200)
    if (jobErr) throw jobErr
    const latest = new Map<string, { decision: string | null; text: string }>()
    for (const j of (jobs ?? []) as Array<{ target_id: string; decision: string | null; markdown: string | null; text: string | null }>) {
      latest.set(String(j.target_id), { decision: j.decision, text: (j.markdown?.trim() ? j.markdown : j.text) ?? '' })
    }
    const needle = q.toLowerCase()
    const hits: Array<ScanTextHit & { at: string }> = []
    for (const d of docs) {
      if (heldDocs.has(String(d.id))) continue
      const reading = latest.get(String(d.id))
      const name = String(d.name ?? '').trim()
      // A scan in the Journal: its words are found as that note (searchJournalText); its name still here.
      if (putDocs.has(String(d.id)) && !name.toLowerCase().includes(needle)) continue
      // Markdown marks out, so the snippet reads as plain words (same as the note rows).
      const text = putDocs.has(String(d.id)) ? '' : (reading?.text ?? '').replace(/[#*`|_>]+/g, ' ').replace(/\s+/g, ' ').trim()
      const at = text.toLowerCase().indexOf(needle)
      if (at < 0 && !name.toLowerCase().includes(needle)) continue
      // A few words before the match only, so the word typed still shows on a narrow phone line.
      const snippet = at < 0 ? null : `${at > 12 ? '…' : ''}${text.slice(Math.max(0, at - 12), at + needle.length + 50).trim()}${at + needle.length + 50 < text.length ? '…' : ''}`
      hits.push({ id: String(d.id), day: calendarDayInParisFromIso(String(d.created_at)), name: name || '—', snippet, at: String(d.created_at) })
    }
    return hits
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, 4)
      .map(({ at: _at, ...h }) => h)
  } catch (err) {
    await logError('Scan text search failed', err, { source: 'search.searchScanText' })
    return []
  }
}
