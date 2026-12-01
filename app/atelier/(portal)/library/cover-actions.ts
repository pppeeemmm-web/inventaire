'use server'

// Book cover reader — the two doors (docs/archive/design/2026-12-01/BookCover.scope.md §4; SQL supabase/sql/ai_job_cover.sql).
//   sendBookCover(formData)  the photo of a cover → the Vault (`covers/<uuid>.avif`, the key MADE HERE, never taken from the browser)
//                            + one `ai_job` kind 'cover' for the studio PC, queued with the user's own client (RLS: team, own
//                            requested_by, waiting, no result, a key that is the job's own covers/<uuid>.avif).
//   readBookCover(jobId)     the asker's own job, read through RLS and shaped (known keys only, capped): what the form fills from.
// The robot proposes; it never writes a book. Pem's Enregistrer saves the fields (and, slice 2, the cover) through `saveBook` /
// `save_reading`. A door says the truth: a failure is an error word, never « ok » (principle 3). No whole-Atelier refresh.

import crypto from 'crypto'
import sharp from 'sharp'
import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { validateWorkImageBuffer } from '@/lib/image-upload'
import { vaultR2Put, vaultR2SoftDelete } from '@/lib/vault-r2-put'
import { shapeCoverReading, type CoverReading } from '@/lib/library/cover-reading'

/** Safety ceiling only: the form shrinks the photo first (a Server Action body is capped at 4.5 MB on Vercel). */
const MAX_BYTES = 12 * 1024 * 1024
/** One person queues at most this many covers at a time (nothing else caps them; the PC closes the stale ones). */
const MAX_WAITING_COVERS = 10

export type CoverSendError = 'auth' | 'too_large' | 'invalid_format' | 'upload' | 'queue'
export type CoverSendResult = { ok: true; jobId: number; key: string } | { error: CoverSendError }

export type CoverRead =
  | { status: 'waiting' | 'running' }
  | { status: 'done'; reading: CoverReading }
  | { status: 'failed'; late: boolean }
  /** No such job for this person (never made, or another person's). */
  | { status: 'gone' }

async function guardTeam() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: isTeam } = await supabase.rpc('is_team')
  return isTeam === true ? { supabase, userId: user.id } : null
}

/** The cover photo of a book → the Vault and the PC's queue. Team only; the team check comes before anything else. */
export async function sendBookCover(formData: FormData): Promise<CoverSendResult> {
  const g = await guardTeam()
  if (!g) return { error: 'auth' }
  const file = formData.get('file')
  if (!(file instanceof File) || file.size === 0) return { error: 'invalid_format' }
  if (file.size > MAX_BYTES) return { error: 'too_large' }

  // The cap: this person's waiting covers (their own, never the admin's view of everyone's).
  const { count, error: capErr } = await g.supabase
    .from('ai_job')
    .select('id', { count: 'exact', head: true })
    .eq('kind', 'cover')
    .eq('status', 'waiting')
    .eq('requested_by', g.userId)
  if (capErr) {
    await logError('book cover: waiting count failed', capErr, { source: 'library.sendBookCover' })
    return { error: 'queue' }
  }
  if ((count ?? 0) >= MAX_WAITING_COVERS) return { error: 'queue' }

  const raw = Buffer.from(await file.arrayBuffer())
  const validated = await validateWorkImageBuffer(raw)
  if ('error' in validated) return { error: 'invalid_format' }

  let avif: Buffer
  try {
    // Upright from its EXIF, long side 1 600, AVIF — one re-encode, at upload.
    avif = await sharp(raw).rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).avif({ quality: 50 }).toBuffer()
  } catch (e) {
    await logError('book cover: encoding failed', e, { source: 'library.sendBookCover' })
    return { error: 'invalid_format' }
  }

  // The key is made here: covers/<uuid>.avif. Nothing of the browser's goes into it.
  const uuid = crypto.randomUUID()
  const key = `covers/${uuid}.avif`
  try {
    // Transient in the file ledger until a book keeps it (slice 2 re-records it as linked to document.cover_key).
    await vaultR2Put(key, avif, 'image/avif', 'book_cover', g.userId, { classification: 'transient', metadata: { job_key: key } })
  } catch (e) {
    await logError('book cover: upload failed', e, { source: 'library.sendBookCover' })
    return { error: 'upload' }
  }

  const { data, error } = await g.supabase
    .from('ai_job')
    .insert({ kind: 'cover', target_id: uuid, payload: { key } })
    .select('id')
    .single()
  if (error || !data) {
    await logError('book cover: queue failed', error, { source: 'library.sendBookCover' })
    // Nothing queued = nothing kept: the photo goes to the bin again.
    await vaultR2SoftDelete(key).catch((e) => logError('book cover: bin after a failed queue', e, { source: 'library.sendBookCover' }))
    return { error: 'queue' }
  }
  return { ok: true, jobId: Number(data.id), key }
}

/** The asker's own cover job. Never another person's (an admin reads every job, so the asker is filtered here too). */
export async function readBookCover(jobId: number): Promise<CoverRead> {
  if (!Number.isInteger(jobId) || jobId <= 0) return { status: 'gone' }
  const g = await guardTeam()
  if (!g) return { status: 'gone' }
  const { data, error } = await g.supabase
    .from('ai_job')
    .select('status, result, error')
    .eq('id', jobId)
    .eq('kind', 'cover')
    .eq('requested_by', g.userId)
    .maybeSingle()
  if (error) {
    await logError('book cover: read failed', error, { source: 'library.readBookCover' })
    return { status: 'gone' }
  }
  if (!data) return { status: 'gone' }
  if (data.status === 'waiting' || data.status === 'running') return { status: data.status }
  if (data.status === 'done') return { status: 'done', reading: shapeCoverReading(data.result) }
  // `result.log` and the payload never leave the server.
  return { status: 'failed', late: data.error === 'trop tard' }
}
