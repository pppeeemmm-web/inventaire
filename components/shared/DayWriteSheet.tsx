'use client'

// « Écrire » on the phone (docs/archive/design/2026-11-18/PhoneNav.notes.md, shared fix 2): a writing sheet over
// the page, saved as a Journal entry of that day — no jump into the Atelier. Same rules as the Journal
// form (append only; `#1234` in the text links the work). Its own chunk, loaded when Écrire is tapped
// (PhoneInputBar fetches it after first paint).
// Outbox (docs/archive/design/2026-11-29/PhoneOutbox.md): no network, or « Garder les envois jusqu'au Wi-Fi » on → the line waits on
// the phone with its one-time id and its day, and lands on that day whenever it is sent.
import { linkErrorText } from '@/lib/journal/link-error-text'
import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { PemModalOverlay } from '@/components/shared/PemModalOverlay'
import { createJournalEntry } from '@/app/atelier/(portal)/journal/entry-actions'
import { JOURNAL_ENTRY_SAVED_EVENT } from '@/lib/journal/entry-saved-event'
import { LinkedTextField, useLinkPicker } from '@/components/journal/LinkedTextField'
import { enqueueCapture, isNetworkFailure, keepCaptureOnPhone, newCaptureId, outboxHolding } from '@/lib/mobile/capture-queue'
import { TestSwitch, takeTestStamp } from '@/components/journal/TestSwitch'

const KINDS = [
  { id: 'spark', label: 'je_kind_spark' },
  { id: 'trigger', label: 'je_kind_trigger' },
  { id: 'reflection', label: 'je_kind_reflection' },
  { id: 'note', label: 'je_kind_note' },
] as const

export function DayWriteSheet({ day, initialText = '', onClose }: { day: string; initialText?: string; onClose: () => void }) {
  const { t, lang } = useI18n()
  const router = useRouter()
  const [kind, setKind] = useState<(typeof KINDS)[number]['id']>('spark')
  const [body, setBody] = useState(initialText ? `${initialText.trim()} ` : '')
  const [pending, startTransition] = useTransition()
  const box = useRef<HTMLTextAreaElement>(null)
  const picker = useLinkPicker(body, setBody, { books: true })
  // One-time id for this line: a second tap after a lost answer, or a resend from the outbox, never writes it twice.
  const [clientId] = useState(newCaptureId)
  // The Test stamp (TestStamp.md): off by default; on when the capture box armed it.
  const [test, setTest] = useState(() => takeTestStamp())

  useEffect(() => {
    // Phone: the keyboard opens with the sheet.
    const id = window.setTimeout(() => {
      const el = box.current
      if (!el) return
      el.focus({ preventScroll: true })
      el.setSelectionRange(el.value.length, el.value.length)
    }, 60)
    return () => window.clearTimeout(id)
  }, [])

  const date = new Date(`${day}T12:00:00Z`).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })

  function save() {
    if (!body.trim()) {
      toast.error(t('je_err_empty'))
      return
    }
    if (!picker.guardSave()) return
    startTransition(async () => {
      const links = picker.links.map((l) => ({ kind: l.kind, id: l.id }))
      const keepOnPhone = async () => {
        try {
          await enqueueCapture({ id: clientId, kind: 'entry', fields: { day, kind, body, ...(test ? { test: '1' } : {}), ...(links.length ? { links: JSON.stringify(links) } : {}) }, blob: null, blobName: '', createdAt: Date.now() })
        // eslint-disable-next-line pem-i18n/no-silent-catch -- shown: the sheet stays open with the text
        } catch {
          toast.error(t('vc_err_offline'))
          return
        }
        toast.success(t(outboxHolding() ? 'ob_held_toast' : 'cq_kept'))
        onClose()
      }
      if (keepCaptureOnPhone()) {
        await keepOnPhone()
        return
      }
      let res: Awaited<ReturnType<typeof createJournalEntry>>
      try {
        res = await createJournalEntry({ day, kind, body, links, clientId, test })
      // eslint-disable-next-line pem-i18n/no-silent-catch -- network → kept on the phone; otherwise shown
      } catch (err) {
        if (isNetworkFailure(err)) await keepOnPhone()
        else toast.error(t('je_err_fmt').replace('{msg}', err instanceof Error ? err.message : String(err)))
        return
      }
      if ('error' in res) {
        toast.error(t('je_err_fmt').replace('{msg}', res.error))
        return
      }
      if (res.linkError) toast.error(linkErrorText(res.linkError, t))
      else if (!res.testError) toast.success(t('pn_write_saved'))
      if (res.testError) toast.error(t('ts_stamp_failed').replace('{msg}', res.testError))
      onClose()
      window.dispatchEvent(new CustomEvent(JOURNAL_ENTRY_SAVED_EVENT, { detail: res.id }))
      router.refresh()
    })
  }

  const chip = (on: boolean) => ({
    minHeight: 44, padding: '0 12px', borderRadius: 22, cursor: 'pointer', fontSize: 13,
    border: `1px solid ${on ? 'var(--ac)' : 'var(--bd2)'}`,
    background: on ? 'color-mix(in srgb, var(--ac) 10%, var(--bg0))' : 'var(--bg0)',
    color: on ? 'var(--tx)' : 'var(--tx2)',
  })

  return (
    <PemModalOverlay
      onClose={() => {
        // A started text is never thrown away by a tap beside the sheet.
        if (!body.trim() || body.trim() === initialText.trim()) onClose()
      }}
      panelStyle={{
        alignSelf: 'flex-end', width: '100%', maxWidth: 560, borderRadius: '16px 16px 0 0', border: 0, background: 'var(--bg0)',
        padding: '10px 16px', paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))', boxSizing: 'border-box',
      }}
    >
      <div data-testid="day-write-sheet" style={{ display: 'grid', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h2 style={{ fontSize: 16, margin: 0, flex: 1, minWidth: 0 }}>{t('pn_write_title').replace('{date}', date)}</h2>
          <TestSwitch on={test} onChange={setTest} testId="day-write-test" />
          <button type="button" onClick={onClose} className="btn ghost sm" style={{ minHeight: 44 }}>
            {t('pn_close')}
          </button>
        </div>
        <div role="radiogroup" aria-label={t('je_kind_label')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {KINDS.map((k) => (
            <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} onClick={() => setKind(k.id)} style={chip(kind === k.id)}>
              {t(k.label)}
            </button>
          ))}
        </div>
        <LinkedTextField
          multiline
          picker={picker}
          onValue={setBody}
          fieldRef={box}
          data-testid="day-write-body"
          rows={5}
          value={body}
          // Same cap as `createJournalEntry` (MAX_BODY): the box stops there instead of the save cutting the text unseen.
          maxLength={20_000}
          placeholder={t('je_body_placeholder')}
          aria-label={t('je_body_label')}
          style={{ width: '100%', boxSizing: 'border-box', fontSize: 16, lineHeight: 1.45, padding: 10, borderRadius: 8, border: '1px solid var(--bd2)', background: 'var(--bg1)', color: 'var(--tx)', resize: 'vertical' }}
        />
        <p style={{ margin: 0, fontSize: 11, color: 'var(--tx3)' }}>{t('je_append_only_hint')}</p>
        <button type="button" className="btn primary" data-testid="day-write-save" disabled={pending || !body.trim()} onClick={save} style={{ minHeight: 48 }}>
          {t(pending ? 'je_saving' : 'je_save')}
        </button>
      </div>
    </PemModalOverlay>
  )
}
