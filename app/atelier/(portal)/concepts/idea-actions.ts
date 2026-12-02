'use server'

// Idées — the doors (design docs/archive/design/2026-11-23/IdeasDesign.md, SQL supabase/sql/ideas_tree.sql, live 2026-11-23).
// The database holds the rules: anyone on the team plants and writes ideas; the stage is moved by the idea's author
// (or an admin); a branch never grows on itself; only an admin deletes, and never while moments or branches point
// to it. These doors pass the request and say a refusal in words (a code the screen translates); none answers « ok »
// when nothing changed. No whole-Atelier refresh (PRINCIPLES 6): the screen reads the idea again.

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { todayCalendarDayInParis } from '@/lib/session-calendar-day'
import { createJournalEntry } from '@/app/atelier/(portal)/journal/entry-actions'
import { momentLinkedToIdea } from '@/lib/ideas/link-check'
import { insertPickedLinks, type PickedLink } from '@/lib/journal/picked-links'
import { r2DeleteObject } from '@/lib/r2-s3-object'

type Err = { error: string }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const STAGES = ['graine', 'pousse', 'mure'] as const

/** Database refusal → a code the screen words (`idea_err_*`). */
function code(e: { message?: string; code?: string } | null): string {
  const m = e?.message ?? ''
  for (const k of ['idea_loop', 'idea_stage_not_allowed', 'idea_author_frozen', 'lab_admin_only', 'not_allowed', 'empty', 'not_found']) if (m.includes(k)) return k
  if (e?.code === '23503') return 'in_use'
  if (e?.code === '42501') return 'not_allowed'
  return 'failed'
}

async function signedIn() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return { supabase, user }
}

/**
 * Plants an idea (graine): from a moment (`fromEntryId`, it stays on its day) or with a new moment written on
 * today (`body`, else the title). One database call: idea + moment + link + label Idée, all or nothing.
 */
export async function plantIdea(input: {
  title: string
  body?: string | null
  fromEntryId?: number | null
  parentId?: string | null
  /** Targets picked with `#` / `@` in the first words: links of the idea's first moment (principle 13). */
  links?: PickedLink[]
}): Promise<{ ok: true; conceptId: string; entryId: number; linkError?: string } | Err> {
  const title = (input.title ?? '').trim()
  if (!title) return { error: 'empty' }
  if (input.parentId && !UUID_RE.test(input.parentId)) return { error: 'not_found' }
  const { supabase, user } = await signedIn()
  if (!user) return { error: 'auth' }
  const { data, error } = await supabase.rpc('idea_plant', {
    p_title: title,
    p_body: input.body?.trim() || undefined,
    p_from_entry: input.fromEntryId ?? undefined,
    p_parent: input.parentId ?? undefined,
  })
  if (error || !data) {
    const c = code(error)
    if (c === 'failed') await logError('idea_plant failed', error, { source: 'ideas.plantIdea' })
    return { error: c }
  }
  const res = data as { concept_id: string; entry_id: number }
  const entryId = Number(res.entry_id)
  const linkError = input.links?.length
    ? entryId > 0
      ? await insertPickedLinks(supabase, entryId, user.id, input.links, 'ideas.plantIdea')
      : 'no_entry'
    : undefined
  return linkError ? { ok: true, conceptId: res.concept_id, entryId, linkError } : { ok: true, conceptId: res.concept_id, entryId }
}

/** Writes a moment into an idea: a Journal entry on today, already linked to the idea. */
export async function writeInIdea(
  conceptId: string,
  body: string,
  dictated = false,
  /** Targets picked with `#` / `@` in the text (principle 13). */
  links?: PickedLink[],
): Promise<{ ok: true; entryId: number; linkError?: string } | Err> {
  if (!UUID_RE.test(conceptId)) return { error: 'not_found' }
  const res = await createJournalEntry({ day: todayCalendarDayInParis(), kind: 'note', body, dictated, conceptIds: [conceptId], links })
  if ('error' in res) return res
  // The entry is on today; say so in words if its link to the idea did not hold.
  if (!(await momentLinkedToIdea(res.id, conceptId))) return { error: 'link_failed' }
  return res.linkError ? { ok: true, entryId: res.id, linkError: res.linkError } : { ok: true, entryId: res.id }
}

async function updateOne(id: string, patch: Record<string, unknown>, what: string): Promise<{ ok: true } | Err> {
  if (!UUID_RE.test(id)) return { error: 'not_found' }
  const { supabase, user } = await signedIn()
  if (!user) return { error: 'auth' }
  const { data, error } = await supabase.from('concept').update(patch).eq('id', id).select('id')
  if (error) {
    const c = code(error)
    if (c === 'failed') await logError(`idea ${what} failed`, error, { source: 'ideas.update', metadata: { id } })
    return { error: c }
  }
  if (!data?.length) return { error: 'not_found' }
  return { ok: true }
}

/** Moves the stage (graine · pousse · mûre). The database refuses it for someone else's idea (unless admin). */
export async function setIdeaStage(id: string, stage: string): Promise<{ ok: true } | Err> {
  if (!STAGES.includes(stage as (typeof STAGES)[number])) return { error: 'failed' }
  return updateOne(id, { maturity: stage }, 'stage')
}

/** Grafts an idea onto another (`parentId`), or makes it a trunk (`null`). A loop is refused by the database. */
export async function setIdeaParent(id: string, parentId: string | null): Promise<{ ok: true } | Err> {
  if (parentId !== null && !UUID_RE.test(parentId)) return { error: 'not_found' }
  if (parentId === id) return { error: 'idea_loop' }
  return updateOne(id, { parent_id: parentId }, 'parent')
}

/** The idea's one living text (its history is kept by the database, `concept_change`). */
export async function saveIdeaText(id: string, text: string): Promise<{ ok: true } | Err> {
  return updateOne(id, { description: text.trim() ? text.slice(0, 50_000) : null }, 'text')
}

export async function renameIdea(id: string, title: string): Promise<{ ok: true } | Err> {
  const t = title.trim().slice(0, 200)
  if (!t) return { error: 'empty' }
  return updateOne(id, { titre: t }, 'title')
}

export type IdeaThemeAnswer = {
  ok: true
  changed: boolean
  /** The pair's state for the caller after the call: a link (`fact`), a proposal waiting for the idea's owner, a refusal. */
  state: 'fact' | 'proposed' | 'refused' | null
  theme: { id: number; name: string }
}

function themeAnswer(data: unknown, themeId: number): IdeaThemeAnswer {
  const res = data as { changed?: boolean; state?: string | null; theme?: { name?: string } } | null
  const state = res?.state === 'fact' || res?.state === 'proposed' || res?.state === 'refused' ? res.state : null
  // Only what changed comes back (principle 6): the screen moves its chip, no whole-desk read.
  return { ok: true, changed: res?.changed === true, state, theme: { id: themeId, name: res?.theme?.name?.trim() || '—' } }
}

/**
 * Links (`on`) or unlinks an idea and a theme: one connection in the graph, written by the database door
 * `idea_theme_link` (supabase/sql/idea_theme_link.sql; scope sheet docs/design/inputs/IdeaThemeLink.scope.md).
 * The idea's owner (Pem, or the team member who wrote it) links and unlinks; anyone else proposes, or withdraws their
 * own proposal (Pem 02/12). `changed: false` = nothing moved — the screen says so, never « ok » (principle 3).
 */
export async function ideaThemeLink(conceptId: string, themeId: number, on: boolean): Promise<IdeaThemeAnswer | Err> {
  if (!UUID_RE.test(conceptId) || !Number.isInteger(themeId) || themeId <= 0) return { error: 'not_found' }
  const { supabase, user } = await signedIn()
  if (!user) return { error: 'auth' }
  // Not in the generated types until `gen:types` runs after the SQL is live.
  const { data, error } = await supabase.rpc('idea_theme_link' as never, { p_concept: conceptId, p_theme: themeId, p_on: on } as never)
  if (error) {
    const c = code(error)
    if (c === 'failed') await logError('idea_theme_link failed', error, { source: 'ideas.ideaThemeLink', metadata: { conceptId, themeId, on } })
    return { error: c }
  }
  return themeAnswer(data, themeId)
}

/**
 * The idea's owner rates a waiting theme proposal, 0–5, one tap (PLAN step 4; supabase/sql/rating.sql): 0 = refused
 * (kept, never proposed again, G4), 1–5 = a link at that weight; the proposer stays its maker (G2). Others: not_allowed.
 * `changed: false` = nothing was waiting (withdrawn or decided meanwhile).
 */
export async function ideaThemeRate(conceptId: string, themeId: number, rating: number): Promise<IdeaThemeAnswer | Err> {
  if (!UUID_RE.test(conceptId) || !Number.isInteger(themeId) || themeId <= 0) return { error: 'not_found' }
  if (!Number.isInteger(rating) || rating < 0 || rating > 5) return { error: 'rating' }
  const { supabase, user } = await signedIn()
  if (!user) return { error: 'auth' }
  const { data, error } = await supabase.rpc('idea_theme_rate' as never, { p_concept: conceptId, p_theme: themeId, p_rating: rating } as never)
  if (error) {
    const c = code(error)
    if (c === 'failed') await logError('idea_theme_rate failed', error, { source: 'ideas.ideaThemeRate', metadata: { conceptId, themeId, rating } })
    return { error: c }
  }
  return themeAnswer(data, themeId)
}

/** Admin only (database rule). Refused while moments or branches point to the idea. */
export async function deleteIdea(id: string): Promise<{ ok: true } | Err> {
  if (!UUID_RE.test(id)) return { error: 'not_found' }
  const { supabase, user } = await signedIn()
  if (!user) return { error: 'auth' }
  const { data, error } = await supabase.from('concept').delete().eq('id', id).select('id, image_note')
  if (error) return { error: code(error) }
  if (!data?.length) return { error: 'not_allowed' }
  // Its sketch (old ideas), as the former deleteConcept did.
  const sketch = (data[0] as { image_note?: string | null }).image_note?.trim()
  if (sketch?.startsWith('concepts/')) {
    try {
      await r2DeleteObject(sketch)
    } catch (e) {
      await logError('idea sketch delete failed', e, { source: 'ideas.deleteIdea', metadata: { id, sketch } })
    }
  }
  return { ok: true }
}
