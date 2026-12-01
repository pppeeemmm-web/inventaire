'use client'

import { useEffect, useRef } from 'react'

// Double tap on an empty part of a phone screen (docs/archive/design/2026-11-29/DoubleTapCapture.md, Pem 2026-11-29:
// « everywhere »). Touch and pen only — a mouse double click keeps its own meaning. Two short taps, close in
// time and place, on something that does nothing by itself: never a link, a button, a field, a picture, a row
// that opens something (cursor: pointer), nor anything while a dialog is open. A scroll or a hold is not a tap.

const INTERACTIVE = 'a, button, input, textarea, select, label, summary, img, video, canvas, svg, [role="button"], [role="radio"], [role="tab"], [role="dialog"], [contenteditable=""], [contenteditable="true"], [data-no-double-tap]'
// A finger, not a test: a tap may last 300 ms and drift 14 px; the two taps may be half a second and 44 px apart.
const TAP_MS = 300
const TAP_MOVE = 14
const PAIR_MS = 500
const PAIR_MOVE = 44

function emptySpot(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (target.closest(INTERACTIVE)) return false
  if (document.querySelector('[aria-modal="true"]')) return false
  const a = document.activeElement
  if (a instanceof HTMLElement && (a.isContentEditable || a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) return false
  for (let el: Element | null = target; el && el !== document.body; el = el.parentElement) {
    if (window.getComputedStyle(el).cursor === 'pointer') return false
  }
  return true
}

export function usePhoneDoubleTap(onDoubleTap: () => void, enabled: boolean): void {
  const cb = useRef(onDoubleTap)
  cb.current = onDoubleTap

  useEffect(() => {
    if (!enabled) return
    let down: { t: number; x: number; y: number } | null = null
    let last = { t: 0, x: 0, y: 0 }
    const far = (p: { x: number; y: number }, e: PointerEvent, max: number) => Math.abs(e.clientX - p.x) > max || Math.abs(e.clientY - p.y) > max

    const onDown = (e: PointerEvent) => {
      down = e.isPrimary && e.pointerType !== 'mouse' ? { t: e.timeStamp, x: e.clientX, y: e.clientY } : null
    }
    const onUp = (e: PointerEvent) => {
      const d = down
      down = null
      if (!d) return
      if (e.timeStamp - d.t > TAP_MS || far(d, e, TAP_MOVE) || !emptySpot(e.target)) {
        last.t = 0
        return
      }
      if (last.t && e.timeStamp - last.t < PAIR_MS && !far(last, e, PAIR_MOVE)) {
        last.t = 0
        cb.current()
      } else {
        last = { t: e.timeStamp, x: e.clientX, y: e.clientY }
      }
    }
    const onCancel = () => { down = null }

    // Double-tap zoom off (pinch stays): the gesture is free for the box.
    const root = document.documentElement
    const before = root.style.touchAction
    root.style.touchAction = 'manipulation'
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('pointerup', onUp, true)
    document.addEventListener('pointercancel', onCancel, true)
    return () => {
      root.style.touchAction = before
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('pointerup', onUp, true)
      document.removeEventListener('pointercancel', onCancel, true)
    }
  }, [enabled])
}
