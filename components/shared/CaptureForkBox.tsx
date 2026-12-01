'use client'

// The phone capture box (docs/archive/design/2026-11-29/DoubleTapCapture.md, Pem 2026-11-29): a double tap, or
// `?capture=1` on the address (the Back Tap Shortcut), opens one small box on the input bar with three forks —
// note · voix · document. Nothing is chosen when it opens: no keyboard, no microphone. Each fork opens the door
// the bar already has (the writing sheet, the recorder, the document screen); the box writes nothing itself.
import { useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { PemModalOverlay } from '@/components/shared/PemModalOverlay'
import { TestSwitch, armTestStamp } from '@/components/journal/TestSwitch'

const fork: CSSProperties = {
  width: 52, height: 52, flexShrink: 0, borderRadius: 12, border: 0, cursor: 'pointer', fontSize: 22, lineHeight: 1,
  background: 'color-mix(in srgb, var(--ac) 12%, transparent)', color: 'var(--tx)',
}

// Photo = the bar's own Photo tap (the inspiration photo), shown to whoever has it on the bar (Pem 2026-11-29:
// « taking photos for inspiration have disappeared » — the first box had note, voice and document only).
export function CaptureForkBox({ onWrite, onVoice, onPhoto, onDocument, onClose }: {
  onWrite: () => void; onVoice: () => void; /** The inspiration photo; absent for who does not have it on the bar. */ onPhoto?: () => void
  onDocument: () => void; onClose: () => void
}) {
  const { t } = useI18n()
  // The Test stamp (TestStamp.md): set here, it rides into the sheet the fork opens (note, voice, photo). The document
  // screen has no stamp yet: it opens unstamped.
  const [test, setTest] = useState(false)
  const go = (open: () => void, carries = true) => () => {
    armTestStamp(carries && test)
    open()
  }
  // The second tap of the double tap ends in a click that would land on the veil and close the box at once.
  const openedAt = useRef<number | null>(null)
  if (openedAt.current == null) openedAt.current = Date.now()
  const closeFromVeil = () => {
    if (Date.now() - (openedAt.current ?? 0) > 400) onClose()
  }

  return (
    <PemModalOverlay
      onClose={closeFromVeil}
      panelStyle={{
        alignSelf: 'flex-end', width: 'calc(100% - 20px)', maxWidth: 540, boxSizing: 'border-box',
        marginBottom: 'calc(var(--pem-phone-bar-h, 72px) + 8px)', padding: 8, borderRadius: 16,
        boxShadow: '0 8px 28px rgba(0,0,0,.3)',
      }}
    >
      <div data-testid="capture-fork-box" aria-label={t('fork_box_aria')} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          data-testid="fork-write"
          onClick={go(onWrite)}
          style={{
            flex: 1, minWidth: 0, minHeight: 52, padding: '0 12px', textAlign: 'left', cursor: 'text',
            border: 0, borderRadius: 12, background: 'none', color: 'var(--tx3)', font: 'inherit', fontSize: 16,
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
          }}
        >
          {t('fork_write')}
        </button>
        <button type="button" data-testid="fork-voice" aria-label={t('fork_voice')} onClick={go(onVoice)} style={fork}>
          <span aria-hidden="true">🎙️</span>
        </button>
        {onPhoto ? (
          <button type="button" data-testid="fork-photo" aria-label={t('fork_photo')} onClick={go(onPhoto)} style={fork}>
            <span aria-hidden="true">📷</span>
          </button>
        ) : null}
        <TestSwitch compact on={test} onChange={setTest} testId="fork-test" />
        <button type="button" data-testid="fork-doc" aria-label={t('fork_doc')} onClick={go(onDocument, false)} style={fork}>
          <span aria-hidden="true">📄</span>
        </button>
      </div>
    </PemModalOverlay>
  )
}
