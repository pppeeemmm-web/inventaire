'use client'

// « + Rappel » — one form for the « À faire » card (desk) and its phone section (Pem 2026-11-30).
// Text through THE text box (`#` / `@`, principle 13), optional date, « Pour » a team member. The door writes the
// Journal line on today and the reminder, all or nothing; the picked links go on that line.

import { useState, type CSSProperties, type FormEvent } from 'react'
import { LinkedTextField, useLinkPicker } from '@/components/journal/LinkedTextField'
import { addReminder } from '@/app/atelier/reminders-actions'
import { useI18n } from '@/lib/i18n/context'
import { interpolateMessage } from '@/lib/i18n/message-core'
import { toast } from '@/lib/ui/toast'
import type { TodoPerson } from '@/lib/todo'
import { linkErrorText } from '@/lib/journal/link-error-text'

export function TodoAddForm({ team, me, phone, onAdded }: {
  team: TodoPerson[]
  me: string | null
  phone?: boolean
  onAdded: () => void
}) {
  const { t } = useI18n()
  const [text, setText] = useState('')
  const [due, setDue] = useState('')
  const [forId, setForId] = useState('') // '' = me
  // Private by default (Pem 01/12): only its author sees it. A reminder for someone else is shared (R4).
  const [priv, setPriv] = useState(true)
  const [busy, setBusy] = useState(false)
  const picker = useLinkPicker(text, setText)
  const others = team.filter((p) => p.userId !== me)

  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    const body = text.trim()
    if (!body || busy) return
    setBusy(true)
    const res = await addReminder({
      text: body, due: due || null, forContactId: forId ? Number(forId) : null, private: priv && !forId,
      links: picker.links.map((l) => ({ kind: l.kind, id: l.id })),
    })
    setBusy(false)
    if (!res.ok) {
      toast.error(t(`todo_err_${res.error}`))
      return
    }
    setText('')
    setDue('')
    setForId('')
    setPriv(true)
    picker.clear()
    if (res.linkError) toast.error(linkErrorText(res.linkError, t))
    else toast.success(t('todo_added'))
    onAdded()
  }

  const h = phone ? 44 : 30
  const field: CSSProperties = { minHeight: h, border: '1px solid var(--bd2)', borderRadius: 4, background: 'var(--bg0)', color: 'var(--tx)', font: 'inherit', fontSize: phone ? 16 : 12, padding: '0 6px' }
  return (
    <form data-testid="todo-add" onSubmit={(e) => void submit(e)} onClick={(e) => e.stopPropagation()}
      style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: phone ? '8px 12px' : '6px 12px', borderBottom: '1px solid var(--bg2)' }}>
      <div style={{ flex: '1 1 180px', minWidth: 0, position: 'relative' }}>
        <LinkedTextField picker={picker} value={text} onValue={setText} aria-label={t('todo_add_label')} placeholder={t('todo_add_placeholder')}
          maxLength={500} style={{ ...field, width: '100%' }} />
      </div>
      <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label={t('todo_due')} title={t('todo_due')} style={{ ...field, flex: phone ? '1 1 140px' : 'none' }} />
      {others.length ? (
        <select value={forId} onChange={(e) => { setForId(e.target.value); setPriv(!e.target.value) }} aria-label={t('todo_for')} style={{ ...field, flex: phone ? '1 1 140px' : 'none', maxWidth: '100%' }}>
          <option value="">{t('todo_for_me')}</option>
          {others.map((p) => (
            <option key={p.contactId} value={p.contactId}>{interpolateMessage(t('todo_for_fmt'), { name: p.name })}</option>
          ))}
        </select>
      ) : null}
      <button type="button" data-testid="todo-add-private" aria-pressed={priv && !forId} disabled={!!forId}
        onClick={() => setPriv((v) => !v)} title={t('todo_private_hint')}
        style={{ ...field, flex: 'none', padding: '0 10px', cursor: forId ? 'default' : 'pointer', opacity: forId ? 0.6 : 1,
          borderColor: priv && !forId ? 'var(--ac)' : 'var(--bd2)' }}>
        {t(priv && !forId ? 'todo_private_on' : 'todo_private_off')}
      </button>
      <button type="submit" disabled={busy || !text.trim()}
        style={{ minHeight: h, padding: '0 12px', border: 0, borderRadius: 4, background: 'var(--ac)', color: 'var(--bg0)', font: 'inherit', fontSize: phone ? 15 : 12, fontWeight: 600, cursor: 'pointer', opacity: busy || !text.trim() ? 0.6 : 1 }}>
        {t('todo_add')}
      </button>
    </form>
  )
}
