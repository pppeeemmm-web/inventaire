import { byWorkYearDesc, type WorkYearFields } from '@/lib/dated'
import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/server'
import {
  buildBroadcastFeedItem,
  normalizeBroadcastPlatform,
  type BroadcastFeedWorkRow,
} from '@/lib/broadcast-eligibility'
import {
  consumeInventoryBroadcastRateSlot,
  inventoryBroadcastRateLimitRetryAfterSec,
} from '@/lib/inventory-broadcast-rate-limit'
import {
  inventoryBroadcastAuthDebug,
  isInventoryBroadcastSecretConfigured,
  validateInventoryBroadcastSecret,
} from '@/lib/inventory-broadcast-secret'

export async function GET(req: NextRequest) {
  if (!isInventoryBroadcastSecretConfigured()) {
    return NextResponse.json({ error: 'Broadcast feed not configured' }, { status: 503 })
  }
  if (!validateInventoryBroadcastSecret(req)) {
    const debug = inventoryBroadcastAuthDebug(req)
    return NextResponse.json(
      { error: 'Unauthorized', ...(debug ? { _debug: debug } : {}) },
      { status: 401 },
    )
  }
  if (!consumeInventoryBroadcastRateSlot(req)) {
    const ra = inventoryBroadcastRateLimitRetryAfterSec()
    return NextResponse.json(
      { error: 'Too many requests' },
      { status: 429, headers: { 'Retry-After': String(ra) } },
    )
  }

  const platform = normalizeBroadcastPlatform(req.nextUrl.searchParams.get('platform'))
  if (!platform) {
    return NextResponse.json(
      { error: 'Missing or invalid platform query (use alphanumeric slug, e.g. instagram)' },
      { status: 400 },
    )
  }

  const sb = createServiceClient()

  // Exclude posted rows always; exclude queued rows only within last 30 min so stuck queues self-recover.
  const queueCutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString()
  const { data: doneRows, error: doneErr } = await sb
    .from('oeuvre_broadcasts')
    .select('oeuvre_id, status, queued_at')
    .eq('platform', platform)

  if (doneErr) {
    console.error('[broadcast-feed] oeuvre_broadcasts', doneErr.message)
    return NextResponse.json({ error: doneErr.message }, { status: 500 })
  }

  const excludeIds = (doneRows ?? [])
    .filter((r: { status?: string | null; queued_at?: string | null }) => {
      if (r.status === 'posted') return true
      if (r.status === 'queued' && r.queued_at && r.queued_at > queueCutoff) return true
      return false
    })
    .map((r: { oeuvre_id: number }) => r.oeuvre_id)

  let q = sb
    .from('Oeuvres')
    .select(
      'OeuvreID, Titre, Année, annee_precision, annee_circa, Hauteur, Largeur, Profondeur, Technique, Support, txtImageNameLink, deleted_at, is_public, broadcast_ready, broadcast_caption_seed',
    )
    .is('deleted_at', null)
    .eq('is_public', true)
    .eq('broadcast_ready', true)
    .not('txtImageNameLink', 'is', null)

  if (excludeIds.length > 0) {
    q = q.not('OeuvreID', 'in', `(${excludeIds.join(',')})`)
  }

  const { data: works, error: wErr } = await q.order('Année', { ascending: false })

  if (wErr) {
    console.error('[broadcast-feed] Oeuvres', wErr.message)
    return NextResponse.json({ error: wErr.message }, { status: 500 })
  }
  // The year a work is dated by (a decade on its last year, « c. » on its year): lib/dated.ts, Pem 2026-11-30.
  if (Array.isArray(works)) (works as WorkYearFields[]).sort(byWorkYearDesc)

  const [{ data: techRows }, { data: supRows }] = await Promise.all([
    sb.from('Technique').select('TechniqueID, Technique'),
    sb.from('Support').select('SupportID, Support'),
  ])

  const techMap: Record<number, string> = {}
  for (const t of techRows ?? []) {
    const row = t as { TechniqueID: number; Technique: string | null }
    if (row.TechniqueID != null && row.Technique) techMap[row.TechniqueID] = row.Technique
  }
  const supMap: Record<number, string> = {}
  for (const s of supRows ?? []) {
    const row = s as { SupportID: number; Support: string | null }
    if (row.SupportID != null && row.Support) supMap[row.SupportID] = row.Support
  }

  const items = ((works ?? []) as BroadcastFeedWorkRow[]).map((row) =>
    buildBroadcastFeedItem(
      row,
      row.Technique != null ? techMap[row.Technique] ?? null : null,
      row.Support != null ? supMap[row.Support] ?? null : null,
    ),
  )

  return NextResponse.json({ platform, count: items.length, items })
}
