'use client'

// A long text kept to two lines with « plus » / « moins » — shown only when the text really overflows (measured, so a
// short text gets no button and a narrow phone column still gets one). The whole text is already loaded: no fetch.
// Used by Bureau IA « À vérifier » and the Fil « À décider » (T-210, Kaizen #98: voice notes were cut at 120 characters).
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useI18n } from '@/lib/i18n/context'

export function ClampedText({
  text,
  children,
  testId,
  style,
}: {
  text: string
  /** Replaces the plain text (e.g. a link); it must render `text`. */
  children?: (clampStyle: CSSProperties, id: string) => ReactNode
  testId?: string
  style?: CSSProperties
}) {
  const { t } = useI18n()
  const id = useId()
  const [open, setOpen] = useState(false)
  const [overflow, setOverflow] = useState(false)
  const box = useRef<HTMLDivElement | null>(null)
  const clamp: CSSProperties = open ? {} : { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden' }
  useLayoutEffect(() => {
    const el = box.current?.querySelector<HTMLElement>('[data-clamp]')
    if (!el) return
    const measure = () => {
      if (!open) setOverflow(el.scrollHeight > el.clientHeight + 1)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [text, open])
  const common: CSSProperties = { overflowWrap: 'anywhere', ...clamp, ...style }
  return (
    <div ref={box} style={{ minWidth: 0 }}>
      {children ? (
        children({ ...common }, id)
      ) : (
        <div id={id} data-clamp="" data-testid={testId} style={common}>
          {text}
        </div>
      )}
      {overflow || open ? (
        <button
          type="button"
          className="btn ghost sm"
          data-testid={testId ? `${testId}-more` : undefined}
          aria-expanded={open}
          aria-controls={id}
          style={{ minHeight: 44, padding: '0 8px' }}
          onClick={() => setOpen((v) => !v)}
        >
          {t(open ? 'ai_stream_text_less' : 'ai_stream_text_more')}
        </button>
      ) : null}
    </div>
  )
}
