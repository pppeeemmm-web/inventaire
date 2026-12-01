'use client'

// The three stream colours of one item, chosen by hand (docs/archive/design/2026-11-30/StreamDecide.md §4, mockup
// StreamColours2.mockup.html). One piece for the stream (the box: phone long press, desk click on the edge) and Bureau IA
// (the guess's row, inline). Kaizen #72 (Pem 30/11: « Do I need a box… when I can do it inline with a confirmation when a
// modification has happened? »): a tap on a colour saves at once, a line says what was saved, « Annuler » puts back the
// colours there were before the first tap (as Pem's own colour: a guess is not brought back). « Aucune couleur » is its
// own button — Pem: it is a choice (the PC never guesses that item again) — and the last lit colour cannot be turned off
// by a tap. A team member's choice waits for Pem, and the line says so.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { STREAMS, STREAM_COLOUR, type Stream } from '@/lib/journal/streams'

const LABEL: Record<Stream, 'js_stream_creation' | 'js_stream_business' | 'js_stream_operations'> = {
  creation: 'js_stream_creation',
  business: 'js_stream_business',
  operations: 'js_stream_operations',
}

const same = (a: readonly Stream[], b: readonly Stream[]) => a.length === b.length && a.every((s) => b.includes(s))
const ordered = (xs: readonly Stream[]) => STREAMS.filter((s) => xs.includes(s))

/** What a save did: Pem's colour set, a team member's change waiting / withdrawn, nothing (already so), or refused (`null`, said by the caller). */
export type StreamSaveResult = 'set' | 'waiting' | 'withdrawn' | 'nothing' | null

/** One item's colours, saved at each change; `before` = what it showed when the editing began (for « Annuler »). */
export function useInstantStreams(initial: readonly Stream[], save: (next: Stream[]) => Promise<StreamSaveResult>) {
  const [current, setCurrent] = useState<Stream[]>(() => ordered(initial))
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<'set' | 'waiting' | null>(null)
  const before = useRef<Stream[]>(ordered(initial))
  const change = useCallback(
    async (next: Stream[]) => {
      setBusy(true)
      const r = await save(next)
      setBusy(false)
      if (r === null || r === 'nothing') return r
      setCurrent(ordered(next))
      setSaved(r === 'waiting' ? 'waiting' : r === 'withdrawn' || same(next, before.current) ? null : 'set')
      return r
    },
    [save],
  )
  const undo = useCallback(async () => {
    setBusy(true)
    const r = await save(before.current)
    setBusy(false)
    if (r === null) return r
    setCurrent(before.current)
    setSaved(null)
    return r
  }, [save])
  return { current, busy, saved, change, undo, before: before.current }
}

/** The three colours as taps: lit = on the item. The last lit one cannot be turned off (« Aucune couleur » does that). */
export function StreamChips({ value, busy, onChange, testId = 'stream-picker' }: { value: readonly Stream[]; busy?: boolean; onChange: (next: Stream[]) => void; testId?: string }) {
  const { t } = useI18n()
  return (
    <div role="group" aria-label={t('sm_title')} style={{ display: 'flex', gap: 6, minWidth: 0 }}>
      {STREAMS.map((s) => {
        const lit = value.includes(s)
        const last = lit && value.length === 1
        return (
          <button
            key={s}
            type="button"
            aria-pressed={lit}
            aria-disabled={last || undefined}
            title={last ? t('sm_last_on') : undefined}
            data-testid={`${testId}-${s}`}
            disabled={busy}
            onClick={() => {
              if (last) return
              onChange(ordered(lit ? value.filter((x) => x !== s) : [...value, s]))
            }}
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 44,
              padding: '0 6px',
              borderRadius: 22,
              font: 'inherit',
              fontSize: 13,
              fontWeight: lit ? 600 : 400,
              cursor: last ? 'default' : 'pointer',
              border: `1.5px solid ${lit ? STREAM_COLOUR[s] : 'var(--bd)'}`,
              background: lit ? `color-mix(in srgb, ${STREAM_COLOUR[s]} 16%, transparent)` : 'none',
              color: lit ? 'var(--tx)' : 'var(--tx3)',
            }}
          >
            {t(LABEL[s])}
          </button>
        )
      })}
    </div>
  )
}

/** « ✓ Enregistré : Création + Affaires · Annuler » (or « En attente de Pem : … · Annuler »), after a change. */
export function StreamSavedLine({ saved, current, busy, onUndo, testId = 'stream-saved' }: { saved: 'set' | 'waiting' | null; current: readonly Stream[]; busy?: boolean; onUndo: () => void; testId?: string }) {
  const { t } = useI18n()
  const names = current.length ? current.map((s) => t(LABEL[s])).join(' + ') : t('sm_none')
  // The status region stays mounted (a screen reader reads what appears in it); empty until something is saved.
  return (
    <div role="status" style={saved ? { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 13, color: 'var(--tx2)' } : { display: 'contents' }}>
      {saved ? (
        <span data-testid={testId} style={{ display: 'contents' }}>
          <span>{(saved === 'waiting' ? t('sm_line_waiting') : t('sm_line_saved')).replace('{streams}', names)}</span>
          <button type="button" className="btn ghost sm" data-testid={`${testId}-undo`} disabled={busy} onClick={onUndo} style={{ minHeight: 44 }}>
            {t('sm_undo')}
          </button>
        </span>
      ) : null}
    </div>
  )
}

/** The box (the stream: long press / edge click). Every tap saves at once; « Fermer » closes it. */
export function StreamPicker({
  initial,
  isAdmin,
  save,
  onClose,
}: {
  initial: readonly Stream[]
  isAdmin: boolean
  save: (next: Stream[]) => Promise<StreamSaveResult>
  onClose: () => void
}) {
  const { t } = useI18n()
  const s = useInstantStreams(initial, save)
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  const btn = { minHeight: 44, borderRadius: 999, padding: '0 14px' } as const
  return (
    <div
      data-testid="stream-picker-backdrop"
      // On click, not on the first touch: the tap that closes must not land on the card underneath.
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'color-mix(in srgb, #000 45%, transparent)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: '12px 12px max(12px, env(safe-area-inset-bottom))' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('sm_title')}
        data-testid="stream-picker"
        style={{ width: 'min(380px, 100%)', marginBottom: 'max(0px, 20vh - 60px)', background: 'var(--bg1)', border: '1px solid var(--bd)', borderRadius: 14, padding: 14, display: 'grid', gap: 12, boxShadow: '0 10px 40px #0008' }}
      >
        <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--tx2)' }}>{t('sm_title')}</div>
        <StreamChips value={s.current} busy={s.busy} onChange={(next) => void s.change(next)} />
        {!isAdmin ? <p style={{ margin: 0, fontSize: 12, color: 'var(--tx3)' }}>{t('sm_team_note')}</p> : null}
        <StreamSavedLine saved={s.saved} current={s.current} busy={s.busy} onUndo={() => void s.undo()} />
        <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
          {isAdmin && s.current.length ? (
            <button type="button" className="btn ghost sm" data-testid="stream-picker-none" disabled={s.busy} onClick={() => void s.change([])} style={btn}>
              {t('sm_none')}
            </button>
          ) : (
            <span />
          )}
          <button type="button" className="btn primary sm" data-testid="stream-picker-close" onClick={onClose} style={btn}>
            {t('sm_close')}
          </button>
        </div>
      </div>
    </div>
  )
}
