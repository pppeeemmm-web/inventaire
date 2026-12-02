'use client'

// The ✦ suggestion preview (F3 « a thing says what it is »): wraps the row's name. Desk: hover ~300 ms opens a small card;
// phone: the first tap opens it and a second tap goes through to the link (open on top). The text is read when the card
// opens, never when the list loads (PRINCIPLES 5, G5): `fetchSuggestionPreview`, one read, cached per suggestion.
// Used by the Journal day panel, the Journal stream and the phone's Today suggestions — one piece, not three copies.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { fetchSuggestionPreview, type SuggestionPreviewData, type SuggestionKind } from '@/app/atelier/(portal)/journal/suggestion-preview-actions'
import { useI18n } from '@/lib/i18n/context'
import { thumbUrl } from '@/lib/data'
import { ImageLoupe } from '@/components/atelier/ImageLoupe'

export type SuggestionRef = { workId?: number | null; conceptId?: string | null; contactId?: number | null }

const HOVER_MS = 300
const CARD_W = 300
const cache = new Map<string, SuggestionPreviewData | 'error'>()

const keyOf = (r: SuggestionRef) => (r.workId != null ? `w${r.workId}` : r.contactId != null ? `c${r.contactId}` : `i${r.conceptId ?? ''}`)
const kindOf = (r: SuggestionRef): SuggestionKind => (r.workId != null ? 'work' : r.contactId != null ? 'person' : 'idea')

export function SuggestionPreview({ target, testId, style, disabled, children }: { target: SuggestionRef; testId?: string; style?: CSSProperties; /** Not admin, or nothing to read: the row stays a plain link. */ disabled?: boolean; children: ReactNode }) {
  const { t } = useI18n()
  const off = !!disabled || (target.workId == null && target.contactId == null && !target.conceptId)
  const key = keyOf(target)
  const kind = kindOf(target)
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<SuggestionPreviewData | 'error' | null>(() => cache.get(key) ?? null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const anchor = useRef<HTMLSpanElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const touchOpened = useRef(false)

  const clear = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
  }
  useEffect(() => clear, [])

  const load = useCallback(() => {
    const hit = cache.get(key)
    if (hit) return setData(hit)
    fetchSuggestionPreview(target)
      .then((res) => {
        const v = 'error' in res ? 'error' : res
        if (v !== 'error') cache.set(key, v)
        setData(v)
      })
      .catch(() => setData('error'))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const show = () => {
    setOpen(true)
    load()
  }
  const hide = () => {
    clear()
    touchOpened.current = false
    setOpen(false)
  }

  // Place the card under the name, kept inside the screen (375 px: nothing clipped), above it when there is no room below.
  useLayoutEffect(() => {
    if (!open || !anchor.current) return
    const r = anchor.current.getBoundingClientRect()
    const w = Math.min(CARD_W, window.innerWidth - 16)
    const h = card.current?.offsetHeight ?? 140
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8))
    const below = r.bottom + 6
    const top = below + h > window.innerHeight - 8 && r.top - h - 6 > 8 ? r.top - h - 6 : below
    setPos({ left, top })
  }, [open, data])

  // Phone: a tap anywhere else closes it; Escape closes too.
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => {
      const n = e.target as Node
      if (anchor.current?.contains(n) || card.current?.contains(n)) return
      hide()
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && hide()
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    window.addEventListener('scroll', hide, true)
    window.addEventListener('resize', hide)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('scroll', hide, true)
      window.removeEventListener('resize', hide)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const onEnter = (e: { pointerType?: string }) => {
    if (off || e.pointerType === 'touch') return
    clear()
    timer.current = setTimeout(show, HOVER_MS)
  }
  const onLeave = (e: { pointerType?: string }) => {
    if (e.pointerType === 'touch') return
    clear()
    timer.current = setTimeout(hide, 120)
  }
  // First tap = the card; second tap (card open) = the link. A mouse click is never held back.
  const onClickCapture = (e: MouseEvent) => {
    const touch = (e.nativeEvent as PointerEvent).pointerType === 'touch' || (e.nativeEvent as PointerEvent).pointerType === 'pen' || (e.detail === 0 ? false : !window.matchMedia('(hover: hover)').matches)
    if (off || !touch) return
    if (!open) {
      e.preventDefault()
      e.stopPropagation()
      touchOpened.current = true
      show()
    }
  }

  const d = data && data !== 'error' ? data : null
  const img = d?.image ? thumbUrl(d.image) : null
  const lines: CSSProperties = { display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }

  return (
    <span
      ref={anchor}
      data-testid={testId}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      onClickCapture={onClickCapture}
      style={{ display: 'inline-flex', minWidth: 0, maxWidth: '100%', ...style }}
    >
      {children}
      {open && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={card}
              role="dialog"
              aria-label={t(`sp_kind_${kind}` as never)}
              data-testid="suggestion-preview"
              onClick={(e) => e.stopPropagation()}
              onPointerEnter={() => clear()}
              onPointerLeave={onLeave}
              style={{
                position: 'fixed',
                left: pos?.left ?? -9999,
                top: pos?.top ?? 0,
                width: Math.min(CARD_W, typeof window === 'undefined' ? CARD_W : window.innerWidth - 16),
                zIndex: 1200,
                background: 'var(--bg1)',
                border: '1px solid var(--bd)',
                borderRadius: 8,
                boxShadow: '0 6px 24px rgba(0,0,0,.18)',
                padding: '10px 12px',
                fontSize: 14,
                lineHeight: 1.45,
                color: 'var(--tx)',
              }}
            >
              <div className="t-mono-sm" style={{ fontSize: 11, color: 'var(--tx3)', marginBottom: 4 }}>
                {t(`sp_kind_${kind}` as never)}
              </div>
              {data === 'error' ? (
                <span style={{ color: 'var(--rust)' }}>{t('sp_error')}</span>
              ) : !d ? (
                <span style={{ color: 'var(--tx3)' }}>{t('sp_loading')}</span>
              ) : (
                <>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                    {img && d.image ? (
                      <ImageLoupe file={d.image} alt={d.title ?? ''} style={{ flex: 'none' }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={img} alt="" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 4, display: 'block', background: 'var(--bg3)' }} />
                      </ImageLoupe>
                    ) : null}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{d.title ?? '—'}</div>
                      {d.meta ? <div style={{ color: 'var(--tx3)', fontSize: 12 }}>{d.meta}</div> : null}
                    </div>
                  </div>
                  {d.text ? <p style={{ margin: '6px 0 0', color: 'var(--tx2)', ...lines }}>{d.text}</p> : d.kind !== 'work' ? <p style={{ margin: '6px 0 0', color: 'var(--tx3)', fontSize: 13 }}>{t('sp_no_text')}</p> : null}
                </>
              )}
              <p style={{ margin: '8px 0 0', color: 'var(--tx3)', fontSize: 12 }}>
                ✦ {t(`sp_reason_${kind}` as never)}
                {touchOpened.current ? ` ${t('sp_tap_again')}` : ''}
              </p>
            </div>,
            document.body,
          )
        : null}
    </span>
  )
}
