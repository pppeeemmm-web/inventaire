'use client'

// THE text box for text that belongs to a record (Pem 2026-11-29: « when you have a function like this … it should be
// the case everywhere … automatically »): `#` a work or an idea, `@` a person, through the one shared picker
// (principle 13). The caller owns the picker (`useLinkPicker`, re-exported here) because the picked links ride with
// its save: send `picker.links` to the record's own door, then `picker.clear()`.
//
//   const picker = useLinkPicker(text, setText)
//   <LinkedTextField picker={picker} value={text} onValue={setText} multiline rows={4} … />
//
// `principles:check` (scripts/check-no-browser-writes.mjs, rule C) fails on a raw <textarea> or a direct
// LinkPicker import in a file that is not on its written list of exceptions.

import type { InputHTMLAttributes, KeyboardEvent, ReactNode, Ref, TextareaHTMLAttributes } from 'react'
import { useLinkPicker } from '@/components/journal/LinkPicker'

export { useLinkPicker }
export type LinkPickerHandle = ReturnType<typeof useLinkPicker>

type Shared = {
  picker: LinkPickerHandle
  value: string
  onValue: (value: string) => void
  /** Runs after the picker had its turn (it keeps Enter / arrows while its list is open). */
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void
  /** false: the caller places `picker.popover` / `picker.chips` itself (a field inside a row with a button). */
  lists?: boolean
  /** Shown between the field and the picker's list (a counter, a hint). */
  after?: ReactNode
  /** The field element (focus, caret). */
  fieldRef?: Ref<HTMLTextAreaElement | HTMLInputElement>
}

type FieldProps = Shared &
  (
    | ({ multiline: true } & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'onKeyDown' | 'onKeyUp' | 'onClick'>)
    | ({ multiline?: false } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'onKeyDown' | 'onKeyUp' | 'onClick'>)
  )

export function LinkedTextField(props: FieldProps) {
  const { picker, value, onValue, onKeyDown, lists = true, after, multiline, fieldRef, ...rest } = props
  const keyDown = (e: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (picker.onKeyDown(e)) return
    onKeyDown?.(e)
  }
  const field = multiline ? (
    <textarea
      {...(rest as TextareaHTMLAttributes<HTMLTextAreaElement>)}
      ref={fieldRef as Ref<HTMLTextAreaElement>}
      value={value}
      onChange={(e) => {
        onValue(e.target.value)
        picker.onChange(e)
      }}
      onClick={picker.onChange}
      onKeyUp={picker.onCaret}
      onKeyDown={keyDown}
    />
  ) : (
    <input
      {...(rest as InputHTMLAttributes<HTMLInputElement>)}
      ref={fieldRef as Ref<HTMLInputElement>}
      value={value}
      onChange={(e) => {
        onValue(e.target.value)
        picker.onChange(e)
      }}
      onClick={picker.onChange}
      onKeyUp={picker.onCaret}
      onKeyDown={keyDown}
    />
  )
  return (
    <>
      {field}
      {after}
      {lists ? picker.popover : null}
      {lists ? picker.ask : null}
      {lists ? picker.chips : null}
    </>
  )
}
