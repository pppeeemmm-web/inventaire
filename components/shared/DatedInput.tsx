'use client'

/**
 * THE date box of the hub (CircaAndProvenance.md §3.3): one text box that reads « années 1990 », « 1999 »,
 * « 03/1999 », « 12/03/1999 » (with « c. » / « ~ » in front for a guess), and the « c. » toggle beside it.
 * Phone = desk, 44 px taps. Every date field of a record types through it (principles:check rule D1).
 *
 * Controlled: `value` is the stored date; `onChange` fires with each date the box understands (or EMPTY_DATED when
 * cleared); `onValidity(false)` while the text is not understood (the form keeps Save off).
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { datedInputText, parseDated, EMPTY_DATED, type Dated, type DatePrecision } from '@/lib/dated'

type Props = {
  value: Dated
  onChange: (next: Dated) => void
  onValidity?: (ok: boolean) => void
  /** Precisions this field accepts (e.g. a work's year: year + decade). Default: all. */
  precisions?: readonly DatePrecision[]
  /** The field's name for screen readers (« Année », « Naissance »…). */
  label: string
  id?: string
  disabled?: boolean
  autoFocus?: boolean
  /** Extra style for the text box (width…). */
  inputStyle?: CSSProperties
  testId?: string
  /** Fires on Enter (forms that save on Enter). */
  onEnter?: () => void
  /** Change it to put the box back to `value` (a Discard back to the same stored date): clears a red, unread text. */
  resetKey?: string | number
}

export default function DatedInput({
  value,
  onChange,
  onValidity,
  precisions,
  label,
  id,
  disabled,
  autoFocus,
  inputStyle,
  testId,
  onEnter,
  resetKey,
}: Props) {
  const { t, lang } = useI18n()
  const [text, setText] = useState(() => datedInputText(value.on, value.precision, lang))
  const [bad, setBad] = useState(false)
  const lastSent = useRef<string>(`${value.on}|${value.precision}`)
  const inputRef = useRef<HTMLInputElement>(null)
  const validityRef = useRef(onValidity)
  validityRef.current = onValidity

  // A value set from outside (record reloaded, form reset) replaces the text; our own echo does not.
  useEffect(() => {
    const key = `${value.on}|${value.precision}`
    if (key !== lastSent.current) {
      lastSent.current = key
      setText(datedInputText(value.on, value.precision, lang))
      setBad(false)
      validityRef.current?.(true)
    }
  }, [value.on, value.precision, lang])

  // Discard: back to the stored date even when it did not change (the text may be red and unread).
  const firstReset = useRef(true)
  useEffect(() => {
    if (firstReset.current) {
      firstReset.current = false
      return
    }
    lastSent.current = `${value.on}|${value.precision}`
    setText(datedInputText(value.on, value.precision, lang))
    setBad(false)
    validityRef.current?.(true)
    // Only when the key changes: the value effect above follows the value itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey])

  // Inside a <form>, a red box also stops the submit itself (the browser says why): never the last valid value.
  useEffect(() => {
    inputRef.current?.setCustomValidity(bad ? t('dt_invalid') : '')
  }, [bad, t])

  const read = (raw: string) => {
    const p = parseDated(raw)
    if (p === 'invalid' || (p && p.precision && precisions && !precisions.includes(p.precision))) {
      setBad(true)
      onValidity?.(false)
      return
    }
    setBad(false)
    onValidity?.(true)
    const next: Dated = p ? { ...p, circa: p.circa || (value.circa && !!value.on) } : EMPTY_DATED
    lastSent.current = `${next.on}|${next.precision}`
    onChange(next)
  }

  const box: CSSProperties = {
    minHeight: 44,
    boxSizing: 'border-box',
    border: `1px solid ${bad ? 'var(--danger, #c0392b)' : 'var(--bd2, var(--bd))'}`,
    background: 'var(--bg0)',
    color: 'var(--tx)',
    font: 'inherit',
    fontSize: 15,
    padding: '6px 10px',
    borderRadius: 8,
    minWidth: 0,
    flex: '1 1 auto',
    ...inputStyle,
  }
  const on = value.circa && !!value.on
  const toggle: CSSProperties = {
    minHeight: 44,
    minWidth: 44,
    flex: '0 0 auto',
    borderRadius: 8,
    border: `1px solid ${on ? 'var(--accent, var(--tx))' : 'var(--bd2, var(--bd))'}`,
    background: on ? 'var(--accent, var(--tx))' : 'var(--bg0)',
    color: on ? 'var(--bg0)' : 'var(--tx2, var(--tx))',
    font: 'inherit',
    fontSize: 15,
    fontStyle: 'italic',
    cursor: disabled || !value.on ? 'default' : 'pointer',
    opacity: !value.on ? 0.5 : 1,
  }

  return (
    <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 2, minWidth: 0, maxWidth: '100%' }}>
      <span style={{ display: 'flex', gap: 6, alignItems: 'stretch', minWidth: 0 }}>
        <input
          ref={inputRef}
          id={id}
          type="text"
          inputMode="text"
          autoComplete="off"
          aria-label={label}
          aria-invalid={bad || undefined}
          data-testid={testId}
          placeholder={t('dt_placeholder')}
          value={text}
          disabled={disabled}
          autoFocus={autoFocus}
          onChange={(e) => {
            setText(e.target.value)
            read(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && onEnter && !bad) {
              e.preventDefault()
              onEnter()
            }
          }}
          style={box}
        />
        <button
          type="button"
          aria-pressed={on}
          aria-label={t('dt_circa_aria')}
          title={t('dt_circa_aria')}
          data-testid={testId ? `${testId}-circa` : undefined}
          disabled={disabled || !value.on}
          onClick={() => onChange({ ...value, circa: !value.circa })}
          style={toggle}
        >
          {t('dt_circa')}
        </button>
      </span>
      {bad && (
        <span role="alert" style={{ fontSize: 12, color: 'var(--danger, #c0392b)' }}>
          {t('dt_invalid')}
        </span>
      )}
    </span>
  )
}

/**
 * The same box inside a plain <form> (FormData forms, e.g. the Vault): keeps its own value and posts
 * `<name>` (stored first day), `<name>_precision` ('' for a day) and `<name>_circa` ('1' / '0').
 */
export function DatedFormField({
  name,
  label,
  defaultValue,
  testId,
}: {
  name: string
  label: string
  defaultValue?: Dated
  testId?: string
}) {
  const [v, setV] = useState<Dated>(defaultValue ?? EMPTY_DATED)
  return (
    <>
      <DatedInput label={label} value={v} onChange={setV} testId={testId} />
      <input type="hidden" name={name} value={v.on ?? ''} />
      <input type="hidden" name={`${name}_precision`} value={v.on && v.precision !== 'day' ? (v.precision ?? '') : ''} />
      <input type="hidden" name={`${name}_circa`} value={v.on && v.circa ? '1' : '0'} />
    </>
  )
}
