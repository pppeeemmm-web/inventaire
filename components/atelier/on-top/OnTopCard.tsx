'use client'

// F6 « open on top, never away » (Pem 2026-12-02: « the box comes to you »; scope sheet
// docs/design/2026-12-02/OpenOnTopSlice1.scope.md, lines G1–G6, C2, C4, C5, C7). ONE frame for a work and a person.
//
// - Desk: a side card on the right (~45 %), the page beside it NOT dimmed and still usable; drag it by its header,
//   fold it to a strip at the edge (Alt + ↓), bring it back (Alt + ↑ or a click on the strip).
// - Phone: a sheet from the bottom (~85 %), the page's top line still visible; pull it down to a 64 px peek strip,
//   pull it up (or tap the strip) to bring it back.
// - Closing: ×, Esc, a tap outside (desk: on a plain part of the page; phone: on the visible top), phone Back.
//   Each closes ONLY the top card and always through `onCloseAttempt` = the record's own unsaved guard.
// - Two deep (G6): the second card sits lower so the first one's header stays visible.
// - Liquid (Pem 02/12, screens are containers on a grid): one container whose content reflows from 45 % down to
//   the strip; folded or lowered, the content stays mounted (nothing typed is lost).
// - Its own layer: portaled to `document.body`, z-order below. No `transform` / `filter` on the frame: the
//   records render their unsaved dialogs as `position: fixed` children, which a transformed parent would trap.

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useEscapeClose } from '@/hooks/useEscapeClose'
import { useI18n } from '@/lib/i18n/context'
import { useMediaQuery } from '@/lib/useMediaQuery'

/**
 * The card layer. Above the phone chrome (input bar 50, selection dock 75, the « connecté » pill 120); below every
 * body-portaled modal and picker (`PEM_Z_INDEX.modal` 152), the voice sheet (155: a recording is never covered),
 * the new-contact modal (200), the loupe (400) and the unsaved dialogs (99999). Depth 1 = base + step.
 */
export const ON_TOP_Z = { base: 130, step: 4 } as const
/** Desk: how far the second card sits below the first (its header stays visible). Phone: same idea on the sheet. */
const DEPTH_OFFSET_DESK = 60
const DEPTH_OFFSET_PHONE = 56
const PEEK_H = 64
const DESK_MARGIN = 16

// ── The stack of open cards (one registry for every mount: provider, work drawer, Bureau IA) ──────────────
let stack: string[] = []
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
function pushCard(key: string) {
  stack = [...stack.filter((k) => k !== key), key]
  emit()
}
function dropCard(key: string) {
  stack = stack.filter((k) => k !== key)
  emit()
}
function useStack(): string[] {
  return useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => stack,
    () => stack,
  )
}
/** Phone Back steps waiting to be taken off (see C5 below), by card. */
const pendingBack = new Map<string, number>()

const INTERACTIVE = 'a[href],button,input,textarea,select,label,summary,[contenteditable="true"],[role="button"],[role="link"],[role="menuitem"],[role="option"],[role="checkbox"],[role="tab"]'

export type OnTopCardProps = {
  kind: 'work' | 'person'
  /** F3: the card says what it is — « #123 Titre » / the person's name. */
  title: ReactNode
  /** Plain text of the title (strip, aria-label). */
  titleText: string
  /** Picture on the phone peek strip. */
  thumb?: string | null
  /** The real link (Ctrl-click form): « open in a tab ». */
  tabHref?: string
  /** The record's own guarded close (Save / Discard / Cancel when dirty). */
  onCloseAttempt: () => void
  /** The work card's ⤢ (wider on desk). */
  wide?: boolean
  testId?: string
  /** `scroll` (default): the card body scrolls, with side padding. `fill`: the record scrolls itself (contact editor). */
  body?: 'scroll' | 'fill'
  children: ReactNode
}

export function OnTopCard({ kind, title, titleText, thumb, tabHref, onCloseAttempt, wide = false, testId, body = 'scroll', children }: OnTopCardProps) {
  const { t } = useI18n()
  const narrow = useMediaQuery('(max-width: 767px)')
  const key = useId()
  const cards = useStack()
  const depthRaw = cards.indexOf(key)
  const depth = depthRaw < 0 ? cards.length : depthRaw
  const isTop = depthRaw >= 0 && depthRaw === cards.length - 1
  const z = ON_TOP_Z.base + depth * ON_TOP_Z.step

  const rootRef = useRef<HTMLDivElement | null>(null)
  const closeRef = useRef(onCloseAttempt)
  closeRef.current = onCloseAttempt
  const close = useCallback(() => closeRef.current(), [])

  const [folded, setFolded] = useState(false)
  /** Desk: where the card was dragged to (null = docked on the right). */
  const [pos, setPos] = useState<{ left: number; top: number; height: number; width: number } | null>(null)
  /** Phone: the sheet's height while a finger pulls it. */
  const [dragH, setDragH] = useState<number | null>(null)

  useLayoutEffect(() => {
    pushCard(key)
    return () => dropCard(key)
  }, [key])

  // The open card's record has its Save bar at the bottom, where toasts land: lift them above it (T-203,
  // `--pem-card-bar-h` in globals.css). Only the top, unfolded card; a folded one leaves the bottom free.
  useLayoutEffect(() => {
    if (!isTop || folded) return
    const root = document.documentElement
    root.style.setProperty('--pem-card-bar-h', '72px')
    return () => {
      root.style.removeProperty('--pem-card-bar-h')
    }
  }, [isTop, folded])

  // C7: focus goes into the card, and back to the link that opened it when it closes.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    rootRef.current?.focus({ preventScroll: true })
    return () => {
      if (opener && opener.isConnected) opener.focus({ preventScroll: true })
    }
  }, [])

  // Esc closes the top card (the shared Esc stack: an unsaved dialog opened later answers first).
  useEscapeClose(true, close)

  // Hotkeys (the top card only): Alt + ↓ folds / lowers, Alt + ↑ brings it back. Nothing else in the app uses them.
  useEffect(() => {
    if (!isTop) return
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
      if (e.target instanceof HTMLSelectElement) return
      e.preventDefault()
      setFolded(e.key === 'ArrowDown')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isTop])

  // Desk: a tap on a plain part of the page closes the top card; links, fields and buttons beside it keep working
  // (the page is not dimmed: « do two things at the same time »).
  useEffect(() => {
    if (narrow || !isTop || folded) return
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      const el = e.target instanceof Element ? e.target : null
      if (!el || rootRef.current?.contains(el)) return
      if (el.closest('[data-ontop-card],[role="dialog"],[role="alertdialog"],[data-testid="image-loupe"]')) return
      if (el.closest(INTERACTIVE)) return
      close()
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  }, [narrow, isTop, folded, close])

  // C5 phone Back: opening adds one history step; Back closes the card and stays on the page. The step copies
  // Next's own history state (a bare state makes the App Router reload the page on Back). Taking the step off
  // again is deferred one tick and cancelled by a remount of the same card (React runs effects twice in dev).
  const pushedRef = useRef(false)
  useEffect(() => {
    if (!narrow) return
    const mark = key
    const isOurs = () => (window.history.state as { __pemOnTop?: string } | null)?.__pemOnTop === mark
    const pending = pendingBack.get(mark)
    if (pending != null) {
      window.clearTimeout(pending)
      pendingBack.delete(mark)
    } else {
      window.history.pushState({ ...(window.history.state ?? {}), __pemOnTop: mark }, '')
    }
    pushedRef.current = true
    const onPop = () => {
      if (!pushedRef.current || isOurs()) return
      pushedRef.current = false
      // Only the card whose step was just left answers; a guard that keeps it open puts the step back.
      close()
      window.setTimeout(() => {
        if (!rootRef.current?.isConnected || pushedRef.current) return
        window.history.pushState({ ...(window.history.state ?? {}), __pemOnTop: mark }, '')
        pushedRef.current = true
      }, 0)
    }
    window.addEventListener('popstate', onPop)
    return () => {
      window.removeEventListener('popstate', onPop)
      if (!pushedRef.current) return
      pushedRef.current = false
      // Closed by ×, Esc or a tap: take our step off again — only if the page did not navigate meanwhile.
      pendingBack.set(
        mark,
        window.setTimeout(() => {
          pendingBack.delete(mark)
          if (isOurs()) window.history.back()
        }, 0),
      )
    }
  }, [narrow, key, close])

  // ── Desk drag by the header ──
  const drag = useRef<{ x: number; y: number; left: number; top: number; w: number; h: number } | null>(null)
  const onHeaderDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    if ((e.target as Element).closest('button,a,input,select,textarea')) return
    const r = rootRef.current?.getBoundingClientRect()
    if (!r) return
    if (narrow) {
      drag.current = { x: e.clientX, y: e.clientY, left: 0, top: 0, w: r.width, h: folded ? PEEK_H : r.height }
    } else {
      drag.current = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, w: r.width, h: r.height }
    }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onHeaderMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    if (narrow) {
      const maxH = window.innerHeight * 0.85
      setDragH(Math.max(PEEK_H, Math.min(maxH, d.h - (e.clientY - d.y))))
      return
    }
    const vw = window.innerWidth
    const vh = window.innerHeight
    const left = Math.min(vw - 80, Math.max(80 - d.w, d.left + e.clientX - d.x))
    const top = Math.min(vh - 48, Math.max(0, d.top + e.clientY - d.y))
    setPos({ left, top, width: d.w, height: d.h })
  }
  const onHeaderUp = (e: React.PointerEvent) => {
    const d = drag.current
    drag.current = null
    if (!d || !narrow) return
    const moved = e.clientY - d.y
    setDragH(null)
    if (Math.abs(moved) < 8) {
      // A tap on the peek strip brings the sheet back.
      if (folded) setFolded(false)
      return
    }
    setFolded(folded ? moved > -40 : moved > 90)
  }

  const kindLabel = kind === 'work' ? t('ontop_kind_work') : t('ontop_kind_person')
  const kindColor = kind === 'work' ? 'var(--ac)' : 'var(--cyan)'
  const kindBadge = (
    <span
      style={{
        fontSize: 10.5,
        letterSpacing: '.08em',
        textTransform: 'uppercase',
        color: kindColor,
        border: `1px solid color-mix(in srgb, ${kindColor} 45%, transparent)`,
        borderRadius: 4,
        padding: '2px 6px',
        flex: 'none',
      }}
    >
      {kindLabel}
    </span>
  )
  const btnSize = narrow ? 44 : 36
  const hbtn: CSSProperties = {
    width: btnSize,
    height: btnSize,
    borderRadius: 8,
    border: '1px solid var(--bd2)',
    background: 'var(--bg1)',
    color: 'var(--tx2)',
    display: 'grid',
    placeItems: 'center',
    fontSize: 16,
    flex: 'none',
    cursor: 'pointer',
    padding: 0,
    textDecoration: 'none',
  }

  if (typeof document === 'undefined') return null

  const peek = narrow && folded && dragH == null
  const sheetH = dragH != null ? `${dragH}px` : peek ? `${PEEK_H}px` : `calc(85dvh - ${depth * DEPTH_OFFSET_PHONE}px)`

  const frame: CSSProperties = narrow
    ? {
        position: 'fixed',
        left: 0,
        right: 0,
        bottom: peek ? 'var(--pem-bottom-chrome-h, 0px)' : 0,
        height: sheetH,
        maxHeight: '100dvh',
        borderRadius: '16px 16px 0 0',
        borderTop: '1px solid var(--bd2)',
        boxShadow: '0 -14px 40px rgba(0,0,0,.28)',
      }
    : pos
      ? { position: 'fixed', left: pos.left, top: pos.top, width: pos.width, height: pos.height, borderRadius: 14, border: '1px solid var(--bd2)', boxShadow: '0 18px 50px rgba(0,0,0,.35)' }
      : {
          position: 'fixed',
          top: DESK_MARGIN + depth * DEPTH_OFFSET_DESK,
          right: DESK_MARGIN,
          bottom: DESK_MARGIN,
          width: wide ? 'min(92vw, 900px)' : 'clamp(420px, 45vw, 860px)',
          maxWidth: `calc(100vw - ${DESK_MARGIN * 2}px)`,
          borderRadius: 14,
          border: '1px solid var(--bd2)',
          boxShadow: '0 18px 50px rgba(0,0,0,.35)',
        }

  const deskFolded = !narrow && folded
  return createPortal(
    <>
      {deskFolded ? (
        <button
          type="button"
          data-testid="ontop-restore"
          data-ontop-card={kind}
          onClick={() => setFolded(false)}
          title={t('ontop_restore')}
          aria-label={`${t('ontop_restore')} · ${titleText}`}
          style={{
            position: 'fixed',
            zIndex: z,
            right: 0,
            top: 120 + depth * 312, // two strips never overlap (300 px each)
            width: 46,
            height: 300,
            background: 'var(--bg2)',
            border: '1px solid var(--bd2)',
            borderRight: 0,
            borderRadius: '12px 0 0 12px',
            boxShadow: '-8px 10px 30px rgba(0,0,0,.25)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
            padding: '10px 0',
            cursor: 'pointer',
            color: 'var(--tx)',
          }}
        >
          {kindBadge}
          <span style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)', fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', flex: 1, minHeight: 0 }}>{titleText}</span>
        </button>
      ) : null}
      {/* Phone: the visible top of the page closes the card on a tap (transparent: nothing is dimmed). */}
      {narrow && isTop && !folded ? (
        <div
          aria-hidden
          data-testid="ontop-close-area"
          title={t('ontop_close_area')}
          onClick={close}
          style={{ position: 'fixed', inset: 0, zIndex: z - 1, background: 'transparent' }}
        />
      ) : null}
      <div
        ref={rootRef}
        tabIndex={-1}
        role="dialog"
        aria-label={`${kindLabel} · ${titleText}`}
        data-ontop-card={kind}
        data-ontop-depth={depth}
        data-ontop-state={folded ? 'folded' : 'open'}
        data-testid={testId}
        style={{
          ...frame,
          zIndex: z,
          background: 'var(--bg1)',
          // Folded on the desk: hidden, still mounted (typing kept); the strip above stands for it.
          display: deskFolded ? 'none' : 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          outline: 'none',
          transition: dragH != null || drag.current ? 'none' : 'height .18s ease',
        }}
      >
        <div
          data-testid="ontop-header"
          onPointerDown={onHeaderDown}
          onPointerMove={onHeaderMove}
          onPointerUp={onHeaderUp}
          onPointerCancel={() => {
            drag.current = null
            setDragH(null)
          }}
          title={narrow ? undefined : t('ontop_drag')}
          style={{
            flex: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            minWidth: 0,
            padding: narrow ? (peek ? '0 8px 0 12px' : '0 8px 8px 12px') : '10px 10px 10px 8px',
            minHeight: narrow && peek ? PEEK_H : undefined,
            height: narrow && peek ? PEEK_H : undefined,
            borderBottom: peek ? 'none' : '1px solid var(--bd)',
            background: narrow ? 'transparent' : 'var(--bg2)',
            cursor: narrow ? 'default' : drag.current ? 'grabbing' : 'grab',
            touchAction: 'none',
            userSelect: 'none',
            position: 'relative',
            flexWrap: 'wrap',
          }}
        >
          {narrow ? (
            <span aria-hidden style={{ position: peek ? 'absolute' : 'static', top: 0, left: 0, right: 0, flexBasis: '100%', height: peek ? 10 : 18, display: 'grid', placeItems: 'center' }}>
              <i style={{ width: peek ? 32 : 40, height: peek ? 4 : 5, borderRadius: 3, background: 'var(--bd3)', display: 'block' }} />
            </span>
          ) : (
            <span aria-hidden style={{ width: 18, display: 'grid', gridTemplateColumns: 'repeat(2,3px)', gap: 3, justifyContent: 'center', opacity: 0.55, flex: 'none' }}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <i key={i} style={{ width: 3, height: 3, borderRadius: '50%', background: 'var(--tx2)', display: 'block' }} />
              ))}
            </span>
          )}
          {peek && thumb ? (
            // eslint-disable-next-line @next/next/no-img-element -- R2 thumbnail on the peek strip
            <img src={thumb} alt="" width={40} height={40} style={{ width: 40, height: 40, borderRadius: 6, objectFit: 'cover', flex: 'none' }} />
          ) : null}
          {kindBadge}
          <span
            data-testid="ontop-title"
            style={{ fontFamily: "'Instrument Serif', serif", fontSize: narrow ? 19 : 21, lineHeight: 1.15, flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--tx)' }}
          >
            {title}
          </span>
          {tabHref && !peek ? (
            <a href={tabHref} target="_blank" rel="noopener" data-testid="ontop-open-tab" title={t('ontop_open_tab')} aria-label={t('ontop_open_tab')} style={hbtn}>
              ↗
            </a>
          ) : null}
          {peek ? (
            <button type="button" data-testid="ontop-restore" onClick={() => setFolded(false)} title={t('ontop_restore')} aria-label={t('ontop_restore')} style={hbtn}>
              ⌃
            </button>
          ) : (
            <button
              type="button"
              data-testid="ontop-fold"
              onClick={() => setFolded(true)}
              title={narrow ? t('ontop_fold_phone') : t('ontop_fold')}
              aria-label={narrow ? t('ontop_fold_phone') : t('ontop_fold')}
              style={hbtn}
            >
              {narrow ? '⌄' : '⇲'}
            </button>
          )}
          <button type="button" data-testid="ontop-close" onClick={close} title={t('ontop_close')} aria-label={t('ontop_close')} style={{ ...hbtn, color: 'var(--tx)', fontSize: 20 }}>
            ×
          </button>
        </div>
        <div
          data-testid="ontop-body"
          style={{
            display: peek ? 'none' : body === 'fill' ? 'flex' : 'block',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
            overflow: body === 'fill' ? 'hidden' : 'auto',
            overscrollBehavior: 'contain',
            // Phone: the bottom inset keeps the record's own sticky bar clear of the home indicator.
            padding: body === 'fill' ? 0 : narrow ? '0 max(12px, env(safe-area-inset-right)) env(safe-area-inset-bottom, 0px) max(12px, env(safe-area-inset-left))' : '0 18px',
          }}
        >
          {children}
        </div>
      </div>
    </>,
    document.body,
  )
}
