'use client'

// The three stream colours of one item, chosen by hand (docs/design/2026-11-30/StreamDecide.md §4, mockup
// StreamColours2.mockup.html). One piece for the stream (phone long press, desk click on the edge) and Bureau IA
// (« Changer »). Pem: « Aucune couleur » is a choice (the PC never guesses that item again). A team member's choice
// waits for Pem.
import { useEffect, useState } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { STREAMS, STREAM_COLOUR, type Stream } from '@/lib/journal/streams'

const LABEL: Record<Stream, 'js_stream_creation' | 'js_stream_business' | 'js_stream_operations'> = {
  creation: 'js_stream_creation',
  business: 'js_stream_business',
  operations: 'js_stream_operations',
}

export function StreamPicker({
  initial,
  isAdmin,
  busy,
  onPick,
  onClose,
}: {
  initial: readonly Stream[]
  isAdmin: boolean
  busy?: boolean
  onPick: (streams: Stream[]) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const [on, setOn] = useState<Set<Stream>>(() => new Set(initial))
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  const toggle = (s: Stream) =>
    setOn((cur) => {
      const n = new Set(cur)
      if (n.has(s)) n.delete(s)
      else n.add(s)
      return n
    })
  const chosen = STREAMS.filter((s) => on.has(s))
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
        <div role="group" style={{ display: 'flex', gap: 6 }}>
          {STREAMS.map((s) => {
            const lit = on.has(s)
            return (
              <button
                key={s}
                type="button"
                aria-pressed={lit}
                data-testid={`stream-picker-${s}`}
                onClick={() => toggle(s)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 44,
                  padding: '0 6px',
                  borderRadius: 22,
                  font: 'inherit',
                  fontSize: 13,
                  fontWeight: lit ? 600 : 400,
                  cursor: 'pointer',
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
        {!isAdmin ? <p style={{ margin: 0, fontSize: 12, color: 'var(--tx3)' }}>{t('sm_team_note')}</p> : null}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', flexWrap: 'wrap' }}>
          {isAdmin ? (
            <button type="button" className="btn ghost sm" data-testid="stream-picker-none" disabled={busy} onClick={() => onPick([])} style={btn}>
              {t('sm_none')}
            </button>
          ) : (
            <span />
          )}
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn ghost sm" data-testid="stream-picker-cancel" onClick={onClose} style={btn}>
              {t('sm_cancel')}
            </button>
            <button type="button" className="btn primary sm" data-testid="stream-picker-ok" disabled={busy || (!isAdmin && !chosen.length)} onClick={() => onPick(chosen)} style={btn}>
              {t('sm_ok')}
            </button>
          </span>
        </div>
      </div>
    </div>
  )
}
