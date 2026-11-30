'use client'

// What waits on the phone (lib/mobile/capture-queue.ts): the sender, and the « en attente d'envoi » cards on
// today's page of the stream. The sender runs when a page opens, when the network returns and every minute
// while something waits; each card offers « Envoyer maintenant » (its one action) and « Supprimer » under ⋯.
// The outbox (PhoneOutbox.md): « Garder les envois jusqu'au Wi-Fi » stops the sender; « Envoyer » (the bar on /hub,
// a card) sends anyway.

import { useCallback, useEffect, useState, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { MAIN_ACTION_STYLE } from '@/lib/ui/main-action'
import { CAPTURE_QUEUE_EVENT, flushCaptures, listCaptures, outboxHolding, removeCapture, setOutboxHolding, takeCaptureSentDays, takeCaptureTestFailures, takeCaptureTextFailures, type QueuedCapture } from '@/lib/mobile/capture-queue'
import { doorErrorText } from '@/components/journal/DeskImageCapture'
import { linkErrorText } from '@/lib/journal/link-error-text'

/** Says each saved capture whose text or links did not save (never a silent « ok »). */
function sayFailures(t: ReturnType<typeof useI18n>['t']) {
  for (const f of takeCaptureTextFailures())
    toast.error(
      f.what === 'links' && f.why.startsWith('lookup:')
        ? linkErrorText(f.why, t)
        : t(f.what === 'links' ? 'ob_links_failed' : 'insp_text_failed').replace('{why}', doorErrorText(f.why, t)),
    )
  // Saved, but the Test stamp was not set (TestStamp.md): ⋯ → « Marquer comme test » on its card.
  for (const f of takeCaptureTestFailures()) toast.error(t('ts_stamp_failed').replace('{msg}', f.why))
}

/** « Garder les envois jusqu'au Wi-Fi » on this phone, kept in step across the screens that show it. */
export function useOutboxHolding(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const read = () => setOn(outboxHolding())
    read()
    window.addEventListener(CAPTURE_QUEUE_EVENT, read)
    return () => window.removeEventListener(CAPTURE_QUEUE_EVENT, read)
  }, [])
  return [on, setOutboxHolding]
}

/** The switch itself: one row, ≥44 px, used in ☰ and on the outbox bar. */
export function OutboxSwitch({ withHint = false }: { withHint?: boolean }) {
  const { t } = useI18n()
  const [on, set] = useOutboxHolding()
  return (
    <label data-testid="outbox-hold" style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, cursor: 'pointer', fontSize: 15 }}>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} data-testid="outbox-hold-input" style={{ width: 22, height: 22, flex: 'none', accentColor: 'var(--ac)' }} />
      <span style={{ display: 'grid', gap: 2 }}>
        <span>{t('ob_hold_label')}</span>
        {withHint ? <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{t('ob_hold_hint')}</span> : null}
      </span>
    </label>
  )
}

export function useCaptureQueue(): QueuedCapture[] {
  const [items, setItems] = useState<QueuedCapture[]>([])
  useEffect(() => {
    let alive = true
    const load = () =>
      void listCaptures()
        .then((rows) => {
          if (alive) setItems(rows)
        })
        // eslint-disable-next-line pem-i18n/no-silent-catch -- no IndexedDB (private window): nothing can wait here
        .catch(() => undefined)
    load()
    window.addEventListener(CAPTURE_QUEUE_EVENT, load)
    return () => {
      alive = false
      window.removeEventListener(CAPTURE_QUEUE_EVENT, load)
    }
  }, [])
  return items
}

/** Sends what waits: on open, when the network returns, and every minute while something waits. */
export function CaptureQueueFlusher({ onSent }: { onSent?: (days: string[]) => void }) {
  const items = useCaptureQueue()
  const { t } = useI18n()
  const waiting = items.length > 0
  const run = useCallback(() => {
    void flushCaptures().then((n) => {
      sayFailures(t)
      if (n > 0) {
        toast.success(`${t('cq_sent')} (${n})`)
        onSent?.(takeCaptureSentDays())
      }
    })
  }, [onSent, t])
  useEffect(() => {
    run()
    window.addEventListener('online', run)
    return () => window.removeEventListener('online', run)
  }, [run])
  useEffect(() => {
    if (!waiting) return
    const id = window.setInterval(run, 60_000)
    return () => window.clearInterval(id)
  }, [waiting, run])
  return null
}

/** « 12 nov. » for the day a queued capture was dropped on (a local day, YYYY-MM-DD). */
function shortQueuedDay(day: string, lang: string): string {
  const [y, m, d] = day.split('-').map(Number)
  if (!y || !m || !d) return day
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

const card: CSSProperties = { border: '1px dashed var(--ac2)', borderRadius: 10, background: 'var(--bg2)', padding: '10px 12px' }

function QueuedCard({ c, onSent }: { c: QueuedCapture; onSent?: (days: string[]) => void }) {
  const { t, lang } = useI18n()
  const [url, setUrl] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!c.blob) return
    const u = URL.createObjectURL(c.blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [c.blob])
  const time = new Date(c.createdAt).toLocaleTimeString(lang === 'fr' ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })
  const sendNow = async () => {
    setBusy(true)
    const n = await flushCaptures({ force: true })
    sayFailures(t)
    setBusy(false)
    if (n > 0) {
      toast.success(`${t('cq_sent')} (${n})`)
      onSent?.(takeCaptureSentDays())
    } else if (typeof navigator !== 'undefined' && navigator.onLine === false) toast.error(t('cq_still_offline'))
  }
  return (
    <article data-testid={`js-queued-${c.id}`} style={card}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 12, color: 'var(--tx3)' }}>
        <span>{time}</span>
        <span style={{ color: 'var(--ac)' }}>{t(c.kind === 'voice' ? 'js_kind_voice' : c.kind === 'entry' ? 'ob_kind_entry' : 'js_kind_photo')}</span>
        {c.fields.day ? <span data-testid={`js-queued-day-${c.id}`}>→ {t('cq_for_day').replace('{day}', shortQueuedDay(c.fields.day, lang))}</span> : null}
        <span style={{ color: c.error ? 'var(--rust)' : 'var(--tx3)' }}>· {c.error ? t('cq_refused').replace('{msg}', doorErrorText(c.error, t)) : t('cq_waiting')}</span>
      </div>
      {url && c.kind === 'voice' ? <audio controls preload="none" src={url} style={{ display: 'block', width: '100%', margin: '6px 0', height: 36 }} /> : null}
      {/* eslint-disable-next-line @next/next/no-img-element -- local picture waiting on the phone */}
      {url && c.kind === 'photo' ? <img src={url} alt="" style={{ display: 'block', maxWidth: '100%', maxHeight: 260, objectFit: 'contain', borderRadius: 8, margin: '6px 0' }} /> : null}
      {c.fields.transcript?.trim() ? <p style={{ margin: '4px 0', fontSize: 15, lineHeight: 1.5 }}>{c.fields.transcript}</p> : null}
      {c.kind === 'entry' && c.fields.body?.trim() ? <p data-testid={`js-queued-body-${c.id}`} style={{ margin: '4px 0', fontSize: 15, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{c.fields.body}</p> : null}
      {c.fields.caption?.trim() ? <p style={{ margin: '4px 0', fontSize: 15, lineHeight: 1.5 }}>{c.fields.caption}</p> : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
        <button type="button" className="btn sm" disabled={busy} onClick={() => void sendNow()} style={{ minHeight: 44, ...MAIN_ACTION_STYLE }}>
          {t('cq_send_now')}
        </button>
        <button type="button" aria-label={t('js_menu_delete')} onClick={() => setAsking(true)} style={{ marginLeft: 'auto', minWidth: 44, minHeight: 44, background: 'none', border: 0, color: 'var(--tx3)', cursor: 'pointer', fontSize: 18 }}>
          ⋯
        </button>
      </div>
      {asking ? (
        <div role="alertdialog" style={{ marginTop: 8, padding: 10, border: '1px solid var(--rust)', borderRadius: 8, display: 'grid', gap: 8 }}>
          <p style={{ margin: 0, fontSize: 13 }}>{t('cq_delete_ask')}</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn ghost sm" onClick={() => setAsking(false)} style={{ minHeight: 44 }}>
              {t('je_voice_delete_no')}
            </button>
            <button type="button" className="btn sm" onClick={() => void removeCapture(c.id)} style={{ marginLeft: 'auto', minHeight: 44, color: 'var(--rust)', borderColor: 'var(--rust)' }}>
              {t('je_voice_delete_yes')}
            </button>
          </div>
        </div>
      ) : null}
    </article>
  )
}

/** The captures waiting on this phone, as cards (top of today's page in the stream). */
export function QueuedCaptureCards({ onSent }: { onSent?: (days: string[]) => void }) {
  const items = useCaptureQueue()
  if (!items.length) return null
  return (
    <div data-testid="js-queued" style={{ display: 'grid', gap: 10, paddingTop: 10 }}>
      {items.map((c) => (
        <QueuedCard key={c.id} c={c} onSent={onSent} />
      ))}
    </div>
  )
}

/**
 * The outbox bar at the top of today on /hub (Aujourd'hui and the stream): how many wait, « Envoyer » (sends anyway,
 * switch or not) and the switch. Shown when something waits or the switch is on; otherwise nothing.
 */
export function OutboxBar({ onSent }: { onSent?: (days: string[]) => void }) {
  const { t } = useI18n()
  const items = useCaptureQueue()
  const [holding] = useOutboxHolding()
  const [busy, setBusy] = useState(false)
  if (!items.length && !holding) return null
  const send = async () => {
    setBusy(true)
    const n = await flushCaptures({ force: true })
    sayFailures(t)
    setBusy(false)
    if (n > 0) {
      toast.success(`${t('cq_sent')} (${n})`)
      onSent?.(takeCaptureSentDays())
    } else if (typeof navigator !== 'undefined' && navigator.onLine === false) toast.error(t('cq_still_offline'))
  }
  return (
    <section data-testid="outbox-bar" style={{ border: '1px dashed var(--ac2)', borderRadius: 10, background: 'var(--bg2)', padding: '6px 12px', margin: '8px 0', display: 'grid', gap: 4 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minHeight: 44 }}>
        <span data-testid="outbox-count" style={{ fontSize: 14, color: items.length ? 'var(--tx)' : 'var(--tx3)' }}>
          {items.length ? t('ob_waiting').replace('{n}', String(items.length)) : t('ob_bar_held')}
        </span>
        {items.length ? (
          <button type="button" className="btn sm" data-testid="outbox-send" disabled={busy} onClick={() => void send()} style={{ marginLeft: 'auto', minHeight: 44, minWidth: 44, ...MAIN_ACTION_STYLE }}>
            {t('ob_send')}
          </button>
        ) : null}
      </div>
      <OutboxSwitch />
    </section>
  )
}
