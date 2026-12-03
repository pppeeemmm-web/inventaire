'use server'

import { fetchLockedMedia, type LockedMedia } from '@/lib/locked-media'
import { WAITING_TRANSCRIPT, isPlaceholderText } from '@/lib/journal/nothing-heard'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import crypto from 'crypto'
import { revalidatePath, revalidateTag } from 'next/cache'
import { createClient, createServiceClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { insertPickedLinks, parsePickedLinks } from '@/lib/journal/picked-links'
import { r2PutObject, r2DeleteObject } from '@/lib/r2-s3-object'
import { recordStorageObject } from '@/lib/storage-object-ledger'
import { MAX_VOICE_IMPORT_BYTES } from '@/lib/voice-import-limits'
import {
  VOICE_IMPORT_ISSUED_SOURCE,
  headVoiceObject,
  presignVoicePut,
  voiceBucket,
  voiceImportKey,
} from '@/lib/voice-import-r2'
import type { VoiceNoteRow } from '@/lib/types/database'
import { stampEntryAsTest, testAsked } from '@/lib/journal/test-stamp'
import { ideaGlimpse } from '@/lib/ideas/glimpse'
import { bestVoiceText, type VoiceLineRow } from '@/lib/voice-note-text'

// Voice notes are Journal entries (R1 step 7): nobody picks a kind / project any more. New notes get the
// old defaults; stored values on older notes are kept, never rewritten.
const DEFAULT_KIND = 'memo'
const DEFAULT_BUCKET = 'general'

function voiceNoteTable(supabase: Awaited<ReturnType<typeof createClient>>) {
  return (supabase as { from: (name: string) => ReturnType<Awaited<ReturnType<typeof createClient>>['from']> }).from(
    'voice_note',
  )
}

const MAX_TRANSCRIPT = 100_000
const MAX_AUDIO_BYTES = 20 * 1024 * 1024
/** Below this a recording holds no sound (20/11: a 5-byte file, the recorder's end mark only, saved as a note).
 *  Real notes run ~3–6 KB per second. Same floor on the phone (`MIN_AUDIO_BYTES`, VoiceNoteSheet). */
const MIN_AUDIO_BYTES = 1024
const MAX_FOLLOW_UP_LABEL = 300

function allowedAudioMime(m: string): boolean {
  const x = m.toLowerCase().split(';')[0]?.trim() ?? ''
  return x === 'audio/webm' || x === 'audio/mp4' || x === 'audio/ogg'
}

/** iPhone Voice Memos files (.m4a) arrive as audio/x-m4a or audio/m4a: the same container as audio/mp4. */
function normalizeAudioMime(m: string): string {
  const x = m.toLowerCase().split(';')[0]?.trim() ?? ''
  return x === 'audio/x-m4a' || x === 'audio/m4a' ? 'audio/mp4' : m
}

async function rpcIsAdmin(supabase: Awaited<ReturnType<typeof createClient>>): Promise<boolean> {
  const { data } = await supabase.rpc('is_admin')
  return !!data
}

export type NotesActionErr = { error: string }
export type CreateVoiceNoteResult = { ok: true; id: string; followUpOk?: boolean; linkError?: string; testError?: string }

/** Best text of an audio note beyond its raw phone words: the latest visible Journal row that carries it — Pem's typed
 *  fix or the PC's Whisper text (`journal_entry.voice_note_id`; `voice_batch.py` leaves `voice_note.transcript` empty,
 *  TODO B1). `original` = the first words (the line, else `raw`) when they differ. One read for all the ids. */
export type MachineTranscript = { body: string; engine: string | null; verification: string; original: string | null }

async function machineTranscripts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ids: string[],
  raw?: ReadonlyMap<string, string | null>,
): Promise<Map<string, MachineTranscript>> {
  const out = new Map<string, MachineTranscript>()
  if (ids.length === 0) return out
  const { data, error } = await supabase
    .from('journal_entry')
    .select('id, voice_note_id, corrects_id, body, engine, verification, created_at')
    .in('voice_note_id', ids)
    .is('hidden_at', null)
  if (error) {
    console.error('[machineTranscripts]', error.message)
    return out
  }
  const byNote = new Map<string, VoiceLineRow[]>()
  for (const r of data ?? []) if (r.voice_note_id) byNote.set(r.voice_note_id, [...(byNote.get(r.voice_note_id) ?? []), r as VoiceLineRow])
  for (const [id, rows] of byNote) {
    // « (rien entendu) » / « (transcription à venir) » are placeholders, not transcripts: never shown or copied (helper).
    const best = bestVoiceText(raw?.get(id) ?? null, rows)
    if (best && rows.some((r) => r.body === best.text)) out.set(id, { body: best.text, engine: best.engine, verification: rows.find((r) => r.body === best.text)?.verification ?? 'unverified', original: best.original })
  }
  return out
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const audioExt = (mime: string) => (mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm')

type LooseDb = { from: (t: string) => any }

/** Step 1 of a long imported recording (over the Server Action body cap): a presigned PUT, so the bytes go from the
 *  phone straight to R2. Same key as a small import. The key is issued to this person; `createVoiceNote` (step 2,
 *  field `audio_key`) accepts only a key issued here, checks the object really landed, and writes the row. */
export async function createVoiceImportUrl(input: {
  clientId: string
  mime: string
  size: number
}): Promise<{ ok: true; url: string; key: string; contentType: string; already?: true } | NotesActionErr> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const id = String(input.clientId ?? '').trim().toLowerCase()
  if (!UUID_RE.test(id)) return { error: 'client_id' }
  const mime = normalizeAudioMime(String(input.mime ?? 'audio/webm'))
  if (!allowedAudioMime(mime)) return { error: 'audio_mime' }
  if (!(input.size >= MIN_AUDIO_BYTES)) return { error: 'audio_empty' }
  if (input.size > MAX_VOICE_IMPORT_BYTES) return { error: 'audio_too_large' }
  const key = voiceImportKey(id, audioExt(mime))
  const service = createServiceClient() as unknown as LooseDb
  // Already saved (a resend after a lost answer): never overwrite the saved recording; `createVoiceNote` answers « ok ».
  const { data: saved } = await service.from('voice_note').select('id').eq('id', id).maybeSingle()
  if (saved) return { ok: true, url: '', key, contentType: mime, already: true }
  // Another person's issued key is never reissued.
  const bucket = voiceBucket()
  const { data: held } = await service.from('storage_object_ledger').select('uploaded_by').eq('bucket', bucket).eq('object_key', key).maybeSingle()
  if (held && held.uploaded_by && held.uploaded_by !== user.id) return { error: 'key_taken' }
  const url = await presignVoicePut(key, mime)
  // Written here, not best-effort: without it the upload could not be finalized — no URL then.
  const { error: issueErr } = await service
    .from('storage_object_ledger')
    .upsert(
      { provider: 'r2', bucket, object_key: key, status: 'missing', source: VOICE_IMPORT_ISSUED_SOURCE, classification: 'unidentified', linked_refs: [], uploaded_by: user.id, metadata: { issued: true }, last_seen_at: new Date().toISOString() },
      { onConflict: 'bucket,object_key' },
    )
  if (issueErr) {
    await logError('voice import: upload key not recorded', issueErr, { source: 'notes.createVoiceImportUrl' })
    return { error: 'upload_ledger' }
  }
  return { ok: true, url, key, contentType: mime }
}

export async function createVoiceNote(formData: FormData): Promise<CreateVoiceNoteResult | NotesActionErr> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }

  const kind = DEFAULT_KIND
  const bucket = DEFAULT_BUCKET
  const subjectRaw = (formData.get('subject') as string | null)?.trim() || null
  const transcriptRaw = (formData.get('transcript') as string | null) ?? ''
  const transcript = transcriptRaw.length > MAX_TRANSCRIPT ? transcriptRaw.slice(0, MAX_TRANSCRIPT) : transcriptRaw

  const oeuvreRaw = (formData.get('oeuvre_id') as string | null)?.trim()
  let oeuvre_id: number | null = null
  if (oeuvreRaw) {
    const n = parseInt(oeuvreRaw, 10)
    if (Number.isFinite(n) && n > 0) oeuvre_id = n
  }

  const file = formData.get('audio') as File | null
  let audioBuf: Buffer | null = null
  let audioMime: string | null = null
  if (file && file.size > 0) {
    if (file.size > MAX_AUDIO_BYTES) return { error: 'audio_too_large' }
    if (file.size < MIN_AUDIO_BYTES) return { error: 'audio_empty' }
    audioMime = normalizeAudioMime(file.type || 'audio/webm')
    if (!allowedAudioMime(audioMime)) return { error: 'audio_mime' }
    audioBuf = Buffer.from(await file.arrayBuffer())
  }

  const durationRaw = (formData.get('duration_ms') as string | null)?.trim()
  let duration_ms: number | null = null
  if (durationRaw) {
    const d = parseInt(durationRaw, 10)
    if (Number.isFinite(d) && d >= 0 && d < 24 * 60 * 60 * 1000) duration_ms = d
  }

  // One-time id from the phone (lib/mobile/capture-queue.ts): it becomes the note's id, so a resend after
  // a lost answer finds the note already saved and writes nothing twice.
  const clientIdRaw = String(formData.get('client_id') ?? '').trim()
  const clientId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientIdRaw) ? clientIdRaw.toLowerCase() : null
  if (clientId) {
    const { data: already } = await voiceNoteTable(supabase).select('id').eq('id', clientId).maybeSingle()
    if (already) return { ok: true, id: clientId, followUpOk: true }
  }

  // A long import already in R2 (`createVoiceImportUrl`): accepted only for the key issued to this person, and only
  // when the object really landed within the limits. All or nothing: a refusal leaves no row (and an oversize or
  // wrong-type object is deleted).
  const directKey = String(formData.get('audio_key') ?? '').trim()
  let directMime: string | null = null
  let directSize = 0
  if (directKey) {
    if (!clientId || formData.get('imported') !== '1') return { error: 'audio_key' }
    const service = createServiceClient() as unknown as LooseDb
    const bucket = voiceBucket()
    const { data: issued } = await service.from('storage_object_ledger').select('uploaded_by, source').eq('bucket', bucket).eq('object_key', directKey).maybeSingle()
    const exts = ['m4a', 'ogg', 'webm'] as const
    const keyOk = exts.some((e) => directKey === voiceImportKey(clientId, e))
    if (!keyOk || !issued || issued.uploaded_by !== user.id || issued.source !== VOICE_IMPORT_ISSUED_SOURCE) return { error: 'key_not_issued' }
    const head = await headVoiceObject(directKey)
    if (!head) return { error: 'audio_missing' }
    const headMime = normalizeAudioMime(head.contentType || '')
    const bad = head.size > MAX_VOICE_IMPORT_BYTES ? 'audio_too_large' : head.size < MIN_AUDIO_BYTES ? 'audio_empty' : !allowedAudioMime(headMime) ? 'audio_mime' : null
    if (bad) {
      await r2DeleteObject(directKey).catch(() => {})
      return { error: bad }
    }
    directMime = headMime.toLowerCase().split(';')[0]!.trim()
    directSize = head.size
  }

  // When the recording started (client clock): the note's date/time. Kept only when plausible (last 24 h;
  // 14 days for a note that waited on the phone with no network; any past date for an imported recording
  // (`imported`, below); not ahead of the server by more than 5 min); otherwise the DB default (now).
  const recordedAtRaw = (formData.get('recorded_at') as string | null)?.trim() || null
  // Recorded inside an idea (Idées 🎤): the note and its Journal entry are linked to it.
  const conceptRaw = (formData.get('concept_id') as string | null)?.trim() || ''
  let conceptId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(conceptRaw) ? conceptRaw : null
  let created_at: string | undefined
  // « Importer un enregistrement » (RecorderPause.md, Pem 2026-11-27): a memo recorded earlier keeps its own day.
  const imported = formData.get('imported') === '1' && ((!!file && file.size > 0) || !!directMime)
  if (recordedAtRaw) {
    const ts = new Date(recordedAtRaw).getTime()
    const now = Date.now()
    const back = imported ? 50 * 365 * 24 * 60 * 60_000 : (clientId ? 14 * 24 : 24) * 60 * 60_000
    if (Number.isFinite(ts) && ts <= now + 5 * 60_000 && ts >= now - back) {
      created_at = new Date(ts).toISOString()
    }
  }

  const id = clientId ?? crypto.randomUUID()
  let audio_r2_key: string | null = null

  if (directMime) {
    audioMime = directMime
    audio_r2_key = directKey
    await recordStorageObject({
      bucket: voiceBucket(),
      objectKey: directKey,
      source: 'voice_note',
      classification: 'linked',
      linkedRefs: [{ table: 'voice_note', column: 'audio_r2_key', row_id: id }],
      uploadedBy: user.id,
      contentType: directMime,
      sizeBytes: directSize,
      metadata: { kind, bucket, duration_ms, direct: true },
    })
  } else if (audioBuf && audioMime) {
    const ext = audioMime.includes('mp4') ? 'm4a' : audioMime.includes('ogg') ? 'ogg' : 'webm'
    audio_r2_key = `voice-note/${id}/recording.${ext}`
    try {
      await r2PutObject(audioBuf, audio_r2_key, audioMime, {
        source: 'voice_note',
        classification: 'linked',
        linkedRefs: [{ table: 'voice_note', column: 'audio_r2_key', row_id: id }],
        uploadedBy: user.id,
        metadata: { kind, bucket, duration_ms },
      })
    } catch (e) {
      return { error: String(e) }
    }
  }

  // The idea may have been deleted while the note waited in the phone's queue: keep the recording, drop the idea.
  if (conceptId) {
    const { data: idea } = await supabase.from('concept').select('id').eq('id', conceptId).maybeSingle()
    if (!idea) conceptId = null
  }

  const { error } = await voiceNoteTable(supabase).insert({
    id,
    user_id: user.id,
    kind,
    bucket,
    subject: subjectRaw,
    transcript,
    audio_r2_key,
    audio_mime: audio_r2_key ? audioMime : null,
    duration_ms,
    oeuvre_id,
    ...(conceptId ? { concept_id: conceptId } : {}),
    ...(created_at ? { created_at } : {}),
  })

  // Two sends of the same one-time id at once: the other one saved it (same audio key) — not an error.
  if (error && clientId && error.code === '23505') return { ok: true, id, followUpOk: true }
  if (error) {
    if (audio_r2_key) {
      try {
        const { r2DeleteObject } = await import('@/lib/r2-s3-object')
        await r2DeleteObject(audio_r2_key)
      } catch {
        /* best-effort */
      }
    }
    return { error: error.message }
  }

  // The Journal entry, at once (Pem 2026-11-23): a recording becomes a Journal note the moment it is saved,
  // with the words the phone heard (or a placeholder until the PC transcribes; its transcript then arrives
  // as a correction of this entry). A typed note (no audio) is a typed entry. A failure here keeps the
  // voice note: the PC transcript then creates the entry as before.
  const entryId = await addVoiceNoteEntry(supabase, {
    noteId: id,
    userId: user.id,
    // A typed note with only a subject: the subject is its text (shown on its day, and its picked links have an
    // entry to sit on — flow review 2026-11-29).
    text: transcript.trim() || audio_r2_key ? transcript : (subjectRaw ?? ''),
    hasAudio: !!audio_r2_key,
    createdAt: created_at ?? new Date().toISOString(),
  })
  // Into an idea: the entry becomes a moment of the idea (human link, validated). If the entry could not be
  // written, the note keeps `concept_id` and the idea's desk still reads it through the note.
  if (conceptId && entryId != null) {
    const { error: linkErr } = await supabase
      .from('journal_entry_link')
      .insert({ entry_id: entryId, concept_id: conceptId, created_by: user.id, proposed_by: 'pem', validated_at: new Date().toISOString() })
    if (linkErr) await logError('voice note idea link failed', linkErr, { source: 'notes.createVoiceNote', metadata: { noteId: id, conceptId } })
  }

  const followUpOk = await insertFollowUp(supabase, formData, subjectRaw, id)

  // A typed note (no audio) with `#` / `@` picked in its subject: real links of its Journal entry (principle 13).
  const picked = parsePickedLinks(formData.get('links'))
  const linkError = picked.length
    ? entryId != null
      ? await insertPickedLinks(supabase, entryId, user.id, picked, 'notes.createVoiceNote', { documents: true })
      : 'no_entry'
    : undefined

  // The Test stamp (TestStamp.md): on the note's Journal entry, in the same call (a queued note carries the field too).
  const testError = testAsked(formData.get('test')) ? await stampEntryAsTest(supabase, entryId, user.id, 'notes.createVoiceNote') : undefined

  revalidatePath('/atelier')
  revalidatePath('/hub')
  revalidatePath('/atelier/field-inbox')
  return { ok: true, id, followUpOk, ...(linkError ? { linkError } : {}), ...(testError ? { testError } : {}) }
}

/** The picked links of a voice note's subject, on its Journal entry (the root, not a correction). */
async function linkVoiceNoteEntry(
  supabase: Awaited<ReturnType<typeof createClient>>,
  noteId: string,
  userId: string,
  formData: FormData,
): Promise<string | undefined> {
  const picked = parsePickedLinks(formData.get('links'))
  if (!picked.length) return undefined
  const { data: root, error } = await supabase
    .from('journal_entry')
    .select('id')
    .eq('voice_note_id', noteId)
    .is('corrects_id', null)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle()
  if (error) return error.message
  if (!root) return 'no_entry'
  return insertPickedLinks(supabase, Number(root.id), userId, picked, 'notes.updateVoiceNoteDetails', { documents: true })
}

async function correctVoiceNoteEntry(
  supabase: Awaited<ReturnType<typeof createClient>>,
  noteId: string,
  userId: string,
  text: string,
): Promise<{ ok: true } | { error: string }> {
  const { data: rows, error } = await supabase
    .from('journal_entry')
    .select('id, kind, event_on, event_precision, event_circa, body, corrects_id, created_at, hidden_at')
    .eq('voice_note_id', noteId)
    .order('created_at', { ascending: true })
  if (error) return { error: error.message }
  const root = (rows ?? []).find((r) => r.corrects_id == null)
  if (!root) return { ok: true }
  const latest = [...(rows ?? [])].filter((r) => r.corrects_id === root.id && !r.hidden_at).pop()
  if ((latest?.body ?? root.body).trim() === text) return { ok: true }
  const { error: insErr } = await supabase.from('journal_entry').insert({
    kind: root.kind,
    body: text.slice(0, 20_000),
    event_on: root.event_on,
    event_precision: root.event_precision,
    event_circa: !!root.event_circa,
    author_id: userId,
    provenance: 'typed',
    verification: 'verified',
    corrects_id: root.id,
    voice_note_id: noteId,
    ai_links_at: new Date().toISOString(),
  })
  return insErr ? { error: insErr.message } : { ok: true }
}

/** Engine name of an entry written from the phone's live words (the PC script skips none: it corrects it). */
const PHONE_ENGINE = 'téléphone (mots en direct)'

async function addVoiceNoteEntry(
  supabase: Awaited<ReturnType<typeof createClient>>,
  v: { noteId: string; userId: string; text: string; hasAudio: boolean; createdAt: string },
): Promise<number | null> {
  const words = v.text.trim().slice(0, 20_000)
  if (!words && !v.hasAudio) return null
  const { data, error } = await supabase.from('journal_entry').insert({
    kind: v.hasAudio ? 'voice' : 'note',
    body: words || WAITING_TRANSCRIPT,
    event_on: calendarDayInParisFromIso(v.createdAt),
    event_precision: 'day',
    author_id: v.userId,
    provenance: v.hasAudio ? 'voice' : 'typed',
    verification: v.hasAudio ? 'unverified' : 'verified',
    voice_note_id: v.noteId,
    engine: v.hasAudio ? PHONE_ENGINE : null,
    // No AI link proposals on the waiting placeholder (the embed worker would propose from it once, then never).
    ...(words ? {} : { ai_links_at: new Date().toISOString() }),
  }).select('id').single()
  if (error) await logError('voice note journal entry failed', error, { source: 'notes.createVoiceNote', metadata: { noteId: v.noteId } })
  return data?.id ?? null
}

/**
 * A voice note's date is a Rappel on its Journal line (Pem 01/12: « Ajouter le rappel » makes a reminder; the Pipeline's
 * « suivi » is its own thing). One door, `reminder_add` (private_reminders.sql): it follows the line's lock (R2). A line
 * that already has an open reminder gets the new date through `reminder_set`. Was a `suivi_reminder` row with no project
 * (2026-11-01, before « À faire » existed). Returns `undefined` when the form asks for no date.
 */
async function insertFollowUp(
  supabase: Awaited<ReturnType<typeof createClient>>,
  formData: FormData,
  subject: string | null,
  noteId: string,
): Promise<boolean | undefined> {
  // A DATE: prefer the client's local calendar day (`follow_up_date`), since slicing the UTC instant can land on the
  // wrong day near midnight.
  const followUpDueRaw = (formData.get('follow_up_due') as string | null)?.trim() || null
  const followUpDateRaw = (formData.get('follow_up_date') as string | null)?.trim() || null
  const followUpLabelRaw = (formData.get('follow_up_label') as string | null)?.trim() || null
  let followUpDate: string | null = null
  if (followUpDateRaw && /^\d{4}-\d{2}-\d{2}$/.test(followUpDateRaw)) {
    followUpDate = followUpDateRaw
  } else if (followUpDueRaw) {
    const d = new Date(followUpDueRaw)
    if (Number.isFinite(d.getTime())) followUpDate = d.toISOString().slice(0, 10)
  }
  if (!followUpDate) return undefined
  const label = (followUpLabelRaw || subject || '').slice(0, MAX_FOLLOW_UP_LABEL) || null
  const res = await voiceNoteReminder(supabase, noteId, followUpDate, label)
  if ('error' in res) {
    await logError('voice note reminder failed', new Error(res.error), { source: 'notes.insertFollowUp', metadata: { noteId } })
    return false
  }
  return true
}

/** The Rappel of a voice note: on its Journal line, through the reminder doors (new, or a new date on the open one). */
async function voiceNoteReminder(
  supabase: Awaited<ReturnType<typeof createClient>>,
  noteId: string,
  date: string,
  label: string | null,
): Promise<{ ok: true } | { error: string }> {
  const rpc = supabase.rpc as unknown as (fn: string, a: Record<string, unknown>) => Promise<{ error: { message: string } | null }>
  const { data: line } = await supabase.from('journal_entry').select('id').eq('voice_note_id', noteId).is('corrects_id', null)
    .order('id', { ascending: true }).limit(1).maybeSingle()
  if (!line) return { error: 'no_entry' }
  const { data: open } = await (supabase as unknown as { from: (t: string) => any }).from('studio_task').select('id, for_user_id')
    .eq('kind', 'rappel').eq('journal_entry_id', line.id).is('completed_at', null).maybeSingle()
  if (!open) {
    const { error } = await rpc.call(supabase, 'reminder_add', { p_text: label, p_due: date, p_entry: line.id })
    return error ? { error: error.message } : { ok: true }
  }
  // An open reminder: only its date changes. Its person is named again (null would mean « back to its author »,
  // reminder_set) and its words stay (review 02/12).
  let forContact: number | null = null
  if (open.for_user_id) {
    const { data: c } = await supabase.from('Contact').select('ContactID').eq('auth_user_id', open.for_user_id).limit(1).maybeSingle()
    if (!c) return { error: 'not_team' }
    forContact = c.ContactID
  }
  const { error } = await rpc.call(supabase, 'reminder_set', { p_id: open.id, p_due: date, p_for_contact: forContact })
  return error ? { error: error.message } : { ok: true }
}

/**
 * Details added after the recording was saved (the phone sheet saves the audio first, then
 * asks for a title etc.). Only fields present in the form are written; same owner/admin rule
 * as the transcript edit. Optional follow-up as in `createVoiceNote`.
 */
export async function updateVoiceNoteDetails(
  id: string,
  formData: FormData,
): Promise<{ ok: true; followUpOk?: boolean; linkError?: string } | NotesActionErr> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }

  const { data: row, error: selErr } = await voiceNoteTable(supabase)
    .select('id, user_id')
    .eq('id', id)
    .maybeSingle()
  if (selErr || !row) return { error: 'not_found' }
  const r = row as { id: string; user_id: string }
  const admin = await rpcIsAdmin(supabase)
  if (r.user_id !== user.id && !admin) return { error: 'forbidden' }

  const patch: Record<string, unknown> = {}
  if (formData.has('subject')) patch.subject = (formData.get('subject') as string | null)?.trim() || null
  if (formData.has('transcript')) {
    const tx = (formData.get('transcript') as string | null) ?? ''
    patch.transcript = tx.length > MAX_TRANSCRIPT ? tx.slice(0, MAX_TRANSCRIPT) : tx
  }
  if (formData.has('oeuvre_id')) {
    const raw = (formData.get('oeuvre_id') as string | null)?.trim()
    const n = raw ? parseInt(raw, 10) : NaN
    patch.oeuvre_id = Number.isFinite(n) && n > 0 ? n : null
  }

  if (Object.keys(patch).length > 0) {
    const { error: upErr } = await voiceNoteTable(supabase).update(patch).eq('id', id)
    if (upErr) return { error: upErr.message }
  }
  // Words changed in the sheet after saving: they become the author's correction of the note's Journal entry
  // (append-only; the words first saved stay as its original).
  if (typeof patch.transcript === 'string' && patch.transcript.trim()) {
    const fixed = await correctVoiceNoteEntry(supabase, id, user.id, patch.transcript.trim())
    if ('error' in fixed) await logError('voice note entry correction failed', fixed.error, { source: 'notes.updateVoiceNoteDetails', metadata: { id } })
  }

  const subject = typeof patch.subject === 'string' ? patch.subject : null
  const followUpOk = await insertFollowUp(supabase, formData, subject, id)

  // Works / ideas / people picked with `#` / `@` in the subject: real links of the note's Journal entry (principle 13).
  const linkError = await linkVoiceNoteEntry(supabase, id, user.id, formData)

  revalidatePath('/atelier')
  revalidatePath('/hub')
  return linkError ? { ok: true, followUpOk, linkError } : { ok: true, followUpOk }
}

/**
 * Delete a voice note (Pem 2026-11-18: « cannot delete the test one »). Author or admin.
 * The audio goes to `recycle/` (r2SoftDeleteObject), never a hard delete.
 * - No Journal entry carries it yet: the `voice_note` row is deleted.
 * - A PC transcript entry carries it: the Journal is append-only and `journal_entry.voice_note_id`
 *   restricts the delete (supabase/sql/journal_entry.sql), so an admin hides the entry (as « Masquer »)
 *   and the note row is emptied in place: no audio, no text, no links. The entry's own links stay on
 *   the hidden entry. Since every note has its Journal entry at once (2026-11-23), the author may also
 *   delete their own note while only their own words are on it (no PC transcript, nobody else's
 *   correction); the hide is then done by the server for them. Otherwise a non-admin gets `admin_only`.
 * What the note created earlier (an idea, a constat, a reminder) are records of their own and stay.
 */
export async function deleteVoiceNote(id: string): Promise<{ ok: true } | NotesActionErr> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }

  const { data: row, error: selErr } = await voiceNoteTable(supabase)
    .select('id, user_id, audio_r2_key')
    .eq('id', id)
    .maybeSingle()
  if (selErr || !row) return { error: 'not_found' }
  const r = row as { id: string; user_id: string; audio_r2_key: string | null }
  const admin = await rpcIsAdmin(supabase)
  if (r.user_id !== user.id && !admin) return { error: 'forbidden' }

  const { data: carried, error: entErr } = await supabase
    .from('journal_entry')
    .select('id, hidden_at, author_id, engine')
    .eq('voice_note_id', id)
  if (entErr) return { error: entErr.message }

  if ((carried ?? []).length > 0) {
    const ownWordsOnly = (carried ?? []).every((e) => e.author_id === user.id && !(e.engine ?? '').startsWith('faster-whisper'))
    if (!admin && !ownWordsOnly) return { error: 'admin_only' }
    const open = (carried ?? []).filter((e) => !e.hidden_at).map((e) => e.id)
    if (open.length) {
      // An author is not an admin: the hide (admin-only in the database) is done by the server, after the
      // checks above (own note, own words only).
      const writer = admin ? supabase : createServiceClient()
      const { error: hideErr } = await writer
        .from('journal_entry')
        .update({ hidden_at: new Date().toISOString(), hidden_by: user.id })
        .in('id', open)
      if (hideErr) return { error: hideErr.message }
    }
    const { error: upErr } = await voiceNoteTable(supabase)
      .update({
        audio_r2_key: null,
        audio_mime: null,
        transcript: '',
        subject: null,
        oeuvre_id: null,
        concept_id: null,
        process_id: null,
        condition_report_id: null,
      })
      .eq('id', id)
    if (upErr) return { error: upErr.message }
  } else {
    const { error: delErr } = await voiceNoteTable(supabase).delete().eq('id', id)
    if (delErr) return { error: delErr.message }
  }

  if (r.audio_r2_key) {
    try {
      const { r2SoftDeleteObject } = await import('@/lib/r2-s3-object')
      await r2SoftDeleteObject(r.audio_r2_key)
    } catch (e) {
      // The note is already gone from the screens; the audio stays reachable by key only.
      await logError('Voice note audio recycle failed', e, { source: 'notes.deleteVoiceNote', metadata: { key: r.audio_r2_key } })
    }
  }

  revalidatePath('/atelier')
  revalidatePath('/atelier/journal')
  revalidatePath('/hub')
  return { ok: true }
}

// ── Link a note to a concept / work / pipeline project, or a dated reminder ──
// Journal entry « Relier » (VoiceNoteLinkPanel; ex Notes triage). Link, never copy: the note stays a
// Journal entry. `routed_at` is still set on any link (no list reads it since Notes moved).

export type NoteRouteTargets = {
  /** `glimpse`: what the idea is about (lib/ideas/glimpse.ts), for the row's sub-line; the text itself is not sent. */
  concepts: { id: string; titre: string; statut: string; glimpse?: string | null }[]
  processes: { id: string; nom: string; type: string | null; statut: string | null }[]
}

export async function listNoteRouteTargets(): Promise<NoteRouteTargets | NotesActionErr> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }

  const [c, p] = await Promise.all([
    supabase.from('concept').select('id, titre, statut, description, notes').order('updated_at', { ascending: false }).limit(500),
    supabase
      .from('suivi_process')
      .select('id, nom, type, statut')
      .order('updated_at', { ascending: false })
      .limit(500),
  ])
  if (c.error) return { error: c.error.message }
  if (p.error) return { error: p.error.message }
  // The 500 most recently touched are fetched; they are shown A → Z (dropdowns are alphabetical, Pem 2026-11-23).
  const az = (a: string | null | undefined, b: string | null | undefined) =>
    (a ?? '').localeCompare(b ?? '', 'fr', { sensitivity: 'base', numeric: true })
  return {
    concepts: ((c.data ?? []) as Array<{ id: string; titre: string; statut: string; description: string | null; notes: string | null }>)
      .map((x) => ({ id: x.id, titre: x.titre, statut: x.statut, glimpse: ideaGlimpse(x.description, x.notes) }))
      .sort((x, y) => az(x.titre, y.titre)),
    processes: ((p.data ?? []) as NoteRouteTargets['processes']).sort((x, y) => az(x.nom, y.nom)),
  }
}

export type VoiceNoteRoutePatch = {
  concept_id?: string | null
  /** Creates a concept with this title and links the note to it. */
  new_concept_title?: string
  oeuvre_id?: number | null
  process_id?: string | null
  /** Opt-in dated reminder: a Rappel on the note's Journal line (`reminder_add`), never set by default. */
  reminder?: { date: string; label: string }
  /** Creates a constat on the note's work (transcript as its notes) and links the note to it. */
  new_condition_report?: boolean
  /** null = unlink the constat (the constat itself stays). */
  condition_report_id?: null
  /** true = mark sorted, false = put back in "à trier". Any link also marks it sorted. */
  routed?: boolean
}

export type RouteVoiceNoteResult = {
  ok: true
  row: Pick<VoiceNoteRow, 'id' | 'concept_id' | 'oeuvre_id' | 'process_id' | 'condition_report_id' | 'routed_at'>
  createdConcept?: { id: string; titre: string; statut: string }
}

export async function routeVoiceNote(
  id: string,
  patch: VoiceNoteRoutePatch,
): Promise<RouteVoiceNoteResult | NotesActionErr> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }

  const { data: row, error: selErr } = await voiceNoteTable(supabase)
    .select('id, user_id, subject, transcript, oeuvre_id')
    .eq('id', id)
    .maybeSingle()
  if (selErr || !row) return { error: 'not_found' }
  const r = row as { id: string; user_id: string; subject: string | null; transcript: string | null; oeuvre_id: number | null }
  const admin = await rpcIsAdmin(supabase)
  if (r.user_id !== user.id && !admin) return { error: 'forbidden' }

  const update: Record<string, unknown> = {}
  let createdConcept: RouteVoiceNoteResult['createdConcept']

  const newTitle = patch.new_concept_title?.trim()
  if (newTitle) {
    // The new idea carries the note's text: Pem's edited transcript, else the machine transcript (Pem 2026-11-20).
    // Planted through the one door (Idées design 2026-11-23 §2): the note's Journal entry becomes the idea's first
    // moment and stays on its day; a note no entry carries yet gets a moment on today with its text.
    const tx = (await machineTranscripts(supabase, [r.id])).get(r.id)?.body.trim() || r.transcript?.trim() || null
    const { data: carrier } = await supabase.from('journal_entry').select('id').eq('voice_note_id', r.id).is('corrects_id', null).limit(1).maybeSingle()
    const { data: planted, error: cErr } = await supabase.rpc('idea_plant', {
      p_title: newTitle.slice(0, 200),
      p_body: carrier ? undefined : tx ?? undefined,
      p_from_entry: carrier?.id ?? undefined,
    })
    if (cErr || !planted) return { error: cErr?.message ?? 'concept_insert' }
    createdConcept = { id: (planted as { concept_id: string }).concept_id, titre: newTitle.slice(0, 200), statut: 'idee' }
    update.concept_id = createdConcept.id
  } else if (patch.concept_id !== undefined) {
    update.concept_id = patch.concept_id
    // Routed to an existing idea: its Journal entry becomes a moment of the idea (Idées 2026-11-23), so the idea's
    // Fil and counts show it. A link is never removed (append-only); unlinking only clears the note's own column.
    if (patch.concept_id) {
      const { data: carrier } = await supabase.from('journal_entry').select('id').eq('voice_note_id', r.id).is('corrects_id', null).limit(1).maybeSingle()
      if (carrier) {
        const { data: have } = await supabase.from('journal_entry_link').select('id, validated_at').eq('entry_id', carrier.id).eq('concept_id', patch.concept_id).limit(1).maybeSingle()
        if (!have) {
          const { error: linkErr } = await supabase
            .from('journal_entry_link')
            .insert({ entry_id: carrier.id, concept_id: patch.concept_id, created_by: user.id, proposed_by: 'pem', validated_at: new Date().toISOString() })
          if (linkErr) return { error: linkErr.message }
        }
      }
    }
  }
  if (patch.oeuvre_id !== undefined) update.oeuvre_id = patch.oeuvre_id
  if (patch.process_id !== undefined) update.process_id = patch.process_id
  if (patch.condition_report_id === null) update.condition_report_id = null

  if (patch.new_condition_report) {
    const workId = (update.oeuvre_id as number | null | undefined) ?? r.oeuvre_id
    if (workId == null) return { error: 'no_work' }
    const tx = (await machineTranscripts(supabase, [r.id])).get(r.id)?.body.trim() || r.transcript?.trim()
    const notes = [r.subject?.trim(), tx].filter(Boolean).join('\n\n').slice(0, 20_000) || null
    const { data: rep, error: repErr } = await supabase
      .from('condition_report')
      .insert({ oeuvre_id: workId, author_id: user.id, notes })
      .select('id')
      .single()
    if (repErr || !rep) return { error: repErr?.message ?? 'constat_insert' }
    update.condition_report_id = rep.id
  }

  if (patch.reminder) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(patch.reminder.date)) return { error: 'bad_date' }
    // Pem 01/12: « Ajouter le rappel » on a voice note is a Rappel on the note's Journal line, never a Pipeline « suivi ».
    const rem = await voiceNoteReminder(supabase, r.id, patch.reminder.date, patch.reminder.label.trim().slice(0, MAX_FOLLOW_UP_LABEL) || null)
    if ('error' in rem) return { error: rem.error }
  }

  const linked = Object.values(update).some((v) => v != null) || !!patch.reminder
  if (patch.routed === false) update.routed_at = null
  else if (patch.routed === true || linked) update.routed_at = new Date().toISOString()

  const { data: saved, error: upErr } = await voiceNoteTable(supabase)
    .update(update)
    .eq('id', id)
    .select('id, concept_id, oeuvre_id, process_id, condition_report_id, routed_at')
    .single()
  if (upErr || !saved) return { error: upErr?.message ?? 'update' }

  revalidatePath('/atelier')
  return { ok: true, row: saved as RouteVoiceNoteResult['row'], createdConcept }
}

/** Kaizen #43 slice 2: voice notes routed here that their author locked — « 🔒 Privé · <name> », for Pem (the only
 *  other reader of a voice note before the lock; the database answers nothing to anyone else). */
export async function listLockedVoiceNotes(field: 'concept_id' | 'oeuvre_id' | 'process_id', value: string | number): Promise<LockedMedia[]> {
  if (field === 'process_id') return []
  const supabase = await createClient()
  return fetchLockedMedia(supabase, field === 'oeuvre_id' ? { oeuvre: Number(value), kinds: ['voice'] } : { concept: String(value), kinds: ['voice'] })
}

/** `transcript` = the best text (latest correction › PC text › phone words); `original` = the first words when they differ;
 *  `machine` = shown text read by the PC, not checked (« à vérifier »). */
export type LinkedVoiceNote = Pick<VoiceNoteRow, 'id' | 'created_at' | 'subject' | 'transcript' | 'duration_ms'> & { original?: string | null; machine?: boolean }

/** Notes routed to a concept, a work or a pipeline project (RLS: own notes, or all for admin). */
export async function listLinkedVoiceNotes(
  field: 'concept_id' | 'oeuvre_id' | 'process_id',
  value: string | number,
): Promise<LinkedVoiceNote[]> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return []
  const { data, error } = await voiceNoteTable(supabase)
    .select('id, created_at, subject, transcript, duration_ms')
    .eq(field, value)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) {
    console.error('[listLinkedVoiceNotes]', error.message)
    return []
  }
  const rows = (data ?? []) as LinkedVoiceNote[]
  const machine = await machineTranscripts(supabase, rows.map((r) => r.id), new Map(rows.map((r) => [r.id, r.transcript])))
  return rows.map((r) => {
    const m = machine.get(r.id)
    return m ? { ...r, transcript: m.body, original: m.original, machine: m.verification === 'unverified' } : r
  })
}
