'use server'

// Posts recorded by hand (FreezeSteps.md step 9, MasterPlan §11): an Instagram post is a line in each work's
// `oeuvre_broadcasts`, written only through the door `record_post` (supabase/sql/record_post.sql — team, all or
// nothing, refuses a work already posted on that platform or the same link twice). Make keeps writing through
// /api/inventory/broadcast/* unchanged. Reads: `oeuvre_broadcasts` RLS is admin-select only, so the work card's
// list is read here with the service client after an `is_team()` check (one work, posted rows only).

import { createClient, createServiceClient } from '@/lib/supabase/server'

export type PostRefusal =
  | 'url_required'
  | 'url_invalid'
  | 'platform_required'
  | 'date_required'
  | 'date_future'
  | 'caption_too_long'
  | 'works_required'
  | 'too_many_works'
  | 'work_missing'
  | 'already_recorded'
  | 'not_team'
  | 'failed'

export type PostTaken = { work: number; url: string | null; sameUrl: boolean }

export type RecordPostResult =
  | { ok: true; ids: string[]; works: number[]; url: string; platform: string; broadcastAt: string }
  | { ok: false; reason: PostRefusal; works?: number[]; taken?: PostTaken[]; message?: string }

export type WorkPost = {
  id: string
  platform: string
  url: string | null
  broadcastAt: string
  caption: string | null
  /** 'manual' when recorded here; null for Make's rows. */
  source: string | null
}

/**
 * One link per post: Instagram share links carry `?igsh=…` (different each time it is shared), so the query and
 * the hash are dropped and the path ends with « / ». Other hosts keep their link as typed (trimmed).
 */
function normalizePostUrl(raw: string): { url: string; platform: string } | null {
  const s = raw.trim()
  if (!s) return null
  const href = /^https?:\/\//i.test(s) ? s : `https://${s}`
  if (!URL.canParse(href)) return null
  const u = new URL(href)
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '')
  if (!host.includes('.')) return null
  const platform = host === 'instagr.am' ? 'instagram' : host.split('.').slice(-2, -1)[0] || host
  if (platform === 'instagram') {
    u.search = ''
    u.hash = ''
    if (!u.pathname.endsWith('/')) u.pathname = `${u.pathname}/`
    u.hostname = 'www.instagram.com'
    u.protocol = 'https:'
  }
  return { url: u.toString(), platform }
}

export async function recordPost(input: {
  url: string
  postedOn: string
  works: number[]
  caption?: string | null
}): Promise<RecordPostResult> {
  const norm = normalizePostUrl(String(input.url ?? ''))
  if (!String(input.url ?? '').trim()) return { ok: false, reason: 'url_required' }
  if (!norm) return { ok: false, reason: 'url_invalid' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.postedOn ?? ''))) return { ok: false, reason: 'date_required' }
  const works = [...new Set((input.works ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))]
  if (!works.length) return { ok: false, reason: 'works_required' }

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('record_post', {
    p_url: norm.url,
    p_platform: norm.platform,
    p_posted_on: input.postedOn,
    p_works: works,
    p_caption: input.caption?.trim() || undefined,
  })
  if (error) {
    if (error.code === '42501' || /team only/i.test(error.message)) return { ok: false, reason: 'not_team' }
    return { ok: false, reason: 'failed', message: error.message }
  }
  const r = (data ?? {}) as {
    ok?: boolean
    reason?: PostRefusal
    ids?: string[]
    works?: number[]
    url?: string
    platform?: string
    broadcast_at?: string
    taken?: Array<{ work: number; url: string | null; same_url: boolean }>
  }
  if (r.ok !== true) {
    return {
      ok: false,
      reason: r.reason ?? 'failed',
      works: r.works,
      taken: r.taken?.map((x) => ({ work: x.work, url: x.url, sameUrl: !!x.same_url })),
    }
  }
  return {
    ok: true,
    ids: r.ids ?? [],
    works: r.works ?? works,
    url: r.url ?? norm.url,
    platform: r.platform ?? norm.platform,
    broadcastAt: r.broadcast_at ?? new Date().toISOString(),
  }
}

/** The work card's « Publications » lines: posted rows of one work, newest first. Team only. */
export async function listWorkPosts(oeuvreId: number): Promise<{ ok: true; posts: WorkPost[] } | { error: string }> {
  const id = Number(oeuvreId)
  if (!Number.isInteger(id) || id <= 0) return { error: 'bad_id' }
  const supabase = await createClient()
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'not_team' }
  const { data, error } = await createServiceClient()
    .from('oeuvre_broadcasts')
    .select('id, platform, external_url, broadcast_at, caption_final, metadata')
    .eq('oeuvre_id', id)
    .eq('status', 'posted')
    .order('broadcast_at', { ascending: false })
    .limit(50)
  if (error) return { error: error.message }
  return {
    ok: true,
    posts: ((data ?? []) as Array<{
      id: string
      platform: string
      external_url: string | null
      broadcast_at: string
      caption_final: string | null
      metadata: unknown
    }>).map((r) => {
      const meta = (r.metadata ?? null) as { source?: unknown } | null
      return {
        id: r.id,
        platform: r.platform,
        url: r.external_url,
        broadcastAt: r.broadcast_at,
        caption: r.caption_final,
        source: typeof meta?.source === 'string' ? meta.source : null,
      }
    }),
  }
}
