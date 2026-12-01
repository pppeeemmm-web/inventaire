'use client'

// An idea named in a record: « ✦ title » (Kaizen #68, Pem 30/11: « show me what this idea is about, because sometimes the
// title is obscure… roughly the same as the works »). The same gesture as a work (WorkRef): hover ~300 ms on a desk,
// hold ~450 ms on a phone shows a small card — its work's cover when it has one, its title and its glimpse (the first
// line of its description, else its notes: lib/ideas/glimpse.ts). A click / tap still opens the idea. The glimpse and
// cover come with the record's own read (the Journal day read), never fetched here.
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { thumbUrl } from '@/lib/data'

const HOVER_MS = 300
const HOLD_MS = 450
const MOVE_PX = 10
const CARD_W = 280

export type IdeaRefData = { id: string; title: string | null; glimpse?: string | null; cover?: string | null }

type Open = { mode: 'hover'; rect: DOMRect } | { mode: 'hold' }

export function IdeaRef({ idea, style, testId }: { idea: IdeaRefData; style?: CSSProperties; testId?: string }) {
  // Kaizen #76: a card with only the title would repeat the chip — it opens only when there is a cover or a glimpse to show.
  const hasCard = Boolean(idea.cover || idea.glimpse)
  const [open, setOpen] = useState<Open | null>(null)
  const timer = useRef<number | null>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const swallowClick = useRef(false)
  const anchor = useRef<HTMLAnchorElement | null>(null)

  const clear = () => {
    if (timer.current != null) window.clearTimeout(timer.current)
    timer.current = null
  }
  const show = useCallback(
    (mode: 'hover' | 'hold') => {
      if (!hasCard) return
      if (mode === 'hold') return setOpen({ mode: 'hold' })
      const r = anchor.current?.getBoundingClientRect()
      if (r) setOpen({ mode: 'hover', rect: r })
    },
    [hasCard],
  )

  // A tap anywhere else closes the held card.
  useEffect(() => {
    if (open?.mode !== 'hold') return
    const close = () => setOpen(null)
    const tid = window.setTimeout(() => document.addEventListener('pointerdown', close, { once: true }), 0)
    return () => {
      window.clearTimeout(tid)
      document.removeEventListener('pointerdown', close)
    }
  }, [open])
  useEffect(() => clear, [])

  const title = idea.title ?? '—'
  const cover = idea.cover ? thumbUrl(idea.cover) : null

  let place: CSSProperties = {}
  if (open?.mode === 'hover' && typeof window !== 'undefined') {
    const r = open.rect
    const left = Math.max(8, Math.min(r.left, window.innerWidth - CARD_W - 8))
    // Below the chip when there is room, else above it.
    place = window.innerHeight - r.bottom > 220 ? { top: r.bottom + 6, left } : { bottom: window.innerHeight - r.top + 6, left }
  } else if (open?.mode === 'hold') {
    place = { left: 12, right: 12, bottom: 'max(84px, calc(env(safe-area-inset-bottom) + 84px))' }
  }

  return (
    <>
      <Link
        ref={anchor}
        href={`/atelier/concepts?concept=${idea.id}`}
        data-testid={testId}
        aria-label={idea.glimpse ? `${title} — ${idea.glimpse}` : title}
        style={{ WebkitTouchCallout: 'none', ...style }}
        onPointerEnter={(e) => {
          if (e.pointerType !== 'mouse' || !hasCard) return
          clear()
          timer.current = window.setTimeout(() => show('hover'), HOVER_MS)
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== 'mouse') return
          clear()
          if (open?.mode === 'hover') setOpen(null)
        }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse' || !hasCard) return
          start.current = { x: e.clientX, y: e.clientY }
          clear()
          timer.current = window.setTimeout(() => {
            swallowClick.current = true
            show('hold')
          }, HOLD_MS)
        }}
        onPointerMove={(e) => {
          if (!start.current) return
          if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > MOVE_PX) {
            clear()
            start.current = null
          }
        }}
        onPointerUp={() => {
          clear()
          start.current = null
        }}
        onPointerCancel={() => {
          clear()
          start.current = null
        }}
        onContextMenu={(e) => {
          if (open?.mode === 'hold' || swallowClick.current) e.preventDefault()
        }}
        onClick={(e) => {
          if (swallowClick.current) {
            e.preventDefault()
            swallowClick.current = false
          }
        }}
      >
        ✦ {title}
      </Link>
      {open && hasCard && typeof document !== 'undefined'
        ? createPortal(
            <div
              data-testid="idea-glimpse-card"
              role="tooltip"
              style={{
                position: 'fixed',
                zIndex: 400,
                width: open.mode === 'hover' ? CARD_W : undefined,
                ...place,
                display: 'flex',
                gap: 10,
                padding: 10,
                background: 'var(--bg1)',
                border: '1px solid var(--bd)',
                borderRadius: 10,
                boxShadow: '0 8px 24px rgba(0,0,0,.18)',
                pointerEvents: 'none',
              }}
            >
              {cover ? (
                // eslint-disable-next-line @next/next/no-img-element -- R2 thumbnail of the idea's work
                <img src={cover} alt="" width={64} height={64} style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 6, flexShrink: 0 }} />
              ) : null}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--tx)', overflowWrap: 'anywhere' }}>✦ {title}</div>
                {idea.glimpse ? (
                  <div data-testid="idea-glimpse-text" style={{ fontSize: 12, color: 'var(--tx3)', marginTop: 4, overflowWrap: 'anywhere' }}>
                    {idea.glimpse}
                  </div>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

/** The glimpse as one quiet line under an idea's title (the ✦ guess, the side panel, the picker): two lines at most. */
export function IdeaGlimpseLine({ glimpse, testId }: { glimpse: string | null | undefined; testId?: string }) {
  if (!glimpse) return null
  return (
    <span
      data-testid={testId}
      style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', fontSize: 12, color: 'var(--tx3)', lineHeight: 1.35, overflowWrap: 'anywhere' }}
    >
      {glimpse}
    </span>
  )
}
