'use client'

// « ⏰ → Rappel » on a Journal line (Pem 2026-11-30, docs/archive/design/2026-11-30/Reminders.md §3 step 2): the line stays as
// it is and gets a date (optional) and a person. Its open reminder shows as a ⏰ chip; the chip opens this panel to
// change the date / the person or tick it ✓. Same doors as the « À faire » card (reminder_add / _set / _done).

import { useEffect, useState, type CSSProperties } from 'react'
import { addReminder, doneReminder, setReminder, todoTeam } from '@/app/atelier/reminders-actions'
import { setJournalVisibility } from '@/app/atelier/(portal)/journal/entry-actions'
import { useI18n } from '@/lib/i18n/context'
import { interpolateMessage } from '@/lib/i18n/message-core'
import { toast } from '@/lib/ui/toast'
import type { TodoError, TodoPerson } from '@/lib/todo'

/** `byMe`: I wrote it (the lock is offered on a line whose reminder is mine, for me — private_reminders.sql). */
export type EntryReminder = { id: number; due: string | null; forUserId: string | null; forMe: boolean; byMe?: boolean; forName: string | null }

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const pill = (on: boolean): CSSProperties => ({
  minHeight: 44, padding: '0 12px', borderRadius: 22, border: `1px solid ${on ? 'var(--ac)' : 'var(--bd2)'}`,
  background: on ? 'color-mix(in srgb, var(--ac) 16%, transparent)' : 'none', color: 'var(--tx)', font: 'inherit', fontSize: 14, cursor: 'pointer',
})

export function ReminderChip({ r, onOpen }: { r: EntryReminder; onOpen: () => void }) {
  const { t, lang } = useI18n()
  const when = r.due ? new Date(`${r.due}T12:00:00Z`).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : t('todo_no_date')
  return (
    <button type="button" data-testid="js-reminder-chip" onClick={onOpen}
      style={{ display: 'inline-flex', alignItems: 'center', margin: '6px 0 2px', minHeight: 44, padding: '2px 12px', borderRadius: 999, border: '1px solid var(--ac)', background: 'color-mix(in srgb, var(--ac) 14%, transparent)', color: 'var(--tx)', font: 'inherit', fontSize: 12, cursor: 'pointer' }}>
      {interpolateMessage(t('todo_chip_fmt'), { when, who: r.forMe ? t('todo_me') : r.forName ?? '…' })}
    </button>
  )
}

export function ReminderPanel({ entryId, reminder, today, onClose, onSaved, isPrivate = false, canLock = false }: {
  entryId: number
  /** Its line is locked (only its author reads line and reminder — private_reminders.sql). */
  isPrivate?: boolean
  /** The lock is mine to turn: my line, and no reminder by or for someone else (the door says the same in words). */
  canLock?: boolean
  reminder: EntryReminder | null
  /** YYYY-MM-DD (Paris). */
  today: string
  onClose: () => void
  onSaved: () => Promise<void> | void
}) {
  const { t } = useI18n()
  const [due, setDue] = useState<string | null>(reminder?.due ?? null)
  const [picking, setPicking] = useState(false)
  const [forUser, setForUser] = useState<string | null>(reminder?.forUserId ?? null)
  const [who, setWho] = useState<{ me: string | null; team: TodoPerson[] } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let cancelled = false
    void todoTeam().then((w) => { if (!cancelled) setWho(w) })
    return () => { cancelled = true }
  }, [])
  const others = who ? who.team.filter((p) => p.userId !== who.me) : []
  const mine = forUser == null || forUser === who?.me
  // The person is always named by contact id, « moi » included: on a reminder someone else wrote, an empty « Pour »
  // would mean « back to its author » (reminder_set). Saving waits for the team read for that reason.
  const forContact = who ? who.team.find((p) => p.userId === (forUser ?? who.me))?.contactId ?? null : null

  const choices: Array<[string, string | null]> = [
    [t('todo_no_date'), null], [t('todo_today'), today], [t('todo_tomorrow'), addDays(today, 1)], [t('todo_next_week'), addDays(today, 7)],
  ]
  const fail = (code: TodoError) => toast.error(t(`todo_err_${code}`))
  // Lock / unlock: the line's own door (Kaizen #43); the reminder follows its line.
  const turnLock = async () => {
    setBusy(true)
    const res = await setJournalVisibility(entryId, !isPrivate)
    setBusy(false)
    if ('refused' in res) return toast.error(t(res.refused === 'reminder_for_other' ? 'sp_refused_reminder' : 'todo_err_failed'))
    if ('error' in res) return toast.error(t('todo_err_failed'))
    // A locked recording or photo whose file could not get a new name: said, as the stream's lock item does.
    if (res.fileKept) toast.error(t('sp_file_kept'))
    else toast.success(t(res.visibility === 'private' ? 'todo_private_note' : 'todo_shared_note'))
    await onSaved()
  }

  const save = async () => {
    if (!who) return
    setBusy(true)
    const res = reminder
      ? await setReminder(reminder.id, due, forContact)
      : await addReminder({ entryId, due, forContactId: forContact })
    setBusy(false)
    if (!res.ok) return fail(res.error)
    await onSaved()
  }
  const tick = async () => {
    if (!reminder) return
    setBusy(true)
    const res = await doneReminder(reminder.id)
    setBusy(false)
    if (!res.ok) return fail(res.error)
    toast.success(t('todo_done_line'), { action: { label: t('todo_undo'), onClick: () => void doneReminder(reminder.id, false).then(() => onSaved()) } })
    await onSaved()
  }

  return (
    <div data-testid={`js-reminder-${entryId}`} style={{ display: 'grid', gap: 8, padding: 10, border: '1px solid var(--bd2)', borderRadius: 10, background: 'var(--bg1)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <b style={{ fontSize: 15 }}>{t('todo_sheet_title')}</b>
        <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{t('todo_sheet_note')}</span>
      </div>
      <div data-testid={`js-reminder-lock-${entryId}`} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <span style={{ fontSize: 13, color: 'var(--tx2)' }}>{t(isPrivate ? 'todo_private_note' : 'todo_shared_note')}</span>
        {canLock ? (
          <button type="button" className="btn ghost sm" disabled={busy} onClick={() => void turnLock()} style={{ minHeight: 44 }}>
            {t(isPrivate ? 'todo_share' : 'todo_make_private')}
          </button>
        ) : null}
      </div>
      <span style={{ fontSize: 11, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t('todo_when')}</span>
      <div role="group" aria-label={t('todo_when')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {choices.map(([label, v]) => (
          <button key={label} type="button" aria-pressed={!picking && due === v} onClick={() => { setPicking(false); setDue(v) }} style={pill(!picking && due === v)}>{label}</button>
        ))}
        {picking || (due && !choices.some(([, v]) => v === due)) ? (
          <input type="date" className="input" value={due ?? ''} aria-label={t('todo_due')} onChange={(e) => setDue(e.target.value || null)} style={{ minHeight: 44, fontSize: 16 }} />
        ) : (
          <button type="button" onClick={() => setPicking(true)} style={pill(false)}>{t('todo_pick_date')}</button>
        )}
      </div>
      {others.length && isPrivate ? (
        <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{t('todo_private_people')}</span>
      ) : others.length ? (
        <>
          <span style={{ fontSize: 11, color: 'var(--tx3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{t('todo_for')}</span>
          <div role="group" aria-label={t('todo_for')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button type="button" aria-pressed={mine} onClick={() => setForUser(who?.me ?? null)} style={pill(mine)}>{t('todo_me')}</button>
            {others.map((p) => (
              <button key={p.contactId} type="button" aria-pressed={forUser === p.userId} onClick={() => setForUser(p.userId)} style={pill(forUser === p.userId)}>@ {p.name}</button>
            ))}
          </div>
        </>
      ) : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
        <button type="button" className="btn sm" data-testid={`js-reminder-save-${entryId}`} disabled={busy || !who} onClick={() => void save()} style={{ minHeight: 44, background: 'var(--ac)', color: 'var(--bg0)', borderColor: 'var(--ac)' }}>
          {t('todo_save')}
        </button>
        {reminder ? (
          <button type="button" className="btn sm" disabled={busy} onClick={() => void tick()} style={{ minHeight: 44 }}>{t('todo_done_line')}</button>
        ) : null}
        <button type="button" className="btn ghost sm" onClick={onClose} style={{ minHeight: 44 }}>{t('js_cancel')}</button>
      </div>
    </div>
  )
}

/** The Journal day pages that are not the stream (phone `/hub?day=`, desk `?seance=`): the same chip, button and panel
 *  as a stream card (principle 10), next to a line's other tools. */
export function EntryReminderTools({ entry, onSaved, style, chip = false, initialOpen = false }: {
  entry: { id: number; hidden?: boolean; visibility: string; mine?: boolean; reminder?: EntryReminder | null }
  onSaved: () => Promise<void> | void
  style?: CSSProperties
  /** Show the ⏰ chip here too (the old day page draws no chip on the line itself). */
  chip?: boolean
  /** Opened from the line's ⏰ chip: the panel is open at once (one tap, `/hub/today`). */
  initialOpen?: boolean
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(initialOpen)
  // A private line is only ever read by its author: its reminder follows it (private_reminders.sql, R2).
  if (entry.hidden) return null
  // Today, Paris (YYYY-MM-DD).
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  return (
    <>
      {chip && entry.reminder ? <ReminderChip r={entry.reminder} onOpen={() => setOpen(true)} /> : null}
      <button type="button" className="btn ghost sm" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={style}>
        {t(entry.reminder ? 'todo_sheet_title' : 'todo_to_reminder')}
      </button>
      {open ? (
        <div style={{ flexBasis: '100%', width: '100%' }}>
          <ReminderPanel entryId={entry.id} reminder={entry.reminder ?? null} today={today} onClose={() => setOpen(false)} onSaved={async () => { setOpen(false); await onSaved() }}
            isPrivate={entry.visibility === 'private'}
            canLock={entry.visibility === 'private' || (!!entry.mine && (!entry.reminder || (entry.reminder.byMe === true && entry.reminder.forMe)))} />
        </div>
      ) : null}
    </>
  )
}
