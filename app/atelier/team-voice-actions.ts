'use server'

// Pem's voice card on Aujourd'hui (TODO 24, Pem 2026-11-18: « dots + voice card »). A voice note by an admin
// whose subject holds « #équipe » is shown to the whole team, once, for 21 days. Team members cannot read an
// admin's voice notes under RLS (voice_note_team_select: own or admin), so this one read uses the service client,
// after checking the caller is on the team, and returns only that note's card fields. Read only.

import { createClient, createServiceClient } from '@/lib/supabase/server'
import { bestVoiceText } from '@/lib/voice-note-text'

export type TeamVoiceCard = {
  id: string
  at: string
  author: string
  subject: string | null
  /** The best text: latest correction › PC text › the phone's words (Kaizen #98). */
  transcript: string | null
  /** The first words when they differ (« voir le texte d'origine »). */
  original: string | null
  /** Shown text read by the PC, not checked by a person. */
  machine: boolean
  audioKey: string
}

// With or without the accent (Pem 2026-11-29: a phone keyboard easily drops the é).
const TAGS = ['#équipe', '#equipe']
const TAG_RE = /#[ée]quipe/gi
const DAYS = 21

export async function getTeamVoiceCard(): Promise<TeamVoiceCard | null> {
  const supabase = await createClient()
  const [{ data: auth }, { data: team }] = await Promise.all([supabase.auth.getUser(), supabase.rpc('is_team')])
  if (!auth.user || team !== true) return null

  const svc = createServiceClient()
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString()
  const { data: notes } = await svc
    .from('voice_note')
    .select('id, created_at, subject, transcript, audio_r2_key, user_id')
    .or(TAGS.map((t) => `subject.ilike.%${t}%`).join(','))
    .not('audio_r2_key', 'is', null)
    // Kaizen #43 slice 2: the service key reads past the rules — a voice note its author locked never reaches the card.
    .is('private_by', null)
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(5)
  for (const n of notes ?? []) {
    if (!n.user_id || !n.audio_r2_key) continue
    const { data: author } = await svc
      .from('Contact')
      .select('Prénom, Nom, is_admin')
      .eq('auth_user_id', n.user_id)
      .maybeSingle()
    if (!author?.is_admin) continue
    // One read for the one note chosen: its Journal rows (line, typed fix, PC text) — hidden ones (PC proposals) excluded.
    const { data: lines } = await svc
      .from('journal_entry')
      .select('id, corrects_id, body, created_at, engine, verification')
      .eq('voice_note_id', n.id)
      .is('hidden_at', null)
      // The service key reads past the rules: only what the team may read (not private, not held for Pem's review).
      .eq('visibility', 'team')
      .is('review', null)
    const best = bestVoiceText(n.transcript, lines ?? [])
    const subject = (n.subject ?? '').replace(TAG_RE, '').replace(/\s{2,}/g, ' ').trim()
    return {
      id: n.id,
      at: n.created_at,
      author: [author.Prénom, author.Nom].filter(Boolean).join(' ').trim() || '—',
      subject: subject || null,
      transcript: best?.text.trim() || null,
      original: best?.original?.trim() || null,
      machine: !!best?.machine,
      audioKey: n.audio_r2_key,
    }
  }
  return null
}
