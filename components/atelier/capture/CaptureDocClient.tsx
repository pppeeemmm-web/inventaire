'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState, useTransition, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { toast } from '@/lib/ui/toast'
import { submitDocScanCapture } from '@/app/atelier/capture/actions'
import { takePendingCaptureFiles } from '@/lib/pending-capture-files'

type Shot = { id: string; file: File; preview: string; /** Quarter turns to the right asked by a tap on the page. */ turns: number }

/**
 * One page as it is sent: decoded the way the thumbnail shows it (an `<img>` applies the photo's own orientation
 * on every iPhone), turned by the quarter turns asked, long side 1600 px (enough to read a document), JPEG.
 */
async function prepareScanPage(shot: Shot): Promise<File> {
  const img = new Image()
  img.src = shot.preview
  await img.decode()
  const turns = ((shot.turns % 4) + 4) % 4
  const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = turns % 2 ? h : w
  canvas.height = turns % 2 ? w : h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((turns * Math.PI) / 2)
  ctx.drawImage(img, -w / 2, -h / 2, w, h)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!blob) throw new Error('encode')
  return new File([blob], `${shot.id}.jpg`, { type: 'image/jpeg' })
}

export function CaptureDocClient() {
  const { t } = useI18n()
  const narrow = useMediaQuery('(max-width: 767px)')
  const router = useRouter()
  const [busy, startBusy] = useTransition()
  const [title, setTitle] = useState('')
  const [shots, setShots] = useState<Shot[]>([])

  const addFiles = useCallback((files: File[]) => {
    const added: Shot[] = []
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue
      added.push({ id: crypto.randomUUID(), file: f, preview: URL.createObjectURL(f), turns: 0 })
    }
    if (added.length) setShots((prev) => [...prev, ...added].slice(0, 24))
  }, [])

  // On the desk (no camera): pictures can also be pasted (Ctrl+V) or dropped on the page (Kaizen #94: « nothing happening »).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'))
      if (files.length) {
        e.preventDefault()
        addFiles(files)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [addFiles])

  const onFiles = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files
    if (!list?.length) return
    addFiles(Array.from(list))
    e.target.value = ''
  }, [addFiles])

  // Pictures picked in the phone capture box (📄) arrive with the navigation (lib/pending-capture-files.ts).
  useEffect(() => {
    addFiles(takePendingCaptureFiles())
  }, [addFiles])

  const turnShot = (id: string) => setShots((prev) => prev.map((s) => (s.id === id ? { ...s, turns: (s.turns + 1) % 4 } : s)))

  const removeShot = (id: string) => {
    setShots((prev) => {
      const s = prev.find((x) => x.id === id)
      if (s) URL.revokeObjectURL(s.preview)
      return prev.filter((x) => x.id !== id)
    })
  }

  const submit = () => {
    if (shots.length === 0) {
      toast.error(t('capture_doc_err_empty'))
      return
    }
    startBusy(async () => {
      const fd = new FormData()
      fd.set('title', title)
      // The desk goes back to its Journal, the phone to its day (the door knows only these two).
      fd.set('back', narrow ? 'hub' : 'journal')
      // Each page is shrunk and turned on the phone, exactly as its thumbnail shows it, then stay under Vercel's
      // 4.5 MB request limit: too many pages at once → say so instead of a blank error 413 (TODO §0, 2026-11-18).
      let total = 0
      for (const s of shots) {
        // A page the phone cannot redraw goes as it is, unless a turn was asked: then it is refused, not sent sideways.
        let small: File
        try {
          small = await prepareScanPage(s)
        // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: a turned page is refused with a toast, an unturned one goes as taken (the server still applies the photo's orientation)
        } catch (e) {
          if (s.turns % 4) {
            toast.error(t('capture_doc_err_turn'))
            return
          }
          console.warn('[capture doc] page sent as taken', e)
          small = s.file
        }
        total += small.size
        fd.append('files', small)
      }
      if (total > 4_200_000) {
        toast.error(t('capture_doc_err_too_big'))
        return
      }
      const res = await submitDocScanCapture(fd)
      if ('error' in res) {
        toast.error(`${t('error_prefix')} ${res.error}`)
        return
      }
      // Said on the day's page the phone goes back to (an in-app move: the message stays on screen).
      if (res.queued) toast.success(t('capture_doc_ok_queued'))
      else toast.error(t('capture_doc_ok_not_queued'))
      router.push(res.href)
    })
  }

  const inputStyle: CSSProperties = {
    minHeight: 44,
    fontSize: 16,
    width: '100%',
    boxSizing: 'border-box',
    padding: '10px 12px',
    border: '1px solid var(--bd)',
    borderRadius: 6,
    background: 'var(--bg0)',
    color: 'var(--tx)',
  }

  return (
    <main
      data-testid="capture-doc-root"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        addFiles(Array.from(e.dataTransfer.files))
      }}
      style={{
        padding: 'max(16px, env(safe-area-inset-top)) 16px max(80px, calc(24px + env(safe-area-inset-bottom)))',
        maxWidth: 560,
        margin: '0 auto',
      }}
    >
      <h1 className="serif" style={{ fontSize: 22, marginBottom: 8 }}>{t('capture_doc_title')}</h1>
      <p className="t-mono-sm" style={{ fontSize: 12, color: 'var(--tx2)', lineHeight: 1.5, marginBottom: 16 }}>
        {t('capture_doc_intro')}
      </p>

      <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, marginBottom: 12 }}>
        <span>{t('capture_doc_title_label')}</span>
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} style={inputStyle} />
      </label>

      <label
        className="btn ghost"
        style={{
          minHeight: 44,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 16,
          cursor: 'pointer',
          position: 'relative',
        }}
      >
        <span>{t('capture_doc_add_shot')}</span>
        <input
          type="file"
          accept="image/*"
          multiple
          capture={undefined}
          onChange={onFiles}
          style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
          aria-label={t('capture_doc_add_shot')}
        />
      </label>

      {shots.length === 0 ? (
        <p role="status" data-testid="capture-doc-empty" className="t-mono-sm" style={{ fontSize: 12, color: 'var(--tx2)', margin: '0 0 12px', lineHeight: 1.5 }}>
          {t('capture_doc_empty_hint')}
        </p>
      ) : null}
      {shots.length > 0 ? (
        <>
          <div className="t-eyebrow" style={{ marginBottom: 4 }}>{t('capture_doc_shots_heading')}</div>
          <p className="t-mono-sm" style={{ fontSize: 12, color: 'var(--tx2)', margin: '0 0 8px' }}>{t('capture_doc_turn_hint')}</p>
        </>
      ) : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {shots.map((s, i) => (
          <div key={s.id} style={{ position: 'relative', width: 104, height: 104 }}>
            <button
              type="button"
              onClick={() => turnShot(s.id)}
              aria-label={t('capture_doc_turn_aria').replace('{n}', String(i + 1))}
              data-testid="capture-doc-page"
              data-turns={s.turns}
              style={{ width: 104, height: 104, padding: 0, border: '1px solid var(--bd)', borderRadius: 4, background: 'var(--bg0)', overflow: 'hidden', cursor: 'pointer' }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.preview} alt="" style={{ width: 104, height: 104, objectFit: 'contain', transform: `rotate(${s.turns * 90}deg)`, transition: 'transform .15s' }} />
            </button>
            <button
              type="button"
              aria-label={t('delete')}
              onClick={() => removeShot(s.id)}
              style={{
                position: 'absolute',
                top: 2,
                right: 2,
                width: 28,
                height: 28,
                minHeight: 28,
                borderRadius: 999,
                border: 'none',
                background: 'rgba(0,0,0,0.55)',
                color: '#fff',
                fontSize: 14,
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>

      <button
        type="button"
        className="btn primary"
        style={{
          minHeight: 44,
          width: '100%',
          position: 'sticky',
          bottom: 'max(12px, env(safe-area-inset-bottom))',
        }}
        disabled={busy || shots.length === 0}
        data-testid="capture-doc-submit"
        onClick={submit}
      >
        {t('capture_doc_submit')}
      </button>

      <Link href={narrow ? '/hub' : '/atelier/journal'} className="btn ghost" data-testid="capture-doc-back" style={{ minHeight: 44, marginTop: 12, display: 'block', textAlign: 'center' }}>
        {narrow ? t('field_stub_cta_hub') : t('capture_doc_back_journal')}
      </Link>
    </main>
  )
}
