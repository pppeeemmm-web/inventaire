'use server'

// Kaizen — ideas and improvements (owner 2026-11-02). Sections: Création, Site web, Business, App (review window);
// NULL section = migrated entry waiting for the owner to confirm its suggested section.
// Entries are ticked done / reopened, never deleted (no DELETE grant or policy).

import crypto, { randomUUID } from 'crypto'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { normalizeImageToAvifPair, validateWorkImageBuffer } from '@/lib/image-upload'
import { r2PutObject, r2SoftDeleteObject } from '@/lib/r2-s3-object'
import { withoutKaizenRefs } from '@/lib/journal/kaizen-ref'
import { parseKaizenContext, parseKaizenSection as parseSection, type KaizenItem, type KaizenScope } from '@/lib/kaizen'

export type KaizenErr = { error: string }

const MAX_TITLE = 300
const MAX_BODY = 20_000
const TITLE_CUT = 160

/**
 * A title is never cut away (Kaizen #45, Pem 2026-11-30: a dictated report is one long line, and everything after
 * 300 characters was lost). Over MAX_TITLE: the title keeps its start, to a word, and the whole text goes first in
 * the body.
 */
function splitTitle(raw: string): { title: string; overflow: string | null } {
  const t = raw.trim()
  if (t.length <= MAX_TITLE) return { title: t, overflow: null }
  // By characters, not UTF-16 units: an emoji is never cut in half.
  const head = Array.from(t).slice(0, TITLE_CUT).join('')
  const space = head.lastIndexOf(' ')
  return { title: `${(space > 80 ? head.slice(0, space) : head).trimEnd()}…`, overflow: t }
}

/** The body as stored: the title's overflow first (if any), then the body; null when both are empty. */
function joinBody(overflow: string | null, body: string | null | undefined): string | null {
  return [overflow, body?.trim()].filter(Boolean).join('\n\n').slice(0, MAX_BODY) || null
}

/** Works mentioned as `#1234` in the text, kept only when the work exists. */
async function worksMentioned(
  supabase: Awaited<ReturnType<typeof createClient>>,
  text: string,
): Promise<number[]> {
  const ids = [...new Set([...withoutKaizenRefs(text).matchAll(/#\s?(\d{1,5})/g)].map((m) => Number(m[1])))]
  if (!ids.length) return []
  const { data } = await supabase.from('Oeuvres').select('OeuvreID').in('OeuvreID', ids)
  return (data ?? []).map((r) => r.OeuvreID).sort((a, b) => a - b)
}

export async function listKaizen(): Promise<
  | { items: KaizenItem[]; names: Record<string, string>; me: string; isAdmin: boolean }
  | KaizenErr
> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }

  const [itemsRes, adminRes] = await Promise.all([
    supabase.from('kaizen_item').select('*').order('created_at', { ascending: false }).limit(2000),
    supabase.rpc('is_admin'),
  ])
  if (itemsRes.error) return { error: itemsRes.error.message }
  const items = (itemsRes.data ?? []) as KaizenItem[]

  const authorIds = [...new Set(items.flatMap((i) => [i.author_id, i.done_by]).filter((x): x is string => !!x))]
  const names: Record<string, string> = {}
  if (authorIds.length) {
    // `select('*')`: the typed select parser rejects the accented `Prénom` column name.
    const { data } = await supabase.from('Contact').select('*').in('auth_user_id', authorIds)
    for (const c of (data ?? []) as { auth_user_id: string | null; Prénom: string | null; Nom: string | null }[]) {
      if (!c.auth_user_id) continue
      names[c.auth_user_id] = [c.Prénom, c.Nom].filter(Boolean).join(' ').trim() || '—'
    }
  }
  return { items, names, me: user.id, isAdmin: adminRes.data === true }
}

export async function createKaizen(input: {
  title: string
  body: string
  section: string
  /** Review window only: page, build, device, pointed element (cleaned; written once). */
  context?: unknown
}): Promise<{ ok: true; item: KaizenItem } | KaizenErr> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }

  const { title, overflow } = splitTitle(input.title)
  if (!title) return { error: 'empty' }
  const body = joinBody(overflow, input.body)
  // « Création » moved to Idées (Pem 2026-11-18): a new entry without a section is Business.
  const section = parseSection(input.section) ?? 'business'
  // A cut title may end in a split `#1234`: links are read from the whole text (in the body) instead.
  const work_ids = await worksMentioned(supabase, overflow ? body ?? '' : `${title} ${body ?? ''}`)
  const context = parseKaizenContext(input.context)

  const { data, error } = await supabase
    .from('kaizen_item')
    // `context` only when the review window sends one: an ordinary add never names the column.
    .insert({ author_id: user.id, title, body, section, work_ids, ...(context ? { context } : {}) })
    .select('*')
    .single()
  if (error || !data) return { error: error?.message ?? 'insert' }
  revalidatePath('/atelier')
  return { ok: true, item: data as KaizenItem }
}

export async function updateKaizen(
  id: number,
  patch: { title?: string; body?: string; section?: string },
): Promise<{ ok: true; item: KaizenItem } | KaizenErr> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }

  const update: Record<string, unknown> = {}
  let overflow: string | null = null
  if (patch.title !== undefined) {
    const split = splitTitle(patch.title)
    if (!split.title) return { error: 'empty' }
    update.title = split.title
    overflow = split.overflow
  }
  if (patch.body !== undefined) update.body = joinBody(null, patch.body)
  if (patch.section !== undefined) {
    const section = parseSection(patch.section)
    if (!section) return { error: 'section' }
    update.section = section
  }
  if (update.title !== undefined || update.body !== undefined) {
    const { data: cur } = await supabase.from('kaizen_item').select('title, body').eq('id', id).maybeSingle()
    // A too-long title moves whole into the body, before the body sent with it or the one already stored.
    if (overflow) update.body = joinBody(overflow, patch.body !== undefined ? patch.body : cur?.body)
    const title = (update.title as string | undefined) ?? cur?.title ?? ''
    const body = (update.body as string | null | undefined) ?? cur?.body ?? ''
    update.work_ids = await worksMentioned(supabase, overflow ? body ?? '' : `${title} ${body ?? ''}`)
  }

  const { data, error } = await supabase.from('kaizen_item').update(update).eq('id', id).select('*').maybeSingle()
  if (error) return { error: error.message }
  // RLS hides the row from the update when the user is neither its author nor admin.
  if (!data) return { error: 'forbidden' }
  revalidatePath('/atelier')
  return { ok: true, item: data as KaizenItem }
}

export async function setKaizenDone(id: number, done: boolean): Promise<{ ok: true; item: KaizenItem } | KaizenErr> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }

  // A review-window report ticked done names the build it is fixed in (this deploy); reopening clears it (trigger).
  const { data: cur } = await supabase.from('kaizen_item').select('section').eq('id', id).maybeSingle()
  const fixedSha = done && cur?.section === 'app' ? (process.env.VERCEL_GIT_COMMIT_SHA ?? null) : undefined
  const { data, error } = await supabase
    .from('kaizen_item')
    .update(
      done
        ? { done_at: new Date().toISOString(), done_by: user.id, ...(fixedSha !== undefined ? { fixed_sha: fixedSha } : {}) }
        : { done_at: null, done_by: null },
    )
    .eq('id', id)
    .select('*')
    .maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'forbidden' }
  revalidatePath('/atelier')
  return { ok: true, item: data as KaizenItem }
}

/**
 * Review window loop (ReviewTool.md): Pem approves a team report (« proposé » → « ouvert »), confirms a fix on its
 * build (« à vérifier » → « confirmé »). The database refuses both to anyone but an admin (kaizen_item_review_guard).
 */
export async function reviewKaizen(id: number, what: 'approve' | 'verify'): Promise<{ ok: true; item: KaizenItem } | KaizenErr> {
  const supabase = await createClient()
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (isAdmin !== true) return { error: 'forbidden' }
  const now = new Date().toISOString()
  let q = supabase.from('kaizen_item').update(what === 'approve' ? { approved_at: now } : { verified_at: now }).eq('id', id)
  q = what === 'approve' ? q.is('approved_at', null) : q.not('done_at', 'is', null).is('verified_at', null)
  const { data, error } = await q.select('*').maybeSingle()
  if (error) return { error: error.message }
  // Nothing changed (already approved / verified, or reopened meanwhile): say so, never « ok ».
  if (!data) return { error: 'unchanged' }
  return { ok: true, item: data as KaizenItem }
}

/** Owner confirms the sections of migrated entries (one or many). */
export async function confirmKaizenSections(
  rows: { id: number; section: string }[],
): Promise<{ ok: true; items: KaizenItem[] } | KaizenErr> {
  const supabase = await createClient()
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (isAdmin !== true) return { error: 'forbidden' }

  const items: KaizenItem[] = []
  for (const r of rows) {
    const section = parseSection(r.section)
    if (!section) return { error: 'section' }
    const { data, error } = await supabase
      .from('kaizen_item')
      .update({ section })
      .eq('id', r.id)
      .select('*')
      .maybeSingle()
    if (error) return { error: error.message }
    if (data) items.push(data as KaizenItem)
  }
  revalidatePath('/atelier')
  return { ok: true, items }
}

// ── Screenshots (owner 2026-11-03) ──────────────────────────────────────────────────────────

const MAX_SHOTS = 6
const MAX_SHOT_BYTES = 12 * 1024 * 1024

/**
 * Adds one screenshot to an entry: normalised to AVIF (2100 px + 400 px thumb) like constat
 * photos, under `kaizen/K_{id}_{rand8}_{hash8}.avif`. Who may add = who may edit (RLS update).
 */
export async function addKaizenScreenshot(id: number, formData: FormData): Promise<{ ok: true; item: KaizenItem } | KaizenErr> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'empty' }
  if (file.size > MAX_SHOT_BYTES) return { error: 'too_large' }

  const { data: cur } = await supabase.from('kaizen_item').select('screenshots').eq('id', id).maybeSingle()
  if (!cur) return { error: 'not_found' }
  const shots = (cur.screenshots ?? []) as string[]
  if (shots.length >= MAX_SHOTS) return { error: 'too_many' }

  const raw = Buffer.from(await file.arrayBuffer())
  const valid = await validateWorkImageBuffer(raw)
  if ('error' in valid) return { error: 'invalid_format' }
  const hash8 = crypto.createHash('sha256').update(raw).digest('hex').slice(0, 8)
  const base = `K_${id}_${randomUUID().slice(0, 8)}_${hash8}`
  const key = `kaizen/${base}.avif`
  try {
    const { mainBuf, thumbBuf } = await normalizeImageToAvifPair(raw, { maxEdge: 2100 })
    await r2PutObject(mainBuf, key, 'image/avif', {
      source: 'kaizen_screenshot',
      classification: 'linked',
      linkedRefs: [{ table: 'kaizen_item', column: 'screenshots', row_id: String(id) }],
      uploadedBy: user.id,
      metadata: { role: 'main', kaizen_id: id },
    })
    await r2PutObject(thumbBuf, `thumbs/kaizen/${base}.avif`, 'image/avif', {
      source: 'kaizen_screenshot_thumb',
      classification: 'linked',
      linkedRefs: [{ table: 'kaizen_item', column: 'screenshots', row_id: String(id) }],
      uploadedBy: user.id,
      metadata: { role: 'thumb', original_key: key },
    })
  } catch (e) {
    await logError('Kaizen screenshot upload failed', e, { source: 'kaizen.addKaizenScreenshot', metadata: { id } })
    return { error: 'upload' }
  }

  const { data, error } = await supabase
    .from('kaizen_item')
    .update({ screenshots: [...shots, key] })
    .eq('id', id)
    .select('*')
    .maybeSingle()
  if (error || !data) {
    // Not allowed to edit this entry (or it failed): don't leave the upload behind.
    await r2SoftDeleteObject(key).catch(() => {})
    await r2SoftDeleteObject(`thumbs/kaizen/${base}.avif`).catch(() => {})
    return { error: error?.message ?? 'forbidden' }
  }
  revalidatePath('/atelier')
  return { ok: true, item: data as KaizenItem }
}

/** Removes one screenshot; the files go to R2 `recycle/` (90 days), never a hard delete. */
export async function removeKaizenScreenshot(id: number, key: string): Promise<{ ok: true; item: KaizenItem } | KaizenErr> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data: cur } = await supabase.from('kaizen_item').select('screenshots').eq('id', id).maybeSingle()
  if (!cur) return { error: 'not_found' }
  const shots = (cur.screenshots ?? []) as string[]
  if (!shots.includes(key)) return { error: 'not_found' }
  const { data, error } = await supabase
    .from('kaizen_item')
    .update({ screenshots: shots.filter((k) => k !== key) })
    .eq('id', id)
    .select('*')
    .maybeSingle()
  if (error) return { error: error.message }
  if (!data) return { error: 'forbidden' }
  if (key.startsWith('kaizen/')) {
    for (const k of [key, `thumbs/${key}`]) {
      try {
        await r2SoftDeleteObject(k)
      } catch (e) {
        await logError('Kaizen screenshot recycle failed', e, { source: 'kaizen.removeKaizenScreenshot', metadata: { key: k } })
      }
    }
  }
  revalidatePath('/atelier')
  return { ok: true, item: data as KaizenItem }
}

// ── Badges (like the Audit count): entries others added since I last opened each scope ──

/** Per scope: count of entries by others newer than my `kaizen_seen`. No row yet = start now (no flood). */
/** `appOpen`: ⚑ App reports not yet verified — the number beside « Opérations & Stratégie » (Pem 2026-11-29). */
export type KaizenBadgeCounts = Record<KaizenScope, number> & { appOpen: number }

export async function kaizenUnseenCounts(): Promise<KaizenBadgeCounts | KaizenErr> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data: seen } = await supabase.from('kaizen_seen').select('scope, seen_at').eq('user_id', user.id)
  const since: Partial<Record<KaizenScope, string>> = {}
  for (const r of seen ?? []) since[r.scope as KaizenScope] = r.seen_at
  const now = new Date().toISOString()
  const missing = (['creation', 'ops'] as const).filter((s) => !since[s])
  if (missing.length) {
    await supabase.from('kaizen_seen').upsert(missing.map((scope) => ({ user_id: user.id, scope, seen_at: now })))
    for (const s of missing) since[s] = now
  }
  const [c, o, a] = await Promise.all([
    supabase
      .from('kaizen_item')
      .select('id', { count: 'exact', head: true })
      .eq('section', 'creation')
      .neq('author_id', user.id)
      .gt('created_at', since.creation!),
    supabase
      .from('kaizen_item')
      .select('id', { count: 'exact', head: true })
      .or('section.is.null,section.neq.creation')
      .neq('author_id', user.id)
      .gt('created_at', since.ops!),
    // Open = not verified, the same rule as the App pill's count (Kaizen.tsx `isClosed`).
    supabase.from('kaizen_item').select('id', { count: 'exact', head: true }).eq('section', 'app').is('verified_at', null),
  ])
  return { creation: c.count ?? 0, ops: o.count ?? 0, appOpen: a.count ?? 0 }
}

/** Opening a scope marks it seen; returns the previous time so the list can flag what is new. */
export async function markKaizenSeen(scope: KaizenScope): Promise<{ previous: string | null } | KaizenErr> {
  if (scope !== 'creation' && scope !== 'ops') return { error: 'scope' }
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data: prev } = await supabase
    .from('kaizen_seen')
    .select('seen_at')
    .eq('user_id', user.id)
    .eq('scope', scope)
    .maybeSingle()
  const { error } = await supabase
    .from('kaizen_seen')
    .upsert({ user_id: user.id, scope, seen_at: new Date().toISOString() })
  if (error) return { error: error.message }
  return { previous: prev?.seen_at ?? null }
}
