'use server'

import { revalidatePath } from 'next/cache'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { thumbUrl } from '@/lib/data'
import { logSystemEvent } from '@/lib/utils/logging'

export type TriageDeckCard =
  | {
      kind: 'broadcast'
      broadcastId: string
      oeuvreId: number
      titre: string | null
      thumb: string | null
      /** The work's image key, for the shared preview (hover / hold). */
      thumbKey: string | null
      platform: string
      queuedAt: string | null
    }
  | {
      kind: 'enquiry'
      id: string
      name: string
      email: string
      message: string
      category: string
      createdAt: string
      /** Sent from a collector kit (TODO 11b): « Kit · <name> », opens the contact card that lists the kit. */
      kit: { name: string; contactId: number | null } | null
    }

async function guardTeam() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' as const, supabase: null, isAdmin: false }
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'forbidden' as const, supabase: null, isAdmin: false }
  const { data: isAdmin } = await supabase.rpc('is_admin')
  return { error: null, supabase, isAdmin: !!isAdmin }
}

export async function listTriageDeck(): Promise<{ cards: TriageDeckCard[] } | { error: string }> {
  const g = await guardTeam()
  if (g.error || !g.supabase) return { error: g.error ?? 'auth' }

  const cards: TriageDeckCard[] = []

  if (g.isAdmin) {
    const sb = createServiceClient()
    const { data: queueRows } = await sb
      .from('oeuvre_broadcasts')
      .select('id, oeuvre_id, platform, queued_at')
      .eq('status', 'queued')
      .order('queued_at', { ascending: false })
      .limit(40)

    const ids = [...new Set((queueRows ?? []).map((r: { oeuvre_id: number }) => r.oeuvre_id))]
    const titreMap = new Map<number, { Titre: string | null; txtImageNameLink: string | null }>()
    if (ids.length) {
      const { data: works } = await sb.from('Oeuvres').select('OeuvreID, Titre, txtImageNameLink').in('OeuvreID', ids)
      for (const w of works ?? []) {
        titreMap.set(w.OeuvreID as number, { Titre: w.Titre as string | null, txtImageNameLink: w.txtImageNameLink as string | null })
      }
    }

    for (const r of queueRows ?? []) {
      const w = titreMap.get(r.oeuvre_id as number)
      cards.push({
        kind: 'broadcast',
        broadcastId: r.id as string,
        oeuvreId: r.oeuvre_id as number,
        titre: w?.Titre ?? null,
        thumb: w?.txtImageNameLink ? thumbUrl(w.txtImageNameLink) : null,
        thumbKey: w?.txtImageNameLink ?? null,
        platform: r.platform as string,
        queuedAt: r.queued_at as string | null,
      })
    }
  }

  const { data: enquiries } = await g.supabase.from('inquiry')
    .select('id, name, email, message, category, created_at, status, private_link_token')
    .eq('status', 'open')
    .order('created_at', { ascending: false })
    .limit(30)

  const kitTokens = [...new Set((enquiries ?? []).map((r) => r.private_link_token).filter((x): x is string => Boolean(x)))]
  const kitByToken = new Map<string, { name: string; contactId: number | null }>()
  if (kitTokens.length) {
    const { data: kits } = await g.supabase.from('private_link').select('token, recipient_name, contact_id').in('token', kitTokens)
    for (const k of kits ?? []) kitByToken.set(k.token, { name: k.recipient_name ?? '—', contactId: k.contact_id })
  }

  for (const row of enquiries ?? []) {
    cards.push({
      kind: 'enquiry',
      id: row.id as string,
      name: row.name as string,
      email: row.email as string,
      message: (row.message as string).slice(0, 500),
      category: row.category as string,
      createdAt: row.created_at as string,
      kit: row.private_link_token ? (kitByToken.get(row.private_link_token) ?? null) : null,
    })
  }

  return { cards }
}

export async function approveBroadcast(broadcastId: string): Promise<{ ok: true } | { error: string }> {
  const g = await guardTeam()
  if (g.error || !g.supabase || !g.isAdmin) return { error: g.error ?? 'forbidden' }

  const sb = createServiceClient()
  const now = new Date().toISOString()
  const { error } = await sb
    .from('oeuvre_broadcasts')
    .update({ status: 'posted', broadcast_at: now })
    .eq('id', broadcastId)
    .eq('status', 'queued')
  if (error) return { error: error.message }

  await logSystemEvent({
    eventType: 'SYSTEM_CONFIG',
    tableName: 'oeuvre_broadcasts',
    rowId: broadcastId,
    metadata: { action: 'triage_approve_broadcast' },
  })
  revalidatePath('/atelier/triage')
  revalidatePath('/atelier')
  return { ok: true }
}

export async function rejectBroadcast(broadcastId: string): Promise<{ ok: true } | { error: string }> {
  const g = await guardTeam()
  if (g.error || !g.supabase || !g.isAdmin) return { error: g.error ?? 'forbidden' }

  const sb = createServiceClient()
  const { error } = await sb.from('oeuvre_broadcasts').delete().eq('id', broadcastId).eq('status', 'queued')
  if (error) return { error: error.message }

  await logSystemEvent({
    eventType: 'SYSTEM_CONFIG',
    tableName: 'oeuvre_broadcasts',
    rowId: broadcastId,
    metadata: { action: 'triage_reject_broadcast' },
  })
  revalidatePath('/atelier/triage')
  return { ok: true }
}

export async function approveEnquiry(inquiryId: string): Promise<{ ok: true } | { error: string }> {
  const g = await guardTeam()
  if (g.error || !g.supabase) return { error: g.error ?? 'auth' }

  const { error } = await g.supabase.from('inquiry')
    .update({ status: 'in_progress' })
    .eq('id', inquiryId)
    .eq('status', 'open')
  if (error) return { error: error.message }

  await logSystemEvent({
    eventType: 'SYSTEM_CONFIG',
    tableName: 'inquiry',
    rowId: inquiryId,
    metadata: { action: 'triage_approve_enquiry' },
  })
  revalidatePath('/atelier/triage')
  return { ok: true }
}

export async function archiveEnquiry(inquiryId: string): Promise<{ ok: true } | { error: string }> {
  const g = await guardTeam()
  if (g.error || !g.supabase) return { error: g.error ?? 'auth' }

  const { error } = await g.supabase.from('inquiry')
    .update({ status: 'closed' })
    .eq('id', inquiryId)
  if (error) return { error: error.message }

  await logSystemEvent({
    eventType: 'SYSTEM_CONFIG',
    tableName: 'inquiry',
    rowId: inquiryId,
    metadata: { action: 'triage_archive_enquiry' },
  })
  revalidatePath('/atelier/triage')
  return { ok: true }
}
