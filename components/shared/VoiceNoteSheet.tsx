'use client'

import { linkErrorText } from '@/lib/journal/link-error-text'
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react'
import { useEscapeClose } from '@/hooks/useEscapeClose'
import { useUnsavedActionGuard } from '@/hooks/useUnsavedActionGuard'
import { useI18n } from '@/lib/i18n/context'
import type { DictKey } from '@/lib/i18n/dictionary'
import { createVoiceImportUrl, createVoiceNote, updateVoiceNoteDetails } from '@/app/atelier/(portal)/notes/actions'
import { MAX_VOICE_IMPORT_BYTES } from '@/lib/voice-import-limits'
import { putToR2 } from '@/lib/voice-import-client'
import { MIN_AUDIO_BYTES, RECOVERY_FLUSH_MS, clearRecovery, findRecoverable, holdRecordingLock, writeRecoveryFlush, type Recoverable, type RecoveryMeta } from '@/lib/voice/recovery-store'
import { formatVoiceDuration } from '@/lib/voice-note-domain'
import { getLiveDictationAvailability, startLiveDictation, startMicRecorder, type RecorderSession } from '@/lib/voice/web-speech'
import { speechTagOf, useDictationLang } from '@/lib/voice/dictation-lang'
import DictationLangToggle from '@/components/shared/DictationLangToggle'
import {
  classifyMicError,
  isAppleMobile,
  markMicGrantedOnce,
  micGrantedBefore,
  queryMicPermission,
  type MicFailure,
} from '@/lib/voice/mic-permission'
import { toast } from '@/lib/ui/toast'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import { enqueueCapture, isNetworkFailure, keepCaptureOnPhone, newCaptureId, outboxHolding } from '@/lib/mobile/capture-queue'
import { TestSwitch, takeTestStamp } from '@/components/journal/TestSwitch'
import { PEM_Z_INDEX } from '@/components/shared/BottomStack'
import { LinkedTextField, useLinkPicker, type LinkPickerHandle } from '@/components/journal/LinkedTextField'

/**
 * Ring B — voice note (Verb 2). Record first (Pem 2026-11-14): opening the sheet starts the
 * recorder at once; Stop saves the audio straight away (date/time = when the recording
 * started); title, kind, work, text and follow-up are optional and added after. Every outcome
 * is shown: live timer + level + bytes while recording, « Saved · 0:42 » with a replay, or a
 * red « Not saved » with Retry while the audio is still held in memory.
 *
 * R2 phone 3 (2026-11-17): live words show while recording when the browser can (Web Speech,
 * same engine as « Dicter »); they are saved with the audio as the note's first text
 * (`voice_note.transcript`). The PC transcript still comes later as its own Journal entry and
 * never touches that text. The kind / project chips are gone (a voice note is a Journal entry, R1
 * step 7); the server still saves the defaults memo · general.
 */

type NextActionKey = 'today' | 'tomorrow' | 'week' | 'waiting' | 'none'
type Phase = 'starting' | 'recording' | 'saving' | 'saved' | 'failed' | 'blocked' | 'text' | 'import' | 'recover'
type StopReason = 'user' | 'hidden' | 'size' | 'closed'

const DRAFT_KEY = 'pem.voice-note.draft.v1'
const NEXT_ACTIONS: NextActionKey[] = ['today', 'tomorrow', 'week', 'waiting', 'none']
/** Encoder target (~240 KB/min of Opus); keeps a long note under the upload cap. */
const AUDIO_BITS_PER_SECOND = 32_000
/** A Server Action body is capped at 4.5 MB on Vercel; stop and save before that. */
const MAX_UPLOAD_BYTES = 4_200_000
/** An imported recording over MAX_UPLOAD_BYTES goes straight to R2 (`createVoiceImportUrl`), up to the door's cap. */
const MAX_IMPORT_BYTES = MAX_VOICE_IMPORT_BYTES
const LEVEL_BARS = 24
/** Per-device switch for live words (on by default); the audio is kept either way. */
const LIVE_WORDS_KEY = 'pem.voice-note.live-words.v1'

/** `fallback`: when this device never chose (the desk passes false: Chrome's live words go to Google). */
function readLiveWordsPref(fallback = true): boolean {
  try {
    const v = window.localStorage.getItem(LIVE_WORDS_KEY)
    return v == null ? fallback : v !== 'off'
  } catch {
    return fallback
  }
}

type Details = {
  subject: string
  oeuvreId: string
  transcript: string
  nextAction: NextActionKey
}

const emptyDetails = (oeuvreId: string): Details => ({
  subject: '',
  oeuvreId,
  transcript: '',
  nextAction: 'none',
})

type Pending = { blob: Blob; mime: string; durationMs: number; recordedAt: Date; transcript: string; clientId: string; imported?: boolean; /** A recovered recording keeps the idea it was made for (undefined: the sheet's own). */ conceptId?: string | null }

/** An imported file's type as the note door takes it (Voice Memos .m4a comes as audio/x-m4a, audio/m4a or no type). */
function importMime(f: File): string | null {
  const ty = (f.type || '').toLowerCase().split(';')[0]!.trim()
  if (ty === 'audio/mp4' || ty === 'audio/x-m4a' || ty === 'audio/m4a' || (!ty && /\.m4a$/i.test(f.name))) return 'audio/mp4'
  if (ty === 'audio/webm' || ty === 'audio/ogg') return ty
  return null
}

/** Local calendar day (YYYY-MM-DD) of a timestamp. */
function dayOf(ms: number): string {
  const d = new Date(ms)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
type SavedNote = { id: string; durationMs: number | null; recordedAt: Date }

function nextActionLabelKey(k: NextActionKey): DictKey {
  switch (k) {
    case 'today':
      return 'voice_next_action_today'
    case 'tomorrow':
      return 'voice_next_action_tomorrow'
    case 'week':
      return 'voice_next_action_week'
    case 'waiting':
      return 'voice_next_action_waiting'
    case 'none':
      return 'voice_next_action_none'
  }
}

function dueForNextAction(k: NextActionKey): string | null {
  const d = new Date()
  if (k === 'none') return null
  if (k === 'today') d.setHours(d.getHours() + 2)
  if (k === 'tomorrow') {
    d.setDate(d.getDate() + 1)
    d.setHours(9, 0, 0, 0)
  }
  if (k === 'week' || k === 'waiting') {
    d.setDate(d.getDate() + 7)
    d.setHours(9, 0, 0, 0)
  }
  return d.toISOString()
}

/** Local calendar day `YYYY-MM-DD` (reminders are stored as a DATE, not an instant). */
function localDateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function micFailureKey(f: MicFailure): DictKey {
  switch (f) {
    case 'denied':
      return isAppleMobile() ? 'vc_mic_denied_ios' : 'vc_mic_denied_other'
    case 'no-device':
      return 'vc_mic_no_device'
    case 'busy':
      return 'vc_mic_busy'
    case 'insecure':
      return 'vc_mic_insecure'
    case 'unsupported':
      return 'vc_mic_unsupported'
    case 'other':
      return 'vc_mic_other'
  }
}

/** Phones/tablets: the page is frozen soon after it goes to the background. */
function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false
  return isAppleMobile() || window.matchMedia?.('(pointer: coarse)').matches === true
}

type WakeLockLike = { release: () => Promise<void> }

/** Sticky-bar buttons: share the width and wrap long labels (360 px phones). */
const footBtn = (grow: number) => ({
  minHeight: 48,
  flex: `${grow} 1 0`,
  minWidth: 0,
  whiteSpace: 'normal' as const,
  lineHeight: 1.2,
})

function detailsFormData(d: Details, followUpFallback: string): FormData {
  const fd = new FormData()
  fd.append('subject', d.subject.trim())
  fd.append('transcript', d.transcript)
  fd.append('oeuvre_id', d.oeuvreId.trim())
  const due = dueForNextAction(d.nextAction)
  if (due) {
    fd.append('follow_up_due', due)
    fd.append('follow_up_date', localDateKey(new Date(due)))
    fd.append('follow_up_label', d.subject.trim() || followUpFallback)
  }
  return fd
}

export type VoiceNoteSheetProps = {
  open: boolean
  onClose: () => void
  /** Optional œuvre labels for link picker (Atelier); Hub passes `[]`. */
  oeuvreOptions?: { OeuvreID: number; Titre: string | null }[]
  defaultOeuvreId?: number | null
  /** Recording into an idea (Idées 🎤, 2026-11-23): the note and its Journal entry are linked to it. */
  conceptId?: string | null
  /** `day`: the Paris day the note landed on (an imported memo keeps its own day — the caller re-reads that day). */
  onSaved?: (info?: { day?: string }) => void
  /** Live words off unless this device turned them on (desk Journal, design JournalDesk §5 A4). */
  liveWordsOffByDefault?: boolean
  /** « Importer un enregistrement »: the sheet opens on this file (no recording), asks its day, then saves it like a
   *  recording (RecorderPause.md, Pem 2026-11-27: « on the day » it was recorded). */
  importFile?: File | null
  /** Opened by the app itself to offer a recording left on the phone (`VoiceRecoveryOffer`): never starts the
   *  microphone on its own — nothing left, or the leftover thrown away, closes the sheet. */
  recoverOnly?: boolean
}

export function VoiceNoteSheet({
  open,
  onClose,
  oeuvreOptions = [],
  defaultOeuvreId = null,
  conceptId = null,
  onSaved,
  liveWordsOffByDefault = false,
  importFile = null,
  recoverOnly = false,
}: VoiceNoteSheetProps) {
  const conceptRef = useRef<string | null>(conceptId)
  conceptRef.current = conceptId
  const { t, lang } = useI18n()
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const [dictLang] = useDictationLang(lang)
  const speechLang = speechTagOf(dictLang)
  const defaultWork = defaultOeuvreId != null && defaultOeuvreId > 0 ? String(defaultOeuvreId) : ''

  const [phase, setPhase] = useState<Phase>(importFile ? 'import' : 'starting')
  // Pause / resume (one note, one file): the clock and the note's length count only the recorded time.
  const [paused, setPaused] = useState(false)
  const pausedTotalRef = useRef(0)
  const pauseStartRef = useRef<number | null>(null)
  const [importDay, setImportDay] = useState(() => (importFile ? dayOf(importFile.lastModified || Date.now()) : ''))
  const [importDurMs, setImportDurMs] = useState(0)
  const [micFailure, setMicFailure] = useState<MicFailure | null>(null)
  const [permHint, setPermHint] = useState(false)
  const [elapsedMs, setElapsedMs] = useState(0)
  const [bytes, setBytes] = useState(0)
  const [levels, setLevels] = useState<number[]>(() => Array(LEVEL_BARS).fill(0))
  const [stopReason, setStopReason] = useState<StopReason>('user')
  const [failKey, setFailKey] = useState<DictKey | null>(null)
  const [hasPending, setHasPending] = useState(false)
  /** Upload progress (0–99) of a long import going straight to R2; null otherwise. */
  const [upPct, setUpPct] = useState<number | null>(null)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [saved, setSaved] = useState<SavedNote | null>(null)
  const [details, setDetails] = useState<Details>(() => emptyDetails(defaultWork))
  const [baseline, setBaseline] = useState<Details>(() => emptyDetails(defaultWork))
  // `#` a work or an idea, `@` a person in the subject (principle 13, Pem 2026-11-29: « a little preview will show it »).
  const subjectPicker = useLinkPicker(details.subject, (v) => setDetails((d) => ({ ...d, subject: v })), { books: true })
  // The words box too (typed corrections of what was heard): its picks go to the same Journal entry.
  const textPicker = useLinkPicker(details.transcript, (v) => setDetails((d) => ({ ...d, transcript: v })), { books: true })
  const pickedRef = useRef([...subjectPicker.links, ...textPicker.links])
  pickedRef.current = [...subjectPicker.links, ...textPicker.links]
  // Kaizen #92 b: a left-over @word in the subject or the words is ASKED about before any save (both pickers ask at once).
  const guardPickedRef = useRef((): boolean => true)
  guardPickedRef.current = () => {
    const a = subjectPicker.guardSave()
    const b = textPicker.guardSave()
    return a && b
  }
  const clearPickedRef = useRef(() => {})
  clearPickedRef.current = () => {
    subjectPicker.clear()
    textPicker.clear()
  }
  /** The picked targets ride with the save (`links`, JSON); the door writes the real link rows. */
  const withLinks = useCallback((fd: FormData): FormData => {
    const picked = pickedRef.current
    if (picked.length) fd.append('links', JSON.stringify(picked.map((l) => ({ kind: l.kind, id: l.id }))))
    return fd
  }, [])
  const [detailsSaving, setDetailsSaving] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [confirmLose, setConfirmLose] = useState(false)
  const [dictating, setDictating] = useState(false)
  const [interim, setInterim] = useState('')
  const [dictationAvailability, setDictationAvailability] =
    useState<ReturnType<typeof getLiveDictationAvailability>>('unsupported')
  // Live words while recording: on/off per device; `liveFailed` = the engine stopped (mic shared, no network…).
  const [liveWordsOn, setLiveWordsOn] = useState(true)
  const [liveFailed, setLiveFailed] = useState(false)
  const [liveText, setLiveText] = useState('')
  const [liveInterim, setLiveInterim] = useState('')

  const phaseRef = useRef<Phase>('starting')
  phaseRef.current = phase
  const genRef = useRef(0)
  const sessionRef = useRef<RecorderSession | null>(null)
  const startedAtRef = useRef<{ ms: number; at: Date } | null>(null)
  const pendingRef = useRef<Pending | null>(null)
  const tickRef = useRef<number | null>(null)
  const levelTimerRef = useRef<number | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const wakeLockRef = useRef<WakeLockLike | null>(null)
  const sizeStopRef = useRef(false)
  // T-181: the recording is written to the phone every few seconds; `recoveryRef` = the row being written.
  const recoveryRef = useRef<RecoveryMeta | null>(null)
  const recoveryBufRef = useRef<Blob[]>([])
  const recoveryTimerRef = useRef<number | null>(null)
  const recoveryChainRef = useRef<Promise<void>>(Promise.resolve())
  /** The « being recorded by this page » marks, by note id (freed when the note is saved, kept in the outbox or thrown away). */
  const recoveryLocksRef = useRef(new Map<string, () => void>())
  const freeRecoveryLock = useCallback((id?: string | null) => {
    if (!id) return
    recoveryLocksRef.current.get(id)?.()
    recoveryLocksRef.current.delete(id)
  }, [])
  // How much of the recording is safe on the phone so far (shown under the timer); `keepFailed`: a write was refused.
  const [keptMs, setKeptMs] = useState<number | null>(null)
  const [keepFailed, setKeepFailed] = useState(false)
  const elapsedRef = useRef(0)
  const [recovered, setRecovered] = useState<Recoverable | null>(null)
  /** The leftover on offer in THIS sheet: marked like a recording in progress, so a second sheet or tab does not offer it too. */
  const offeredIdRef = useRef<string | null>(null)
  const endOffer = useCallback(() => {
    freeRecoveryLock(offeredIdRef.current)
    offeredIdRef.current = null
  }, [freeRecoveryLock])
  const stopAndSaveRef = useRef<(reason: StopReason) => void>(() => {})
  const dictStopRef = useRef<(() => void) | null>(null)
  const interimRef = useRef('')
  const liveStopRef = useRef<(() => void) | null>(null)
  const liveTextRef = useRef('')
  const liveInterimRef = useRef('')
  const primaryRef = useRef<HTMLButtonElement>(null)
  const detailsRef = useRef(details)
  // The Test stamp (TestStamp.md): off by default (on when the capture box armed it), sent with the first save — a note
  // kept on the phone carries it too. Once saved, ⋯ → « Marquer comme test » on its card changes it.
  const [test, setTest] = useState(false)
  const testRef = useRef(test)
  testRef.current = test
  // The sheet stays mounted while closed: each opening starts off, or armed by the capture box.
  useEffect(() => {
    if (open) setTest(takeTestStamp())
  }, [open])
  detailsRef.current = details

  const dirty = useMemo(() => JSON.stringify(details) !== JSON.stringify(baseline), [details, baseline])

  // ── Recorder plumbing ────────────────────────────────────────────────────────

  /** Writes what the recorder produced since the last flush (and the length / words so far). Serial; a failed write is only logged. */
  const flushRecovery = useCallback((): Promise<void> => {
    recoveryChainRef.current = recoveryChainRef.current.then(async () => {
      const meta = recoveryRef.current
      if (!meta) return
      const blobs = recoveryBufRef.current
      recoveryBufRef.current = []
      try {
        const next = await writeRecoveryFlush(
          {
            ...meta,
            mime: meta.mime || (blobs[0]?.type ?? '').split(';')[0] || 'audio/webm',
            durationMs: elapsedRef.current,
            transcript: appendText(liveTextRef.current, liveInterimRef.current),
            oeuvreId: detailsRef.current.oeuvreId,
            conceptId: conceptRef.current,
            test: testRef.current,
          },
          blobs,
        )
        if (recoveryRef.current?.id === next.id) {
          recoveryRef.current = next
          if (next.seq > 0) setKeptMs(next.durationMs)
          setKeepFailed(false)
        }
      } catch {
        setKeepFailed(true)
        // Not written (storage full / private mode): put the chunks back for the next try; the recording itself goes on.
        recoveryBufRef.current = [...blobs, ...recoveryBufRef.current]
      }
    })
    return recoveryChainRef.current
  }, [])

  /** The note is saved, kept in the outbox or thrown away: its copy on the phone is no longer needed. */
  const dropRecovery = useCallback((noteId?: string) => {
    const id = noteId ?? recoveryRef.current?.id
    freeRecoveryLock(id)
    // Only the row of THIS note: a new recording started meanwhile (sheet reopened during a background save) keeps its own.
    if (id && recoveryRef.current && recoveryRef.current.id !== id) {
      recoveryChainRef.current = recoveryChainRef.current.then(() => clearRecovery(id).catch(() => {}))
      return
    }
    if (recoveryTimerRef.current != null) window.clearInterval(recoveryTimerRef.current)
    recoveryTimerRef.current = null
    recoveryRef.current = null
    recoveryBufRef.current = []
    if (!id) return
    // After any write in flight, so a late flush cannot bring the row back.
    recoveryChainRef.current = recoveryChainRef.current.then(() => clearRecovery(id).catch(() => {}))
  }, [freeRecoveryLock])

  const teardownMeters = useCallback(() => {
    if (tickRef.current != null) window.clearInterval(tickRef.current)
    tickRef.current = null
    if (levelTimerRef.current != null) window.clearInterval(levelTimerRef.current)
    levelTimerRef.current = null
    const ctx = audioCtxRef.current
    audioCtxRef.current = null
    if (ctx) void ctx.close().catch(() => {})
    const lock = wakeLockRef.current
    wakeLockRef.current = null
    if (lock) void lock.release().catch(() => {})
  }, [])

  const revokeAudioUrl = useCallback(() => {
    setAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
  }, [])

  const stopDictation = useCallback(() => {
    dictStopRef.current?.()
    dictStopRef.current = null
    setDictating(false)
    const tail = interimRef.current.trim()
    interimRef.current = ''
    setInterim('')
    if (tail) setDetails((d) => ({ ...d, transcript: appendText(d.transcript, tail) }))
  }, [])

  /** Ends live words; returns what was heard (finals + the last interim phrase). */
  const stopLiveWords = useCallback((): string => {
    liveStopRef.current?.()
    liveStopRef.current = null
    const text = appendText(liveTextRef.current, liveInterimRef.current)
    liveInterimRef.current = ''
    setLiveInterim('')
    return text
  }, [])

  const startLiveWords = useCallback(
    async (gen: number) => {
      if (getLiveDictationAvailability() !== 'ready') return
      const session = await startLiveDictation(speechLang, {
        onInterim: (txt) => {
          if (gen !== genRef.current) return
          liveInterimRef.current = txt
          setLiveInterim(txt)
        },
        onFinal: (txt) => {
          if (gen !== genRef.current) return
          liveInterimRef.current = ''
          setLiveInterim('')
          liveTextRef.current = appendText(liveTextRef.current, txt)
          setLiveText(liveTextRef.current)
        },
        // Silent: the recording goes on; the panel just says the live words stopped.
        onError: () => {
          if (gen !== genRef.current) return
          liveStopRef.current = null
          setLiveFailed(true)
        },
      })
      if (!session.ok) return
      if (gen !== genRef.current || phaseRef.current !== 'recording' || pauseStartRef.current != null) {
        session.stop()
        return
      }
      liveStopRef.current = session.stop
    },
    [speechLang],
  )

  /** `background`: the sheet was closed while recording — report by toast only. */
  const upload = useCallback(async (background = false) => {
    const p = pendingRef.current
    if (!p) return
    const gen = genRef.current
    const fail = (key: DictKey) => {
      if (background || gen !== genRef.current) {
        toast.error(`${t('vc_failed_title')} — ${t(key)}`)
        return
      }
      setFailKey(key)
      setPhase('failed')
    }
    if (!background) {
      setPhase('saving')
      setFailKey(null)
    }
    // An import may be long: over the Server Action body cap it goes straight to R2 (below), up to MAX_IMPORT_BYTES.
    if (p.imported ? p.blob.size > MAX_IMPORT_BYTES : p.blob.size > MAX_UPLOAD_BYTES * 1.05) {
      fail(p.imported ? 'vc_import_too_big' : 'voice_note_err_audio_size')
      return
    }
    const direct = !!p.imported && p.blob.size > MAX_UPLOAD_BYTES
    const d = detailsRef.current
    const ext = p.mime.includes('mp4') ? 'm4a' : p.mime.includes('ogg') ? 'ogg' : 'webm'
    const fields: Record<string, string> = {
      subject: '',
      transcript: p.transcript,
      // 0 = unknown (an import whose length could not be read): sent as nothing, stored empty.
      ...(p.durationMs > 0 ? { duration_ms: String(Math.round(p.durationMs)) } : {}),
      recorded_at: p.recordedAt.toISOString(),
      client_id: p.clientId,
      ...(p.imported ? { imported: '1' } : {}),
      ...(d.oeuvreId.trim() ? { oeuvre_id: d.oeuvreId.trim() } : {}),
      ...((p.conceptId !== undefined ? p.conceptId : conceptRef.current) ? { concept_id: (p.conceptId !== undefined ? p.conceptId : conceptRef.current) as string } : {}),
      ...(testRef.current ? { test: '1' } : {}),
    }
    // No network: the note stays on the phone and is sent when the network returns (capture queue).
    const keepOnPhone = async () => {
      try {
        await enqueueCapture({ id: p.clientId, kind: 'voice', fields, blob: p.blob, blobName: `note.${ext}`, createdAt: p.recordedAt.getTime() })
      // eslint-disable-next-line pem-i18n/no-silent-catch -- shown: the sheet stays on « échec » with Réessayer
      } catch {
        fail('vc_err_offline')
        return
      }
      pendingRef.current = null
      setHasPending(false)
      dropRecovery(p.clientId)
      toast.success(t(outboxHolding() ? 'ob_held_toast' : 'cq_kept'))
      onSaved?.({ day: calendarDayInParisFromIso(p.recordedAt.toISOString()) })
      if (!background && gen === genRef.current) onClose()
    }
    // A long import is never queued (the outbox replays through the small-file door): it needs the network now.
    let directKey: string | null = null
    if (direct) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        fail('vc_err_offline')
        return
      }
      // « Garder les envois jusqu'au Wi-Fi » is on: a long file is not sent over the mobile network behind Pem's back.
      if (outboxHolding()) {
        fail('vc_import_big_hold')
        return
      }
      try {
        const issued = await createVoiceImportUrl({ clientId: p.clientId, mime: p.mime, size: p.blob.size })
        if ('error' in issued) {
          fail(issued.error === 'auth' ? 'login_restricted' : issued.error === 'audio_too_large' ? 'vc_import_too_big' : issued.error === 'audio_mime' ? 'voice_note_err_audio_mime' : 'vc_err_server')
          return
        }
        // `already`: the note was saved by an earlier send whose answer got lost; the door below answers « ok ».
        if (!issued.already) {
          setUpPct(0)
          await putToR2(issued.url, p.blob, issued.contentType, (pct) => setUpPct(pct))
        }
        directKey = issued.key
      // eslint-disable-next-line pem-i18n/no-silent-catch -- shown: fail() puts the sheet on « échec » with Réessayer
      } catch {
        setUpPct(null)
        fail('vc_err_network')
        return
      }
      setUpPct(null)
    }
    // No network, or « Garder les envois jusqu'au Wi-Fi » on: straight to the outbox.
    if (!direct && keepCaptureOnPhone()) {
      await keepOnPhone()
      return
    }
    const fd = new FormData()
    for (const [k, v] of Object.entries(fields)) fd.append(k, v)
    if (directKey) fd.append('audio_key', directKey)
    else fd.append('audio', p.blob, `note.${ext}`)
    let res: Awaited<ReturnType<typeof createVoiceNote>>
    try {
      res = await createVoiceNote(fd)
    // eslint-disable-next-line pem-i18n/no-silent-catch -- network → kept on the phone; otherwise shown by fail()
    } catch (err) {
      if (isNetworkFailure(err) && !direct) {
        await keepOnPhone()
        return
      }
      fail('vc_err_network')
      return
    }
    if ('error' in res) {
      const key: DictKey =
        res.error === 'auth'
          ? 'login_restricted'
          : res.error === 'audio_too_large'
            ? direct ? 'vc_import_too_big' : 'voice_note_err_audio_size'
            : res.error === 'audio_mime'
              ? 'voice_note_err_audio_mime'
              : res.error === 'audio_empty'
                ? 'vc_err_empty'
                : 'vc_err_server'
      fail(key)
      return
    }
    pendingRef.current = null
    setHasPending(false)
    dropRecovery(p.clientId)
    if (res.testError) toast.error(t('ts_stamp_failed').replace('{msg}', res.testError))
    onSaved?.({ day: calendarDayInParisFromIso(p.recordedAt.toISOString()) })
    if (background || gen !== genRef.current) {
      // The sheet is gone: the toast is the only confirmation. Open, the green panel says it.
      toast.success(t('vc_saved_fmt').replace('{d}', formatVoiceDuration(p.durationMs)))
      return
    }
    const savedDetails = { ...detailsRef.current, subject: '', transcript: p.transcript, nextAction: 'none' as NextActionKey }
    setSaved({ id: res.id, durationMs: p.durationMs, recordedAt: p.recordedAt })
    setBaseline(savedDetails)
    setDetails(savedDetails)
    setPhase('saved')
  }, [dropRecovery, onClose, onSaved, t])

  const stopAndSave = useCallback(
    async (reason: StopReason) => {
      const session = sessionRef.current
      if (!session) return
      sessionRef.current = null
      const started = startedAtRef.current
      const pausedMs = pausedTotalRef.current + (pauseStartRef.current != null ? Date.now() - pauseStartRef.current : 0)
      const durationMs = started ? Math.max(0, Date.now() - started.ms - pausedMs) : 0
      pausedTotalRef.current = 0
      pauseStartRef.current = null
      setPaused(false)
      const heard = stopLiveWords()
      teardownMeters()
      if (recoveryTimerRef.current != null) window.clearInterval(recoveryTimerRef.current)
      recoveryTimerRef.current = null
      setStopReason(reason)
      setConfirmDiscard(false)
      if (reason !== 'closed') setPhase('saving')
      // What the recorder gave since the last write goes to the phone NOW: when the app is being closed, the phone may
      // freeze the page before the recorder answers the stop below.
      void flushRecovery()
      let blob: Blob
      let mime: string
      try {
        ;({ blob, mime } = await session.stop())
        // The recorder's last chunks are in: write them too, so the copy on the phone is the whole note until it is sent.
        await flushRecovery()
      } catch {
        // Nothing is held in memory here: what was written to the phone is all there is, so it may be offered again.
        freeRecoveryLock(recoveryRef.current?.id)
        if (reason !== 'closed') {
          setFailKey('vc_err_recorder')
          setPhase('failed')
        } else toast.error(`${t('vc_failed_title')} — ${t('vc_err_recorder')}`)
        return
      }
      if (blob.size < MIN_AUDIO_BYTES) {
        dropRecovery()
        if (reason !== 'closed') {
          setFailKey('vc_err_empty')
          setPhase('failed')
        } else toast.error(`${t('vc_failed_title')} — ${t('vc_err_empty')}`)
        return
      }
      pendingRef.current = { blob, mime, durationMs, recordedAt: started?.at ?? new Date(), transcript: heard, clientId: recoveryRef.current?.id ?? newCaptureId() }
      setHasPending(true)
      if (reason !== 'closed') {
        revokeAudioUrl()
        setAudioUrl(URL.createObjectURL(blob))
      }
      await upload(reason === 'closed')
    },
    [dropRecovery, flushRecovery, revokeAudioUrl, stopLiveWords, t, teardownMeters, upload],
  )
  stopAndSaveRef.current = (reason) => void stopAndSave(reason)

  const startRecording = useCallback(async () => {
    const gen = ++genRef.current
    stopDictation()
    stopLiveWords()
    liveTextRef.current = ''
    setLiveText('')
    setLiveFailed(false)
    revokeAudioUrl()
    pendingRef.current = null
    setHasPending(false)
    setSaved(null)
    setFailKey(null)
    setMicFailure(null)
    setConfirmDiscard(false)
    setConfirmLose(false)
    setElapsedMs(0)
    setBytes(0)
    setPaused(false)
    pausedTotalRef.current = 0
    pauseStartRef.current = null
    setLevels(Array(LEVEL_BARS).fill(0))
    setStopReason('user')
    sizeStopRef.current = false
    if (recoveryTimerRef.current != null) window.clearInterval(recoveryTimerRef.current)
    recoveryTimerRef.current = null
    // A note still held from before (not sent, « record again ») stays on the phone and is offered at the next opening.
    freeRecoveryLock(recoveryRef.current?.id)
    recoveryRef.current = null
    recoveryBufRef.current = []
    elapsedRef.current = 0
    setKeptMs(null)
    setKeepFailed(false)
    setRecovered(null)
    const fresh = emptyDetails(defaultWork)
    setDetails(fresh)
    clearPickedRef.current()
    setBaseline(fresh)
    setPhase('starting')
    setPermHint(false)
    // Not awaited before getUserMedia: the prompt should follow the tap immediately.
    void queryMicPermission().then((state) => {
      if (gen === genRef.current && state !== 'granted' && !micGrantedBefore()) setPermHint(true)
    })

    let session: RecorderSession
    try {
      session = await startMicRecorder({
        audioBitsPerSecond: AUDIO_BITS_PER_SECOND,
        onChunk: (chunk) => {
          if (gen === genRef.current) recoveryBufRef.current.push(chunk)
        },
        onBytes: (total) => {
          setBytes(total)
          if (total >= MAX_UPLOAD_BYTES && !sizeStopRef.current) {
            sizeStopRef.current = true
            stopAndSaveRef.current('size')
          }
        },
      })
    } catch (e) {
      if (gen !== genRef.current) return
      setMicFailure(classifyMicError(e))
      setPhase('blocked')
      return
    }
    if (gen !== genRef.current) {
      // Closed while the permission prompt was up: release the mic, keep nothing.
      void session.stop().catch(() => {})
      return
    }
    markMicGrantedOnce()
    sessionRef.current = session
    const startMs = Date.now()
    startedAtRef.current = { ms: startMs, at: new Date(startMs) }
    // T-181: from now on the recording is copied to the phone every few seconds.
    const noteId = newCaptureId()
    recoveryLocksRef.current.set(noteId, holdRecordingLock(noteId))
    recoveryRef.current = { id: noteId, mime: '', startedAt: startMs, durationMs: 0, transcript: '', oeuvreId: defaultWork, conceptId: conceptRef.current, test: testRef.current, seq: 0 }
    recoveryTimerRef.current = window.setInterval(() => void flushRecovery(), RECOVERY_FLUSH_MS)
    phaseRef.current = 'recording'
    setPhase('recording')
    if (readLiveWordsPref(!liveWordsOffByDefault)) void startLiveWords(gen)
    tickRef.current = window.setInterval(() => {
      const now = Date.now()
      elapsedRef.current = now - startMs - pausedTotalRef.current - (pauseStartRef.current != null ? now - pauseStartRef.current : 0)
      setElapsedMs(elapsedRef.current)
    }, 250)

    try {
      const Ctx =
        window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (Ctx) {
        const ctx = new Ctx()
        audioCtxRef.current = ctx
        void ctx.resume().catch(() => {})
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 512
        ctx.createMediaStreamSource(session.stream).connect(analyser)
        const buf = new Uint8Array(analyser.fftSize)
        levelTimerRef.current = window.setInterval(() => {
          analyser.getByteTimeDomainData(buf)
          let sum = 0
          for (let i = 0; i < buf.length; i++) {
            const v = (buf[i]! - 128) / 128
            sum += v * v
          }
          const rms = Math.sqrt(sum / buf.length)
          const level = pauseStartRef.current != null ? 0 : Math.min(1, rms * 4)
          setLevels((prev) => [...prev.slice(1), level])
        }, 100)
      }
    } catch {
      /* no meter — timer and byte count still show the recording */
    }

    try {
      const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<WakeLockLike> } }).wakeLock
      if (wl) wakeLockRef.current = await wl.request('screen')
    } catch {
      /* not granted / not supported */
    }
  }, [defaultWork, flushRecovery, freeRecoveryLock, liveWordsOffByDefault, revokeAudioUrl, startLiveWords, stopDictation, stopLiveWords])

  const pauseRecording = useCallback(() => {
    const session = sessionRef.current
    if (!session || pauseStartRef.current != null) return
    if (!session.pause()) return void toast.error(t('vc_pause_failed'))
    pauseStartRef.current = Date.now()
    setPaused(true)
    // Live words stop with the sound; what was heard is kept and continued on resume.
    liveTextRef.current = stopLiveWords()
    setLiveText(liveTextRef.current)
  }, [stopLiveWords, t])

  const resumeRecording = useCallback(() => {
    const session = sessionRef.current
    if (!session || pauseStartRef.current == null) return
    if (!session.resume()) return void toast.error(t('vc_pause_failed'))
    pausedTotalRef.current += Date.now() - pauseStartRef.current
    pauseStartRef.current = null
    setPaused(false)
    if (readLiveWordsPref(!liveWordsOffByDefault)) {
      setLiveFailed(false)
      void startLiveWords(genRef.current)
    }
  }, [liveWordsOffByDefault, startLiveWords, t])

  // Import: read the file's length, then « Importer » saves it like a recording, on the chosen day.
  useEffect(() => {
    if (!open || !importFile) return
    const url = URL.createObjectURL(importFile)
    const a = new Audio()
    a.preload = 'metadata'
    a.onloadedmetadata = () => {
      if (Number.isFinite(a.duration)) setImportDurMs(Math.round(a.duration * 1000))
      URL.revokeObjectURL(url)
    }
    a.onerror = () => URL.revokeObjectURL(url)
    a.src = url
  }, [open, importFile])

  const saveImport = useCallback(async () => {
    if (!importFile) return
    const mime = importMime(importFile)
    if (!mime) return void toast.error(t('vc_import_type'))
    if (importFile.size > MAX_IMPORT_BYTES) return void toast.error(t('vc_import_too_big'))
    if (!/^\d{4}-\d{2}-\d{2}$/.test(importDay)) return void toast.error(t('vc_import_date'))
    // The file's own time of day when its day was kept; noon otherwise (never a day off at midnight).
    const fileDay = dayOf(importFile.lastModified || 0)
    const recordedAt = fileDay === importDay ? new Date(importFile.lastModified) : new Date(`${importDay}T12:00:00`)
    // The file re-typed as the door takes it (a .m4a with no type would go as application/octet-stream and be refused).
    const blob = new Blob([importFile], { type: mime })
    pendingRef.current = { blob, mime, durationMs: importDurMs, recordedAt, transcript: '', clientId: newCaptureId(), imported: true }
    setHasPending(true)
    revokeAudioUrl()
    setAudioUrl(URL.createObjectURL(importFile))
    await upload(false)
  }, [importDay, importDurMs, importFile, revokeAudioUrl, t, upload])

  // T-181 — the recording left on the phone: replay it, send it as a note (its own day and time), or throw it away.
  const [recoveredUrl, setRecoveredUrl] = useState<string | null>(null)
  const [confirmDropRecovered, setConfirmDropRecovered] = useState(false)
  useEffect(() => {
    if (!recovered) return setRecoveredUrl(null)
    const url = URL.createObjectURL(recovered.blob)
    setRecoveredUrl(url)
    setConfirmDropRecovered(false)
    return () => URL.revokeObjectURL(url)
  }, [recovered])

  const saveRecovered = useCallback(async () => {
    if (!recovered) return
    const m = recovered.meta
    recoveryRef.current = m
    offeredIdRef.current = null // from here the mark is the note's own: freed when it is sent, kept or dropped
    const fresh = emptyDetails(m.oeuvreId)
    detailsRef.current = fresh
    setDetails(fresh)
    setBaseline(fresh)
    testRef.current = m.test
    setTest(m.test)
    setStopReason('user')
    // Same one-time id as the original recording: a resend after a lost answer never makes a second note.
    pendingRef.current = { blob: recovered.blob, mime: m.mime, durationMs: m.durationMs, recordedAt: new Date(m.startedAt), transcript: m.transcript, clientId: m.id, conceptId: m.conceptId }
    setHasPending(true)
    revokeAudioUrl()
    setAudioUrl(URL.createObjectURL(recovered.blob))
    setRecovered(null)
    await upload(false)
  }, [recovered, revokeAudioUrl, upload])

  const discardRecovered = useCallback(() => {
    if (!recovered) return
    void clearRecovery(recovered.meta.id).catch(() => {})
    endOffer()
    setRecovered(null)
    if (recoverOnly) onClose()
    else void startRecording()
  }, [onClose, recoverOnly, recovered, startRecording])

  const toggleLiveWords = useCallback(() => {
    const next = !liveWordsOn
    setLiveWordsOn(next)
    try {
      window.localStorage.setItem(LIVE_WORDS_KEY, next ? 'on' : 'off')
    } catch {
      /* private mode */
    }
    if (!next) {
      liveTextRef.current = stopLiveWords()
      setLiveText(liveTextRef.current)
    } else if (phaseRef.current === 'recording' && !liveStopRef.current) {
      setLiveFailed(false)
      void startLiveWords(genRef.current)
    }
  }, [liveWordsOn, startLiveWords, stopLiveWords])

  // The dictation language switched while recording (FR | EN beside the live words): the live words restart at
  // once in the new language, the words already written kept — the same path as live words off, then on.
  const lastSpeechLang = useRef(speechLang)
  useEffect(() => {
    if (lastSpeechLang.current === speechLang) return
    lastSpeechLang.current = speechLang
    if (phaseRef.current !== 'recording' || !liveWordsOn || pauseStartRef.current != null) return
    liveTextRef.current = stopLiveWords()
    setLiveText(liveTextRef.current)
    setLiveFailed(false)
    void startLiveWords(genRef.current)
  }, [speechLang, liveWordsOn, startLiveWords, stopLiveWords])

  const discardRecording = useCallback(() => {
    genRef.current++
    stopLiveWords()
    const session = sessionRef.current
    sessionRef.current = null
    teardownMeters()
    if (session) void session.stop().catch(() => {})
    pendingRef.current = null
    setHasPending(false)
    dropRecovery()
    onClose()
  }, [dropRecovery, onClose, stopLiveWords, teardownMeters])

  // ── Open / close lifecycle ───────────────────────────────────────────────────

  useEffect(() => {
    if (!open) return
    setDictationAvailability(getLiveDictationAvailability())
    setLiveWordsOn(readLiveWordsPref(!liveWordsOffByDefault))
    if (importFile) return void setPhase('import')
    // T-181: an unfinished recording left on the phone (crash, dead battery) is offered first; none → record at once.
    let cancelled = false
    void findRecoverable({ skipId: pendingRef.current?.clientId ?? recoveryRef.current?.id, minBytes: MIN_AUDIO_BYTES })
      .catch(() => null)
      .then((found) => {
        if (cancelled) return
        if (found) {
          offeredIdRef.current = found.meta.id
          recoveryLocksRef.current.set(found.meta.id, holdRecordingLock(found.meta.id))
          setRecovered(found)
          setPhase('recover')
        } else if (recoverOnly) onClose()
        else void startRecording()
      })
    return () => {
      cancelled = true
    }
    // startRecording reads defaultWork; reopening is what should restart, not prop churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (open) return
    stopDictation()
    if (sessionRef.current) {
      // Closed from outside while recording: never drop it — stop and save in the background.
      genRef.current++
      void stopAndSave('closed')
    } else {
      genRef.current++
      teardownMeters()
    }
    endOffer()
    revokeAudioUrl()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Unmounted mid-recording (route change, back gesture): stop and save, report by toast.
  useEffect(
    () => () => {
      endOffer()
      if (sessionRef.current) {
        genRef.current++
        stopAndSaveRef.current('closed')
      } else teardownMeters()
    },
    [endOffer, teardownMeters],
  )

  // Phone goes to the background → iOS freezes the page and the recorder with it: stop and save now.
  useEffect(() => {
    if (!open || phase !== 'recording') return
    if (!isTouchDevice()) return
    const onVis = () => {
      if (document.visibilityState === 'hidden') stopAndSaveRef.current('hidden')
    }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', onVis)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', onVis)
    }
  }, [open, phase])

  useEffect(() => {
    if (!open) return
    const id = window.setTimeout(() => primaryRef.current?.focus(), 0)
    return () => window.clearTimeout(id)
  }, [open, phase])

  // Typed note: keep a local draft (offline-safe), as before.
  useEffect(() => {
    if (!open || phase !== 'text') return
    const has = details.subject.trim() || details.transcript.trim()
    try {
      if (!has) window.localStorage.removeItem(DRAFT_KEY)
      else window.localStorage.setItem(DRAFT_KEY, JSON.stringify(details))
    } catch {
      /* private mode */
    }
  }, [details, open, phase])

  // ── Details / text note ──────────────────────────────────────────────────────

  const saveDetails = useCallback(async (): Promise<boolean> => {
    if (!saved) return true
    if (JSON.stringify(detailsRef.current) === JSON.stringify(baseline) && !pickedRef.current.length) return true
    if (!guardPickedRef.current()) return false
    if (dictStopRef.current) stopDictation()
    const d = detailsRef.current
    setDetailsSaving(true)
    try {
      const res = await updateVoiceNoteDetails(saved.id, withLinks(detailsFormData(d, t(nextActionLabelKey(d.nextAction)))))
      if ('error' in res) {
        toast.error(res.error === 'auth' ? t('login_restricted') : t('vc_details_failed'))
        return false
      }
      if (res.followUpOk === false) toast.error(t('voice_follow_up_save_failed'))
      if (res.linkError) toast.error(linkErrorText(res.linkError, t))
      clearPickedRef.current()
      setBaseline({ ...d, nextAction: 'none' })
      setDetails((cur) => ({ ...cur, nextAction: 'none' }))
      toast.success(t('vc_details_saved'))
      onSaved?.()
      return true
    } catch {
      toast.error(t('vc_details_failed'))
      return false
    } finally {
      setDetailsSaving(false)
    }
  }, [baseline, onSaved, saved, stopDictation, t, withLinks])

  const saveTextNote = useCallback(async (): Promise<boolean> => {
    if (dictStopRef.current) stopDictation()
    const d = detailsRef.current
    if (!d.subject.trim() && !d.transcript.trim()) return true
    if (!guardPickedRef.current()) return false
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      toast.error(t('vc_text_offline'))
      return false
    }
    setDetailsSaving(true)
    try {
      const fd = withLinks(detailsFormData(d, t(nextActionLabelKey(d.nextAction))))
      // Typed instead of spoken (mic blocked) inside an idea: the note still goes into the idea.
      if (conceptRef.current) fd.append('concept_id', conceptRef.current)
      if (testRef.current) fd.append('test', '1')
      const res = await createVoiceNote(fd)
      if ('error' in res) {
        toast.error(res.error === 'auth' ? t('login_restricted') : t('voice_note_save_failed'))
        return false
      }
      if (res.followUpOk === false) toast.error(t('voice_follow_up_save_failed'))
      if (res.linkError) toast.error(linkErrorText(res.linkError, t))
      if (res.testError) toast.error(t('ts_stamp_failed').replace('{msg}', res.testError))
      clearPickedRef.current()
      try {
        window.localStorage.removeItem(DRAFT_KEY)
      } catch {
        /* ignore */
      }
      onSaved?.()
      const after = { ...d, nextAction: 'none' as NextActionKey }
      setSaved({ id: res.id, durationMs: null, recordedAt: new Date() })
      setBaseline(after)
      setDetails(after)
      setPhase('saved')
      return true
    } catch {
      toast.error(`${t('voice_note_save_failed')} — ${t('vc_err_network')}`)
      return false
    } finally {
      setDetailsSaving(false)
    }
  }, [onSaved, stopDictation, t, withLinks])

  const enterTextMode = useCallback(() => {
    genRef.current++
    stopLiveWords()
    const session = sessionRef.current
    sessionRef.current = null
    teardownMeters()
    if (session) void session.stop().catch(() => {})
    dropRecovery()
    let d = emptyDetails(defaultWork)
    try {
      const raw = window.localStorage.getItem(DRAFT_KEY)
      if (raw) {
        const draft = JSON.parse(raw) as Partial<Details>
        d = {
          ...d,
          subject: typeof draft.subject === 'string' ? draft.subject : '',
          transcript: typeof draft.transcript === 'string' ? draft.transcript : '',
          oeuvreId: typeof draft.oeuvreId === 'string' && draft.oeuvreId ? draft.oeuvreId : d.oeuvreId,
          nextAction: draft.nextAction && NEXT_ACTIONS.includes(draft.nextAction) ? draft.nextAction : 'none',
        }
      }
    } catch {
      /* malformed draft */
    }
    setSaved(null)
    setBaseline(emptyDetails(defaultWork))
    setDetails(d)
    setPhase('text')
  }, [defaultWork, dropRecovery, stopLiveWords, teardownMeters])

  const guard = useUnsavedActionGuard({
    isDirty: dirty,
    getIsDirty: () => JSON.stringify(detailsRef.current) !== JSON.stringify(baseline),
    onProceed: onClose,
    performSave: phase === 'text' ? saveTextNote : saveDetails,
  })

  const requestClose = useCallback(() => {
    const p = phaseRef.current
    if (p === 'recording') {
      stopAndSaveRef.current('user')
      return
    }
    if (p === 'saving') return
    if (p === 'starting') {
      genRef.current++
      onClose()
      return
    }
    if (p === 'failed' && pendingRef.current) {
      setConfirmLose(true)
      return
    }
    if (p === 'saved' || p === 'text') {
      guard.attemptAction()
      return
    }
    onClose()
  }, [guard, onClose])

  useEscapeClose(open, requestClose)

  const finish = async () => {
    if (await saveDetails()) onClose()
  }

  const newNote = async () => {
    if (await saveDetails()) void startRecording()
  }

  // ── Dictation into the text field (only while the recorder is off) ───────────

  const toastDictationError = useCallback(
    (code: string) => {
      if (code === 'insecure') toast.error(t('voice_dictate_insecure'))
      else if (code === 'not-allowed' || code === 'audio-capture') toast.error(t('voice_mic_error'))
      else if (code === 'network' || code === 'service-not-available') toast.error(t('voice_dictate_unavailable'))
      else toast.error(t('voice_dictate_unsupported'))
    },
    [t],
  )

  const startDictation = useCallback(async () => {
    const availability = getLiveDictationAvailability()
    setDictationAvailability(availability)
    if (availability !== 'ready') {
      toastDictationError(availability)
      return
    }
    stopDictation()
    const session = await startLiveDictation(speechLang, {
      onInterim: (txt) => {
        interimRef.current = txt
        setInterim(txt)
      },
      onFinal: (txt) => {
        interimRef.current = ''
        setInterim('')
        setDetails((d) => ({ ...d, transcript: appendText(d.transcript, txt) }))
      },
      onError: (code) => {
        dictStopRef.current = null
        setDictating(false)
        interimRef.current = ''
        setInterim('')
        toastDictationError(code)
      },
    })
    if (!session.ok) return
    dictStopRef.current = session.stop
    setDictating(true)
  }, [speechLang, stopDictation, toastDictationError])

  if (!open) return null

  const recording = phase === 'recording'
  const busy = phase === 'saving' || phase === 'starting'
  const savedWhen = saved
    ? saved.recordedAt.toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : ''

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ring-b-voice-title"
      data-testid="ring-b-voice-sheet"
      data-phase={phase}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: PEM_Z_INDEX.voiceNoteSheet,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex',
        alignItems: 'flex-end',
        justifyContent: 'center',
        pointerEvents: 'auto',
      }}
      onClick={() => {
        // A stray tap outside must not stop, lose or close a recording.
        if (recording || phase === 'saving' || phase === 'failed') return
        requestClose()
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 480,
          maxHeight: 'min(92dvh, 760px)',
          minHeight: recording || busy ? 'min(70dvh, 560px)' : undefined,
          overflowY: 'auto',
          overflowX: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg1)',
          borderTopLeftRadius: 16,
          borderTopRightRadius: 16,
          borderTop: '1px solid var(--bd)',
          boxShadow: '0 -8px 32px rgba(0,0,0,0.25)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 16px 4px' }}>
          <div id="ring-b-voice-title" className="serif" style={{ fontSize: 18, flex: 1, minWidth: 0 }}>
            {t('vc_title')}
          </div>
          {!saved && phase !== 'saving' ? <TestSwitch on={test} onChange={setTest} testId="voice-test" /> : null}
          {!recording && phase !== 'saving' && phase !== 'failed' ? (
            <button
              type="button"
              className="btn ghost sm"
              data-testid="ring-b-voice-sheet-close"
              onClick={requestClose}
              style={{ minHeight: 44, minWidth: 44 }}
              aria-label={t('vc_close')}
            >
              {t('vc_close')}
            </button>
          ) : null}
        </div>

        <div style={{ flex: 1, padding: '8px 16px 16px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {phase === 'starting' || phase === 'recording' ? (
            <RecordingPanel
              t={t}
              recording={recording}
              elapsedMs={elapsedMs}
              bytes={bytes}
              levels={levels}
              permHint={permHint && phase === 'starting'}
              confirmDiscard={confirmDiscard}
              onStop={() => stopAndSaveRef.current('user')}
              onAskDiscard={() => setConfirmDiscard(true)}
              onKeep={() => setConfirmDiscard(false)}
              onDiscard={discardRecording}
              stopRef={primaryRef}
              live={
                recording && !paused && dictationAvailability === 'ready'
                  ? { on: liveWordsOn, failed: liveFailed, text: appendText(liveText, liveInterim), onToggle: toggleLiveWords }
                  : null
              }
              paused={paused}
              keptMs={keptMs}
              keepFailed={keepFailed}
              onPause={pauseRecording}
              onResume={resumeRecording}
            />
          ) : null}

          {phase === 'import' && importFile ? (
            <div data-testid="voice-import" style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '8px 0' }}>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{t('vc_import_title')}</div>
              <div className="t-mono-sm" style={{ fontSize: 12, color: 'var(--tx2)', overflowWrap: 'anywhere' }}>
                {importFile.name} · {t('vc_import_size_fmt').replace('{kb}', String(Math.round(importFile.size / 1024)))}{importDurMs ? ` · ${formatVoiceDuration(importDurMs)}` : ''}
              </div>
              {!importMime(importFile) || importFile.size > MAX_IMPORT_BYTES ? (
                <div role="alert" data-testid="voice-import-refused" style={{ fontSize: 13, color: 'var(--rust)' }}>
                  {t(!importMime(importFile) ? 'vc_import_type' : 'vc_import_too_big')}
                </div>
              ) : null}
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
                {t('vc_import_date')}
                <input type="date" value={importDay} max={dayOf(Date.now())} onChange={(e) => setImportDay(e.target.value)}
                  data-testid="voice-import-date" style={{ minHeight: 44, fontSize: 16, padding: '6px 8px' }} />
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <button ref={primaryRef} type="button" className="btn primary" data-testid="voice-import-save" style={footBtn(1.4)} onClick={() => void saveImport()}>
                  {t('vc_import_save')}
                </button>
                <button type="button" className="btn ghost" style={footBtn(1)} onClick={onClose}>{t('vc_cancel')}</button>
              </div>
            </div>
          ) : null}

          {phase === 'recover' && recovered ? (
            <div data-testid="voice-recover" role="alert" style={{ border: '2px solid var(--rust)', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{t('vc_recover_title')}</div>
              <div style={{ fontSize: 14, lineHeight: 1.45 }}>
                {t('vc_recover_body_fmt')
                  .replace('{when}', new Date(recovered.meta.startedAt).toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))
                  .replace('{d}', formatVoiceDuration(recovered.meta.durationMs))}
              </div>
              {recoveredUrl ? <audio controls src={recoveredUrl} style={{ width: '100%' }} /> : null}
              {confirmDropRecovered ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{t('vc_recover_discard_confirm')}</div>
                  <button type="button" className="btn" data-testid="voice-recover-discard-yes" style={{ minHeight: 44, borderColor: 'var(--rust)', color: 'var(--rust)' }} onClick={discardRecovered}>
                    {t('vc_recover_discard_yes')}
                  </button>
                  <button type="button" className="btn ghost" style={{ minHeight: 44 }} onClick={() => setConfirmDropRecovered(false)}>
                    {t('cancel')}
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn ghost" data-testid="voice-recover-discard" style={footBtn(1)} onClick={() => setConfirmDropRecovered(true)}>
                    {t('vc_recover_discard')}
                  </button>
                  <button ref={primaryRef} type="button" className="btn primary" data-testid="voice-recover-save" style={footBtn(1.4)} onClick={() => void saveRecovered()}>
                    {t('vc_recover_save')}
                  </button>
                </div>
              )}
            </div>
          ) : null}

          {phase === 'saving' ? (
            <div role="status" aria-live="polite" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: '24px 0' }}>
              <div className="vc-spin" aria-hidden style={{ width: 56, height: 56, borderRadius: '50%', border: '4px solid var(--bd)', borderTopColor: 'var(--rust)' }} />
              <div style={{ fontSize: 17, fontWeight: 600 }}>{t('vc_saving')}</div>
              {upPct != null ? (
                <div className="t-mono-sm" data-testid="voice-import-progress" style={{ fontSize: 15 }}>{t('vc_up_pct_fmt').replace('{p}', String(upPct))}</div>
              ) : null}
              <div className="t-mono-sm" style={{ fontSize: 13, color: 'var(--tx2)' }}>{formatVoiceDuration(elapsedMs)}</div>
            </div>
          ) : null}

          {phase === 'failed' ? (
            <div role="alert" data-testid="ring-b-voice-failed" style={{ border: '2px solid var(--rust)', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--rust)' }}>✕ {t('vc_failed_title')}</div>
              {failKey ? <div style={{ fontSize: 14, lineHeight: 1.45 }}>{t(failKey)}</div> : null}
              {hasPending ? (
                <>
                  {audioUrl ? <audio controls src={audioUrl} style={{ width: '100%' }} /> : null}
                  <div className="t-mono-sm" style={{ fontSize: 12, color: 'var(--tx2)', lineHeight: 1.45 }}>{t('vc_failed_keep')}</div>
                </>
              ) : null}
              {confirmLose ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{t('vc_close_lose_confirm')}</div>
                  <button type="button" className="btn" style={{ minHeight: 44, borderColor: 'var(--rust)', color: 'var(--rust)' }} onClick={() => { pendingRef.current = null; setHasPending(false); dropRecovery(); onClose() }}>
                    {t('vc_close_anyway')}
                  </button>
                  <button type="button" className="btn ghost" style={{ minHeight: 44 }} onClick={() => setConfirmLose(false)}>
                    {t('cancel')}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}

          {phase === 'blocked' && micFailure ? (
            <div role="alert" data-testid="ring-b-voice-blocked" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--rust)' }}>{t('vc_blocked_title')}</div>
              <div style={{ fontSize: 14, lineHeight: 1.5 }}>{t(micFailureKey(micFailure))}</div>
              <details>
                <summary className="t-mono-sm" style={{ fontSize: 12, cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' }}>
                  {t('vc_perm_why_title')}
                </summary>
                <p className="t-mono-sm" style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--tx2)', margin: '4px 0 0' }}>{t('vc_perm_why_body')}</p>
              </details>
            </div>
          ) : null}

          {phase === 'saved' && saved ? (
            <div role="status" aria-live="polite" data-testid="ring-b-voice-saved" style={{ border: '2px solid var(--sage)', borderRadius: 12, padding: 14, display: 'flex', flexDirection: 'column', gap: 8, background: 'color-mix(in srgb, var(--sage) 10%, transparent)' }}>
              <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--sage)' }}>
                ✓ {saved.durationMs != null ? t('vc_saved_fmt').replace('{d}', formatVoiceDuration(saved.durationMs)) : t('vc_saved_text')}
              </div>
              <div className="t-mono-sm" style={{ fontSize: 12, color: 'var(--tx2)' }}>
                {t('vc_saved_where_fmt').replace('{when}', savedWhen)}
              </div>
              {audioUrl ? <audio controls src={audioUrl} style={{ width: '100%' }} data-testid="ring-b-voice-replay" /> : null}
              {stopReason === 'hidden' ? <div className="t-mono-sm" style={{ fontSize: 12, lineHeight: 1.45 }}>{t('vc_stopped_hidden')}</div> : null}
              {stopReason === 'size' ? <div className="t-mono-sm" style={{ fontSize: 12, lineHeight: 1.45 }}>{t('vc_stopped_size')}</div> : null}
            </div>
          ) : null}

          {phase === 'saved' || phase === 'text' ? (
            <DetailsFields
              t={t}
              heading={phase === 'saved' ? t('vc_details_heading') : null}
              details={details}
              setDetails={setDetails}
              interim={dictating ? interim : ''}
              dictating={dictating}
              dictationReady={dictationAvailability === 'ready'}
              onToggleDictation={() => void (dictating ? stopDictation() : startDictation())}
              onTranscriptTyped={() => {
                interimRef.current = ''
                setInterim('')
              }}
              oeuvreOptions={oeuvreOptions}
              picker={subjectPicker}
              textPicker={textPicker}
            />
          ) : null}
        </div>

        {!recording && phase !== 'starting' && phase !== 'saving' && phase !== 'recover' && !confirmLose ? (
          <div
            style={{
              position: 'sticky',
              bottom: 0,
              display: 'flex',
              gap: 8,
              padding: '10px 16px max(12px, env(safe-area-inset-bottom))',
              background: 'var(--bg1)',
              borderTop: '1px solid var(--bd)',
            }}
          >
            {phase === 'saved' ? (
              <>
                <button type="button" className="btn ghost" data-testid="ring-b-voice-new" style={footBtn(1)} disabled={detailsSaving} onClick={() => void newNote()}>
                  <span aria-hidden style={{ color: 'var(--rust)' }}>● </span>
                  {t('vc_new_note')}
                </button>
                <button ref={primaryRef} type="button" className="btn primary" data-testid="ring-b-voice-done" style={footBtn(1.4)} disabled={detailsSaving} onClick={() => void finish()}>
                  {detailsSaving ? t('voice_saving') : t('vc_done')}
                </button>
              </>
            ) : null}
            {phase === 'failed' ? (
              hasPending ? (
                <>
                  <button type="button" className="btn ghost" style={footBtn(1)} onClick={() => setConfirmLose(true)}>
                    {t('vc_discard_yes')}
                  </button>
                  <button ref={primaryRef} type="button" className="btn primary" data-testid="ring-b-voice-retry" style={footBtn(1.4)} onClick={() => void upload(false)}>
                    {t('vc_retry_upload')}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn ghost" style={footBtn(1)} onClick={onClose}>
                    {t('vc_close')}
                  </button>
                  <button ref={primaryRef} type="button" className="btn primary" style={footBtn(1.4)} onClick={() => void startRecording()}>
                    {t('vc_record_again')}
                  </button>
                </>
              )
            ) : null}
            {phase === 'blocked' ? (
              <>
                <button type="button" className="btn ghost" data-testid="ring-b-voice-write" style={footBtn(1)} onClick={enterTextMode}>
                  {t('vc_write_instead')}
                </button>
                <button ref={primaryRef} type="button" className="btn primary" data-testid="ring-b-voice-mic-retry" style={footBtn(1.4)} onClick={() => void startRecording()}>
                  {t('vc_retry')}
                </button>
              </>
            ) : null}
            {phase === 'text' ? (
              <>
                <button type="button" className="btn ghost" style={footBtn(1)} disabled={detailsSaving} onClick={() => void startRecording()}>
                  <span aria-hidden style={{ color: 'var(--rust)' }}>● </span>
                  {t('vc_record_instead')}
                </button>
                <button
                  ref={primaryRef}
                  type="button"
                  className="btn primary"
                  data-testid="ring-b-voice-save"
                  style={footBtn(1.4)}
                  disabled={detailsSaving || (!details.subject.trim() && !details.transcript.trim())}
                  onClick={() => void saveTextNote()}
                >
                  {detailsSaving ? t('voice_saving') : t('vc_save_text')}
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>
      {guard.unsavedDialog}
      <style>{`
        @keyframes vc-pulse { 0% { box-shadow: 0 0 0 0 rgba(200,40,40,0.55) } 70% { box-shadow: 0 0 0 22px rgba(200,40,40,0) } 100% { box-shadow: 0 0 0 0 rgba(200,40,40,0) } }
        @keyframes vc-blink { 50% { opacity: 0.25 } }
        @keyframes vc-spin { to { transform: rotate(360deg) } }
        .vc-spin { animation: vc-spin 0.9s linear infinite }
        @media (prefers-reduced-motion: reduce) { .vc-spin, .vc-pulse, .vc-blink { animation: none !important } }
      `}</style>
    </div>
  )
}

function appendText(prev: string, bit: string): string {
  const chunk = bit.trim()
  if (!chunk) return prev
  if (!prev) return chunk
  const join = prev.endsWith(' ') || prev.endsWith('\n') ? '' : ' '
  return `${prev}${join}${chunk}`
}

type TFn = (key: DictKey) => string

function RecordingPanel({
  t,
  recording,
  elapsedMs,
  bytes,
  levels,
  permHint,
  confirmDiscard,
  onStop,
  onAskDiscard,
  onKeep,
  onDiscard,
  stopRef,
  live,
  paused,
  keptMs,
  keepFailed,
  onPause,
  onResume,
}: {
  t: TFn
  recording: boolean
  elapsedMs: number
  bytes: number
  levels: number[]
  permHint: boolean
  confirmDiscard: boolean
  onStop: () => void
  onAskDiscard: () => void
  onKeep: () => void
  onDiscard: () => void
  stopRef: RefObject<HTMLButtonElement | null>
  /** Live words while recording; null when the browser can't. */
  live: { on: boolean; failed: boolean; text: string; onToggle: () => void } | null
  /** Pause / resume the same note (the screen stays on, wake lock held). */
  paused: boolean
  /** Length already written to the phone (null: nothing yet); `keepFailed`: the phone refused the last write. */
  keptMs: number | null
  keepFailed: boolean
  onPause: () => void
  onResume: () => void
}) {
  const noData = recording && elapsedMs > 2000 && bytes === 0
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: '8px 0' }}>
      <div role="status" aria-live="polite" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15, fontWeight: 600 }}>
        <span
          aria-hidden
          className={recording ? 'vc-blink' : undefined}
          style={{ width: 12, height: 12, borderRadius: '50%', background: recording ? '#c82828' : 'var(--tx3)', animation: recording ? 'vc-blink 1.2s ease-in-out infinite' : undefined }}
        />
        {recording ? t('vc_recording') : t('vc_starting')}
      </div>
      <div
        className="t-mono-sm"
        data-testid="ring-b-voice-timer"
        style={{ fontSize: 44, fontVariantNumeric: 'tabular-nums', letterSpacing: 1, lineHeight: 1, color: recording ? 'var(--tx)' : 'var(--tx3)' }}
      >
        {formatVoiceDuration(elapsedMs)}
      </div>
      <div
        role="meter"
        aria-label={t('vc_level_aria')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round((levels[levels.length - 1] ?? 0) * 100)}
        style={{ display: 'flex', alignItems: 'center', gap: 3, height: 40, width: '100%', maxWidth: 280, justifyContent: 'center' }}
      >
        {levels.map((lv, i) => (
          <span
            key={i}
            style={{
              flex: 1,
              maxWidth: 8,
              borderRadius: 2,
              height: `${Math.max(8, Math.round(lv * 100))}%`,
              background: recording ? '#c82828' : 'var(--bd)',
              opacity: recording ? 0.35 + lv * 0.65 : 1,
            }}
          />
        ))}
      </div>
      <button
        ref={stopRef}
        type="button"
        data-testid="ring-b-voice-record-toggle"
        aria-label={t('vc_stop_save')}
        disabled={!recording}
        onClick={onStop}
        className={recording ? 'vc-pulse' : undefined}
        style={{
          width: 96,
          height: 96,
          borderRadius: '50%',
          border: '4px solid var(--bg1)',
          outline: '3px solid #c82828',
          background: '#c82828',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: recording ? 'pointer' : 'default',
          opacity: recording ? 1 : 0.55,
          animation: recording ? 'vc-pulse 1.6s ease-out infinite' : undefined,
        }}
      >
        <span aria-hidden style={{ width: 30, height: 30, borderRadius: recording ? 5 : '50%', background: '#fff' }} />
      </button>
      <div style={{ fontSize: 15, fontWeight: 600 }}>{recording ? t('vc_stop_save') : ' '}</div>
      {recording ? (
        <button
          type="button"
          className="btn ghost"
          data-testid="voice-pause-toggle"
          aria-pressed={paused}
          onClick={paused ? onResume : onPause}
          style={{ minHeight: 48, minWidth: 160, fontSize: 15 }}
        >
          {paused ? `▶ ${t('vc_resume')}` : `⏸ ${t('vc_pause')}`}
        </button>
      ) : null}
      {paused ? <div role="status" style={{ fontSize: 13, color: 'var(--tx2)' }}>{t('vc_paused')}</div> : null}
      <div className="t-mono-sm" style={{ fontSize: 12, color: noData ? 'var(--rust)' : 'var(--tx2)', minHeight: 16 }}>
        {noData ? t('vc_no_data') : recording ? t('vc_bytes_fmt').replace('{kb}', String(Math.round(bytes / 1024))) : ''}
      </div>
      {recording && (keepFailed || keptMs != null) ? (
        <div className="t-mono-sm" data-testid="voice-kept" data-kept-ms={keptMs ?? 0} style={{ fontSize: 12, color: keepFailed ? 'var(--rust)' : 'var(--tx2)', textAlign: 'center' }}>
          {keepFailed ? t('vc_kept_failed') : t('vc_kept_fmt').replace('{d}', formatVoiceDuration(keptMs ?? 0))}
        </div>
      ) : null}
      {permHint ? (
        <div style={{ fontSize: 14, lineHeight: 1.5, textAlign: 'center', padding: '0 8px', fontWeight: 600 }}>{t('vc_perm_hint')}</div>
      ) : null}
      {live ? (
        <div data-testid="ring-b-voice-live" style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {live.on ? (
            <div
              aria-live="polite"
              aria-label={t('vc_live_aria')}
              style={{ minHeight: 56, maxHeight: 120, overflowY: 'auto', border: '1px dashed var(--bd2)', borderRadius: 8, padding: '8px 10px', fontSize: 15, lineHeight: 1.45, color: live.text ? 'var(--tx)' : 'var(--tx3)', overflowWrap: 'anywhere' }}
            >
              {live.text || (live.failed ? t('vc_live_stopped') : t('vc_live_listening'))}
            </div>
          ) : null}
          {live.on && live.failed && live.text ? (
            <div className="t-mono-sm" style={{ fontSize: 11, color: 'var(--tx3)' }}>{t('vc_live_stopped')}</div>
          ) : null}
          <div style={{ display: 'flex', gap: 6, alignSelf: 'center', alignItems: 'center' }}>
            <button
              type="button"
              className="btn ghost sm"
              data-testid="ring-b-voice-live-toggle"
              aria-pressed={live.on}
              onClick={live.onToggle}
              style={{ minHeight: 44 }}
            >
              {live.on ? t('vc_live_off') : t('vc_live_on')}
            </button>
            <DictationLangToggle />
          </div>
        </div>
      ) : null}
      {recording ? (
        <div className="t-mono-sm" style={{ fontSize: 11, lineHeight: 1.45, color: 'var(--tx3)', textAlign: 'center', padding: '0 8px' }}>
          {t('vc_lock_hint')}
        </div>
      ) : null}
      {recording ? (
        confirmDiscard ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ fontSize: 13 }}>{t('vc_discard_confirm')}</span>
            <button type="button" className="btn sm" style={{ minHeight: 44, borderColor: 'var(--rust)', color: 'var(--rust)' }} onClick={onDiscard}>
              {t('vc_discard_yes')}
            </button>
            <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} onClick={onKeep}>
              {t('vc_keep_recording')}
            </button>
          </div>
        ) : (
          <button type="button" className="btn ghost sm" data-testid="ring-b-voice-cancel" style={{ minHeight: 44, minWidth: 120 }} onClick={onAskDiscard}>
            {t('vc_cancel')}
          </button>
        )
      ) : null}
    </div>
  )
}

function DetailsFields({
  t,
  heading,
  details,
  setDetails,
  interim,
  dictating,
  dictationReady,
  onToggleDictation,
  onTranscriptTyped,
  oeuvreOptions,
  picker,
  textPicker,
}: {
  t: TFn
  heading: string | null
  details: Details
  setDetails: Dispatch<SetStateAction<Details>>
  interim: string
  dictating: boolean
  dictationReady: boolean
  onToggleDictation: () => void
  onTranscriptTyped: () => void
  oeuvreOptions: { OeuvreID: number; Titre: string | null }[]
  /** The shared `#` / `@` picker on the subject (owned by the sheet: its links ride with the save). */
  picker: LinkPickerHandle
  /** The same picker on the words box. */
  textPicker: LinkPickerHandle
}) {
  const set = <K extends keyof Details>(k: K, v: Details[K]) => setDetails((d) => ({ ...d, [k]: v }))
  const chip = (active: boolean) => ({
    minHeight: 44,
    background: active ? 'var(--ac)' : 'var(--bg0)',
    color: active ? 'var(--bg1)' : 'var(--tx)',
    border: `1px solid ${active ? 'var(--ac)' : 'var(--bd)'}`,
  })
  const transcriptDisplay = dictating && interim ? appendText(details.transcript, interim) : details.transcript
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {heading ? <div className="t-label" style={{ marginBottom: 6 }}>{heading}</div> : null}
      <label className="t-label" style={{ display: 'block', marginBottom: 6 }} htmlFor="voice-note-subject">{t('voice_subject_label')}</label>
      <LinkedTextField
        picker={picker}
        lists={false}
        id="voice-note-subject"
        className="input"
        value={details.subject}
        onValue={(v) => set('subject', v)}
        placeholder={t('voice_subject_ph')}
        style={{ width: '100%', marginBottom: picker.popover || picker.chips ? 4 : 10, minHeight: 44, fontSize: 16 }}
      />
      {picker.popover}
      {picker.ask}
      {picker.chips ? <div style={{ marginBottom: 10 }}>{picker.chips}</div> : null}

      <label className="t-label" style={{ display: 'block', marginBottom: 6 }} htmlFor="voice-note-transcript">{t('voice_transcript_label')}</label>
      <LinkedTextField
        multiline
        picker={textPicker}
        id="voice-note-transcript"
        className="input"
        value={transcriptDisplay}
        onValue={(v) => {
          onTranscriptTyped()
          set('transcript', v)
        }}
        placeholder={t('voice_transcript_ph')}
        rows={3}
        aria-live={dictating ? 'polite' : undefined}
        style={{ width: '100%', marginBottom: 6, fontSize: 16, lineHeight: 1.5, minHeight: 80 }}
      />
      <div style={{ display: 'flex', gap: 6, alignSelf: 'flex-start', marginBottom: 10 }}>
        <button
          type="button"
          className="btn ghost sm"
          data-testid="ring-b-voice-dictate-toggle"
          aria-pressed={dictating}
          aria-label={dictating ? t('voice_dictate_stop_aria') : t('voice_dictate_start_aria')}
          onClick={onToggleDictation}
          disabled={!dictating && !dictationReady}
          style={{ minHeight: 44 }}
        >
          {dictating ? t('voice_dictate_stop') : t('voice_dictate_start')}
        </button>
        <DictationLangToggle disabled={dictating} />
      </div>

      {oeuvreOptions.length > 0 ? (
        <>
          <label className="t-label" style={{ display: 'block', marginBottom: 6 }} htmlFor="voice-note-work">{t('voice_link_work')}</label>
          <select
            id="voice-note-work"
            className="input"
            value={details.oeuvreId}
            onChange={(e) => set('oeuvreId', e.target.value)}
            style={{ width: '100%', marginBottom: 10, minHeight: 44, fontSize: 16 }}
            aria-label={t('voice_link_work')}
          >
            <option value="">{t('voice_link_work_none')}</option>
            {oeuvreOptions.map((o) => (
              <option key={o.OeuvreID} value={String(o.OeuvreID)}>
                {(o.Titre ?? '').trim() ? `${o.Titre} (#${o.OeuvreID})` : `#${o.OeuvreID}`}
              </option>
            ))}
          </select>
        </>
      ) : null}

      <div className="t-label" style={{ marginBottom: 6 }}>{t('voice_next_action_label')}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {NEXT_ACTIONS.map((action) => (
          <button key={action} type="button" className="btn sm" aria-pressed={details.nextAction === action} onClick={() => set('nextAction', action)} style={chip(details.nextAction === action)}>
            {t(nextActionLabelKey(action))}
          </button>
        ))}
      </div>
    </div>
  )
}
