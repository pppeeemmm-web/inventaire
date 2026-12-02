'use client'

// T-187 — the input dock: ONE family of tiles for every way into the Journal, on the desk (Journal top,
// components/journal/JournalInputDock.tsx) and on the phone (the bar, components/shared/PhoneInputBar.tsx). Same height,
// radius and border; only the width and the tone differ. Mock: docs/design/2026-12-02/InputDock.mock.html.
//
// T-196 HOOK (not built): the same dock, opened as a floating window from a hot corner (desk) or from Back Tap / one
// gesture (phone). Both callers compose their dock from these tiles and take their actions from props, so a floating
// host only has to render the same composition in its own window — see the « T-196 HOOK » marks in those two files.

import Link from 'next/link'
import { useRef, type CSSProperties, type DragEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'

export type DockTone = 'plain' | 'main' | 'danger'
export type DockSize = 'desk' | 'tool' | 'phone'

const DOCK_TILE_HEIGHT = 64
const SWIPE_PX = 28

/** The one tile style of the family. */
export function dockTileStyle(size: DockSize, tone: DockTone, on = false): CSSProperties {
  const main = tone === 'main'
  return {
    position: 'relative',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    boxSizing: 'border-box',
    height: DOCK_TILE_HEIGHT,
    minHeight: DOCK_TILE_HEIGHT,
    width: size === 'desk' ? 88 : size === 'tool' ? 74 : undefined,
    minWidth: 0,
    flex: size === 'phone' ? '1 1 0' : 'none',
    padding: size === 'phone' ? '0 2px' : '0 6px',
    borderRadius: 14,
    border: `1px solid ${main ? 'var(--ac)' : on ? 'var(--rust)' : 'var(--bd2)'}`,
    background: main ? 'var(--ac)' : on ? 'color-mix(in srgb, var(--rust) 14%, var(--bg0))' : 'var(--bg2)',
    color: main ? 'var(--bg0)' : 'var(--tx)',
    font: 'inherit',
    textAlign: 'center',
    textDecoration: 'none',
    cursor: 'pointer',
    WebkitTouchCallout: 'none',
    WebkitUserSelect: 'none',
    userSelect: 'none',
  }
}

const iconStyle: CSSProperties = { fontSize: 21, lineHeight: 1 }
const labelStyle = (size: DockSize, tone: DockTone, on: boolean): CSSProperties => ({
  fontSize: size === 'phone' ? 10.5 : 12,
  lineHeight: 1.15,
  maxWidth: '100%',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  color: tone === 'main' ? 'var(--bg0)' : tone === 'danger' || on ? 'var(--rust)' : 'var(--tx2)',
  fontWeight: tone === 'main' || on ? 700 : 400,
})

export type DockTileProps = {
  icon: ReactNode
  label: string
  size?: DockSize
  tone?: DockTone
  testId?: string
  ariaLabel?: string
  title?: string
  /** A small gold count on the corner (« Sur ce PC »). */
  badge?: string | number | null
  /** Pressed / armed (rust): the Test switch, the open tray. */
  on?: boolean
  /** `switch`: role="switch" + aria-checked from `on`; otherwise `aria-pressed` when `pressed` is set. */
  role?: 'switch'
  pressed?: boolean
  expanded?: boolean
  disabled?: boolean
  /** The little grip line on top: a swipe up (or the hidden « all choices » button) opens more choices. */
  grip?: boolean
  onSwipeUp?: () => void
  onClick?: (e: MouseEvent<HTMLElement>) => void
  /** A real link (Next `Link`). */
  href?: string
  onNavigate?: () => void
  /** A real `<label htmlFor>` on a mounted input: how the iPhone opens a file picker (never click it from code). */
  htmlFor?: string
}

/**
 * One tile of the dock: a button, a link or a label, always the same look. `onSwipeUp` (touch / pen, ≥ 28 px up) opens the
 * tile's slide-up menu — a real, visible gesture instead of the old hold (Pem 02/12: « the hold did not work »); the click
 * that follows a swipe is swallowed.
 */
export function DockTile({ icon, label, size = 'desk', tone = 'plain', testId, ariaLabel, title, badge, on = false, role, pressed, expanded, disabled, grip, onSwipeUp, onClick, href, onNavigate, htmlFor }: DockTileProps) {
  const start = useRef<{ x: number; y: number } | null>(null)
  const swiped = useRef(false)
  const style: CSSProperties = { ...dockTileStyle(size, tone, on), ...(onSwipeUp ? { touchAction: 'none' } : null), ...(disabled ? { opacity: 0.45, cursor: 'default' } : null) }
  const swipe = onSwipeUp
    ? {
        onPointerDown: (e: PointerEvent<HTMLElement>) => {
          swiped.current = false
          start.current = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }
        },
        onPointerMove: (e: PointerEvent<HTMLElement>) => {
          const s = start.current
          if (!s || swiped.current) return
          const dy = s.y - e.clientY
          if (dy > SWIPE_PX && dy > Math.abs(e.clientX - s.x)) {
            swiped.current = true
            start.current = null
            onSwipeUp()
          }
        },
        onPointerUp: () => {
          start.current = null
        },
        onPointerCancel: () => {
          start.current = null
        },
        onContextMenu: (e: MouseEvent<HTMLElement>) => e.preventDefault(),
      }
    : {}
  const swallow = (e: MouseEvent<HTMLElement>) => {
    if (swiped.current) {
      swiped.current = false
      e.preventDefault()
      return true
    }
    return false
  }
  const inner = (
    <>
      {grip ? <span aria-hidden="true" style={{ position: 'absolute', top: 3, left: '50%', transform: 'translateX(-50%)', width: 18, height: 3, borderRadius: 2, background: 'var(--tx3)' }} /> : null}
      <span aria-hidden="true" style={iconStyle}>{icon}</span>
      <span style={labelStyle(size, tone, on)}>{label}</span>
      {badge != null && badge !== '' ? (
        <span aria-hidden="true" style={{ position: 'absolute', top: -6, right: -6, minWidth: 20, height: 20, padding: '0 5px', boxSizing: 'border-box', borderRadius: 10, background: 'var(--ac)', color: 'var(--bg0)', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{badge}</span>
      ) : null}
    </>
  )
  if (href) {
    return (
      <Link href={href} data-testid={testId} aria-label={ariaLabel} title={title} style={style} {...swipe} onClick={(e) => { if (swallow(e)) return; onNavigate?.() }}>
        {inner}
      </Link>
    )
  }
  if (htmlFor) {
    return (
      <label htmlFor={htmlFor} data-testid={testId} title={title} style={style}>
        {inner}
      </label>
    )
  }
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      {...(role === 'switch' ? { role: 'switch', 'aria-checked': on } : pressed != null ? { 'aria-pressed': pressed } : null)}
      {...(expanded != null ? { 'aria-expanded': expanded } : null)}
      style={style}
      {...swipe}
      onClick={(e) => { if (swallow(e)) return; onClick?.(e) }}
    >
      {inner}
    </button>
  )
}

/** A captioned group of tiles on one row (« Ajouter », « Outils »). */
export function DockGroup({ label, grow = false, testId, children }: { label: string; grow?: boolean; testId?: string; children: ReactNode }) {
  return (
    <div data-testid={testId} role="group" aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, ...(grow ? { flex: 1 } : null) }}>
      <span aria-hidden="true" style={{ fontSize: 10, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--tx3)', paddingLeft: 2 }}>{label}</span>
      <div style={{ display: 'flex', gap: 8, minWidth: 0 }}>{children}</div>
    </div>
  )
}

/** The wide tile of the same family: large plain text (the paste / drop zone). Dashed, takes the free width. */
export function DockWideTile({ icon, big, sub, over = false, testId, ariaLabel, onClick, children, ...zone }: {
  icon: ReactNode
  big: string
  sub?: string
  over?: boolean
  testId?: string
  ariaLabel?: string
  onClick?: () => void
  children?: ReactNode
  onDragOver?: (e: DragEvent) => void
  onDragLeave?: (e: DragEvent) => void
  onDrop?: (e: DragEvent) => void
}) {
  const style: CSSProperties = {
    ...dockTileStyle('desk', 'plain'),
    width: undefined,
    flex: 1,
    flexDirection: 'row',
    gap: 14,
    border: `2px dashed ${over ? 'var(--ac)' : 'var(--bd2)'}`,
    background: over ? 'color-mix(in srgb, var(--ac) 10%, transparent)' : 'transparent',
    padding: '0 12px',
    minWidth: 120,
  }
  return (
    <button type="button" data-testid={testId} aria-label={ariaLabel} onClick={onClick} style={style} {...zone}>
      <span aria-hidden="true" style={{ fontSize: 26, lineHeight: 1 }}>{icon}</span>
      <span style={{ minWidth: 0, textAlign: 'left' }}>
        <span style={{ display: 'block', fontSize: 16, fontWeight: 600, color: 'var(--tx)', overflowWrap: 'anywhere' }}>{big}</span>
        {sub ? <span style={{ display: 'block', fontSize: 12, color: 'var(--tx3)', fontWeight: 400 }}>{sub}</span> : null}
      </span>
      {children}
    </button>
  )
}
