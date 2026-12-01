'use client'

// « 📷 Couverture » in the book form (docs/archive/design/2026-12-01/BookCover.scope.md §1, §6). A photo of the cover goes to the server
// door `sendBookCover` (the Vault + one job for the studio PC), then this field asks every 4 s (its own job only, `readBookCover`)
// for up to 3 minutes. The reading is a SUGGESTION: the form fills only its empty fields (`onRead`) and nothing is saved until
// Enregistrer. This component never writes a book; it only says what is happening, in words.

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { downscaleImageFileForMobileIfNeeded } from '@/lib/mobile/image-upload-client'
import { isUnreadable, type CoverReading } from '@/lib/library/cover-reading'
import { readBookCover, sendBookCover } from '@/app/atelier/(portal)/library/cover-actions'
import { startAgentHere } from '@/components/journal/PcTray'
import type { DictKey } from '@/lib/i18n/dictionary'

const POLL_MS = 4000
const GIVE_UP_MS = 3 * 60_000

type Phase = 'idle' | 'sending' | 'reading' | 'done' | 'nothing_new' | 'timeout' | 'late' | 'unreadable' | 'error'

const btnSt: CSSProperties = { minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }

export function BookCoverField({
  storedUrl,
  onRead,
}: {
  /** The signed link of the cover the book already keeps (null = none). */
  storedUrl: string | null
  /** The reading came back: fill the empty fields; answer true when something was filled. `key` is the cover photo's. */
  onRead: (r: { key: string; reading: CoverReading; unreadable: boolean }) => Promise<boolean>
}) {
  const { t } = useI18n()
  const desk = !useMediaQuery('(max-width: 767px)')
  const [phase, setPhase] = useState<Phase>('idle')
  const [errorWord, setErrorWord] = useState<string>('')
  const [preview, setPreview] = useState<string | null>(null)
  const alive = useRef(true)
  const run = useRef(0)
  const previewRef = useRef<string | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const onReadRef = useRef(onRead)
  onReadRef.current = onRead

  useEffect(() => {
    alive.current = true
    return () => {
      // Stop polling when the form goes away (a reading that comes back later is simply not used).
      alive.current = false
      if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    }
  }, [])

  async function pick(file: File) {
    const mine = ++run.current
    if (previewRef.current) URL.revokeObjectURL(previewRef.current)
    const url = URL.createObjectURL(file)
    previewRef.current = url
    setPreview(url)
    setErrorWord('')
    setPhase('sending')
    // Transport only: a Server Action body is capped at 4.5 MB on Vercel (the server stores its own AVIF).
    const small = await downscaleImageFileForMobileIfNeeded(file, true, 2100)
    const fd = new FormData()
    fd.set('file', small)
    const sent = await sendBookCover(fd).catch(() => ({ error: 'upload' as const }))
    if (!alive.current || mine !== run.current) return
    if ('error' in sent) {
      setErrorWord(sent.error)
      setPhase('error')
      return
    }
    setPhase('reading')
    const started = Date.now()
    for (;;) {
      await new Promise((r) => setTimeout(r, POLL_MS))
      if (!alive.current || mine !== run.current) return
      const res = await readBookCover(sent.jobId).catch(() => null)
      if (!alive.current || mine !== run.current) return
      if (res && (res.status === 'done' || res.status === 'failed' || res.status === 'gone')) {
        if (res.status === 'done') {
          const unreadable = isUnreadable(res.reading)
          const filled = await onReadRef.current({ key: sent.key, reading: res.reading, unreadable })
          if (!alive.current || mine !== run.current) return
          setPhase(unreadable ? 'unreadable' : filled ? 'done' : 'nothing_new')
        } else {
          setPhase(res.status === 'failed' && res.late ? 'late' : 'timeout')
        }
        return
      }
      if (Date.now() - started > GIVE_UP_MS) {
        setPhase('timeout')
        return
      }
    }
  }

  const shown = preview ?? storedUrl
  const line: string =
    phase === 'sending' ? t('bk_cover_sending')
    : phase === 'reading' ? t('bk_cover_reading')
    : phase === 'done' ? t('bk_cover_done')
    : phase === 'nothing_new' ? t('bk_cover_nothing_new')
    : phase === 'timeout' ? t('bk_cover_timeout')
    : phase === 'late' ? t('bk_cover_late')
    : phase === 'unreadable' ? t('bk_cover_unreadable')
    : phase === 'error' ? t(`bk_cover_error_${['auth', 'too_large', 'invalid_format', 'queue'].includes(errorWord) ? errorWord : 'upload'}` as DictKey)
    : ''
  const busy = phase === 'sending' || phase === 'reading'

  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }} data-testid="book-cover-field">
      {shown ? (
        // eslint-disable-next-line @next/next/no-img-element -- a signed Vault link or a local blob: next/image cannot optimise either
        <img src={shown} alt={t('bk_cover_alt')} data-testid="book-cover-thumb" style={{ width: 56, height: 80, objectFit: 'cover', borderRadius: 4, border: '1px solid var(--bd)', flex: 'none' }} />
      ) : null}
      <div style={{ display: 'grid', gap: 6, minWidth: 0, flex: 1 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn ghost sm" disabled={busy} onClick={() => fileRef.current?.click()} data-testid="book-cover-btn" style={btnSt}>
            {shown ? t('bk_cover_change') : t('bk_cover_btn')}
          </button>
          {/* PC off: on the desk the agent can be started from here, as the Journal tray does (pem-ai: link). */}
          {desk && (phase === 'reading' || phase === 'timeout' || phase === 'late') ? (
            <button type="button" className="btn ghost sm" onClick={startAgentHere} data-testid="book-cover-run-pc" style={btnSt}>
              {t('bk_cover_run_pc')}
            </button>
          ) : null}
        </div>
        {line ? (
          <div role="status" aria-live="polite" data-testid="book-cover-status" data-phase={phase} style={{ fontSize: 12.5, color: phase === 'error' ? 'var(--danger, #c0392b)' : 'var(--tx3)', overflowWrap: 'anywhere' }}>
            {line}
          </div>
        ) : null}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="book-cover-input"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void pick(f)
        }}
      />
    </div>
  )
}
