'use client'

// One item of the day with its stream edge (StreamColours.md; step 2: StreamDecide.md, mockup StreamColours2.mockup.html):
// one colour, several stacked, or dotted when it has none. A colour guessed by the PC shows like any colour, with the
// top end of the edge hollow (Pem 30/11: « A »). Hidden when its streams are all switched off. An item that can carry a
// colour opens the picker on a long press anywhere on the card (phone: the whole card is the target, so the 4 px edge
// itself is not a tap target there) or a click on the edge (desk); a team member's change waiting for Pem shows under
// the card to its author and to Pem.
import { useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { STREAM_COLOUR, streamShown, type Stream, type StreamItemKey, type StreamMarks } from '@/lib/journal/streams'
import { setStreamMark } from '@/app/atelier/(portal)/journal/stream-mark-actions'
import { StreamPicker, type StreamSaveResult } from '@/components/journal/StreamPicker'

const LONG_PRESS_MS = 500
const MOVE_PX = 8
const ERRORS = new Set(['nothing', 'not_found', 'key', 'streams', 'forbidden'])

export type StreamEdgeEdit = {
  itemKey: StreamItemKey
  isAdmin: boolean
  /** Its colour by kind, and whether a guessed or set colour replaces it: a team member choosing the colour it already
   *  has by kind asks Pem for nothing. */
  byKind: Stream[]
  marked: boolean
  onSaved: (key: StreamItemKey, marks: StreamMarks) => void
}

const same = (a: readonly Stream[], b: readonly Stream[]) => a.length === b.length && a.every((s) => b.includes(s))

export function StreamEdge({
  streams,
  guessed = false,
  waiting,
  on,
  edit,
  children,
}: {
  streams: Stream[]
  guessed?: boolean
  waiting?: StreamMarks['waiting']
  on: ReadonlySet<Stream>
  edit?: StreamEdgeEdit
  children: ReactNode
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const press = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null)
  const fired = useRef(false)
  const narrow = useMediaQuery('(max-width: 767px)')
  if (!streamShown(streams, on)) return null
  const mineWaiting = waiting?.find((w) => w.mine)

  const stop = () => {
    if (press.current) clearTimeout(press.current.timer)
    press.current = null
  }
  /** Each tap in the box saves at once (Kaizen #72); the box stays open and says what was saved, with « Annuler ». */
  const save = async (next: Stream[]): Promise<StreamSaveResult> => {
    if (!edit) return null
    let send = next
    if (!edit.isAdmin && !edit.marked && same(next, edit.byKind)) {
      // The colour it already has by kind: nothing to ask Pem (a waiting change of theirs is withdrawn).
      if (!mineWaiting) return 'nothing'
      send = []
    }
    const r = await setStreamMark(edit.itemKey, send)
    if ('error' in r) {
      if (r.error === 'nothing') return 'nothing'
      toast.error(t(ERRORS.has(r.error) ? (`sm_err_${r.error}` as 'sm_err_other') : 'sm_err_other'))
      return null
    }
    edit.onSaved(edit.itemKey, r.marks)
    if (r.state === 'withdrawn') toast.success(t('sm_withdrawn'))
    return r.state
  }

  const first = streams[0]
  return (
    <div
      data-testid="js-stream-item"
      data-stream={streams.join(' ') || 'none'}
      data-guessed={guessed ? '1' : undefined}
      style={{ display: 'flex', gap: 6, minWidth: 0, ...(edit ? { WebkitTouchCallout: 'none' } : {}) }}
      onPointerDown={
        edit
          ? (e) => {
              if (e.pointerType === 'mouse' || open) return
              // Holding still in a text field is for its own selection, never the colours; a hold on a link (a work's or an
              // idea's chip shows its card on hold: WorkRef, IdeaRef) or a button is that element's own, never the colours.
              if ((e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], a[href], button')) return
              fired.current = false
              const x = e.clientX
              const y = e.clientY
              stop()
              press.current = {
                x,
                y,
                timer: setTimeout(() => {
                  fired.current = true
                  press.current = null
                  // The phone's own text selection may start on the same press: the picker wins.
                  window.getSelection()?.removeAllRanges()
                  setOpen(true)
                }, LONG_PRESS_MS),
              }
            }
          : undefined
      }
      onPointerMove={
        edit
          ? (e) => {
              const p = press.current
              if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > MOVE_PX) stop()
            }
          : undefined
      }
      onPointerUp={edit ? stop : undefined}
      onPointerCancel={edit ? stop : undefined}
      onContextMenu={edit ? (e) => (fired.current || press.current ? e.preventDefault() : undefined) : undefined}
      onClickCapture={
        edit
          ? (e) => {
              // The tap that ends a long press does not also open the card underneath (the picker, in a portal, is not
              // inside this element: its own taps always go through).
              if (fired.current && e.currentTarget.contains(e.target as Node)) {
                fired.current = false
                e.preventDefault()
                e.stopPropagation()
              }
            }
          : undefined
      }
    >
      {(() => {
        const bar = (
          <>
            {streams.map((s) => (
              <span key={s} style={{ flex: 1, background: STREAM_COLOUR[s] }} />
            ))}
            {guessed && first ? (
              // The quiet sign of a guess: the top end hollow, outlined in its first colour.
              <span
                data-testid="js-stream-guessed"
                style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 22, background: 'var(--bg0)', border: `1.5px solid ${STREAM_COLOUR[first]}`, borderBottom: 0, borderRadius: '2px 2px 0 0' }}
              />
            ) : null}
          </>
        )
        const edgeStyle = {
          position: 'relative' as const,
          width: 4,
          flexShrink: 0,
          borderRadius: 2,
          overflow: 'visible' as const,
          display: 'flex',
          flexDirection: 'column' as const,
          padding: 0,
          border: 0,
          background: streams.length ? undefined : 'repeating-linear-gradient(180deg, var(--bd) 0 5px, transparent 5px 9px)',
        }
        return edit && !narrow ? (
          <button
            type="button"
            data-testid="js-stream-edge"
            aria-label={t('sm_edge_aria')}
            title={guessed ? t('sm_guessed') : t('sm_edge_aria')}
            onClick={() => setOpen(true)}
            style={{ ...edgeStyle, cursor: 'pointer' }}
          >
            {bar}
            {/* A wider hit area than the 4 px bar, without moving the card (desk; the phone uses a long press on the card). */}
            <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: -6, right: -6 }} />
          </button>
        ) : (
          <span aria-hidden="true" title={guessed ? t('sm_guessed') : undefined} style={edgeStyle}>
            {bar}
          </span>
        )
      })()}
      <div style={{ flex: 1, minWidth: 0 }}>
        {children}
        {waiting?.length ? (
          <div data-testid="js-stream-waiting" style={{ display: 'grid', gap: 2, marginTop: 4 }}>
            {waiting.map((w) => (
              <span key={w.markId} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--tx3)', opacity: 0.85 }}>
                {w.streams.map((s) => (
                  <i key={s} style={{ width: 8, height: 8, borderRadius: '50%', display: 'inline-block', background: STREAM_COLOUR[s] }} />
                ))}
                {w.mine ? t('sm_waiting_mine') : t('sm_waiting_by').replace('{name}', w.author)}
              </span>
            ))}
          </div>
        ) : null}
      </div>
      {open && edit
        ? createPortal(<StreamPicker initial={mineWaiting?.streams ?? streams} isAdmin={edit.isAdmin} save={save} onClose={() => setOpen(false)} />, document.body)
        : null}
    </div>
  )
}
