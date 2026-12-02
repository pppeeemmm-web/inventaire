'use client'

// "See again" (owner GO 2026-11-13): up to three things to look at again today — an old entry,
// a work with no link, a close pair of works. It only chooses; it writes no text. Same picks
// all day. Shown at the top of the Journal today page and in Overview.

import Link from 'next/link'
import { useOnTopLinks } from '@/components/atelier/on-top/OpenOnTopProvider'
import { useCallback, useEffect, useState, useTransition, type CSSProperties } from 'react'
import { dismissSeeAgain, getSeeAgain, linkSeeAgainPair, type SeeAgainSlots, type SeeAgainWork } from '@/app/atelier/see-again/actions'
import { thumbUrl } from '@/lib/data'
import { openReadOr } from '@/lib/atelier/open-reads'
import { overviewOpenKey } from '@/lib/atelier/open-read-keys'
import { ImageLoupe } from '@/components/atelier/ImageLoupe'
import { WORK_LINK_TYPES, type WorkLinkType } from '@/lib/work-links'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { PHONE_WRITE_EVENT } from '@/lib/phone-write-event'

/** Journal page listens for this to open its entry form with the text prefilled. */
export const JOURNAL_COMPOSE_EVENT = 'pem:journal-compose'

const btn: CSSProperties = { minHeight: 44, fontSize: 11, letterSpacing: 0.5 }

export function SeeAgainCard({
  context,
  initialSlots,
  oneAtATime = false,
}: {
  context: 'journal' | 'overview' | 'today'
  /** Already read on the server (phone « Aujourd'hui »): no read on mount. */
  initialSlots?: SeeAgainSlots
  /** Phone « Aujourd'hui » (R2): one slot at a time, « 1 / 3 › » steps to the next. */
  oneAtATime?: boolean
}) {
  const { t, lang } = useI18n()
  const onTopLinks = useOnTopLinks()
  const [slots, setSlots] = useState<SeeAgainSlots | null>(initialSlots ?? null)
  const [step, setStep] = useState(0)
  const [pending, startTransition] = useTransition()
  /** Link picker on the close pair: from → to, of a type (owner 2026-11-13: links have a direction). */
  const [linking, setLinking] = useState<{ from: number; to: number; type: WorkLinkType } | null>(null)

  /** `open`: first read on mount (Overview's combined read when there is one); reloads after an action read directly. */
  const load = useCallback(async (open = false) => {
    const res = open ? await openReadOr(overviewOpenKey.seeAgain, () => getSeeAgain()) : await getSeeAgain()
    if ('error' in res) return
    setSlots(res)
  }, [])
  useEffect(() => {
    if (!initialSlots) void load(true)
  }, [load, initialSlots])

  function write(text: string) {
    if (context === 'journal') {
      window.dispatchEvent(new CustomEvent(JOURNAL_COMPOSE_EVENT, { detail: text }))
    } else if (context === 'today') {
      // Phone day screen: the Écrire sheet opens over the day (PhoneInputBar), no jump into the Journal.
      window.dispatchEvent(new CustomEvent(PHONE_WRITE_EVENT, { detail: text }))
    } else {
      window.location.assign(`/atelier/journal?today=1&write=${encodeURIComponent(text)}`)
    }
  }

  function run(fn: () => Promise<{ ok: true } | { error: string }>, done?: string) {
    startTransition(async () => {
      const res = await fn()
      if ('error' in res) {
        toast.error(res.error)
        return
      }
      if (done) toast.success(done)
      await load()
    })
  }

  if (!slots || (!slots.then && !slots.alone && !slots.close)) return null
  const present = (['then', 'alone', 'close'] as const).filter((k) => slots[k])
  const current = present[step % present.length]
  /** All slots, or only the current one when `oneAtATime`. */
  const show = (k: (typeof present)[number]) => !oneAtATime || k === current
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <section
      data-testid="see-again-card"
      style={{ background: 'var(--bg1)', border: '1px solid var(--bd)', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div className="t-eyebrow" style={{ color: 'var(--tx3)', flex: 1 }}>{t('sa_title')}</div>
        {oneAtATime && present.length > 1 ? (
          <button
            type="button"
            className="btn ghost sm"
            data-testid="see-again-next"
            aria-label={t('sa_next')}
            onClick={() => {
              setLinking(null)
              setStep((n) => n + 1)
            }}
            style={{ ...btn, minWidth: 44 }}
          >
            {`${present.indexOf(current) + 1} / ${present.length} ›`}
          </button>
        ) : null}
      </div>

      {slots.then && show('then') ? (
        <Slot label={t(slots.then.sameWeek ? 'sa_then_week' : 'sa_then_older')}>
          <div className="t-mono-sm" style={{ fontSize: 11, color: 'var(--tx3)' }}>{dayLabel(slots.then.day)}</div>
          <p style={{ margin: '2px 0 6px', fontSize: 13, lineHeight: 1.45, color: 'var(--tx)', overflowWrap: 'anywhere' }}>
            {slots.then.snippet}
            {slots.then.snippet.length >= 220 ? '…' : ''}
          </p>
          <Actions>
            <Link href={context === 'today' ? `/hub?day=${slots.then.day}` : `/atelier/journal?day=${slots.then.day}`} className="btn ghost sm" style={{ ...btn, display: 'inline-flex', alignItems: 'center' }}>
              {t('sa_open_day')}
            </Link>
            <button type="button" className="btn ghost sm" style={btn} disabled={pending} onClick={() => run(() => dismissSeeAgain('then', slots.then!.id))}>
              {t('sa_hide')}
            </button>
          </Actions>
        </Slot>
      ) : null}

      {slots.alone && show('alone') ? (
        <Slot label={t('sa_alone')}>
          <WorkLine w={slots.alone} untitled={t('sa_untitled')} />
          <Actions>
            <Link {...onTopLinks.work(slots.alone.id)} className="btn ghost sm" style={{ ...btn, display: 'inline-flex', alignItems: 'center' }}>
              {t('sa_open_work')}
            </Link>
            <button type="button" className="btn ghost sm" style={btn} onClick={() => write(`#${slots.alone!.id} `)}>
              {t('sa_write')}
            </button>
            <button type="button" className="btn ghost sm" style={btn} disabled={pending} onClick={() => run(() => dismissSeeAgain('alone', slots.alone!.id))}>
              {t('sa_hide')}
            </button>
          </Actions>
        </Slot>
      ) : null}

      {slots.close && show('close') ? (
        <Slot label={t('sa_close')}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <WorkLine w={slots.close.a} untitled={t('sa_untitled')} />
            <WorkLine w={slots.close.b} untitled={t('sa_untitled')} />
          </div>
          {linking ? (
            <div data-testid="see-again-link-picker" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>#{linking.from}</span>
                <select
                  value={linking.type}
                  aria-label={t('sa_link_type')}
                  onChange={(e) => setLinking({ ...linking, type: e.target.value as WorkLinkType })}
                  style={{ minHeight: 44, padding: '6px 8px', fontSize: 13, background: 'var(--bg0)', border: '1px solid var(--bd)', color: 'var(--tx)', flex: '1 1 140px' }}
                >
                  {WORK_LINK_TYPES.map((k) => (
                    <option key={k} value={k}>
                      {t(`wl_${k}_out` as Parameters<typeof t>[0])}
                    </option>
                  ))}
                </select>
                <span style={{ fontSize: 13, fontWeight: 600 }}>#{linking.to}</span>
                <button
                  type="button"
                  className="btn ghost sm"
                  style={{ ...btn, minWidth: 44 }}
                  aria-label={t('sa_link_swap')}
                  title={t('sa_link_swap')}
                  onClick={() => setLinking({ ...linking, from: linking.to, to: linking.from })}
                >
                  ⇄
                </button>
              </div>
              <Actions>
                <button
                  type="button"
                  className="btn primary sm"
                  style={btn}
                  disabled={pending}
                  onClick={() => {
                    const l = linking
                    setLinking(null)
                    run(() => linkSeeAgainPair(l.from, l.to, l.type), t('sa_linked'))
                  }}
                >
                  {t('sa_link_save')}
                </button>
                <button type="button" className="btn ghost sm" style={btn} onClick={() => setLinking(null)}>
                  {t('sa_link_cancel')}
                </button>
              </Actions>
            </div>
          ) : null}
          <Actions>
            <button
              type="button"
              className="btn primary sm"
              style={btn}
              disabled={pending || !!linking}
              onClick={() => setLinking({ from: slots.close!.a.id, to: slots.close!.b.id, type: 'proximity' })}
            >
              {t('sa_link')}
            </button>
            <button
              type="button"
              className="btn ghost sm"
              style={btn}
              disabled={pending}
              onClick={() => run(() => dismissSeeAgain('close', slots.close!.a.id, slots.close!.b.id))}
            >
              {t('sa_not_related')}
            </button>
            <button type="button" className="btn ghost sm" style={btn} onClick={() => write(`#${slots.close!.a.id} #${slots.close!.b.id} `)}>
              {t('sa_write')}
            </button>
          </Actions>
        </Slot>
      ) : null}
    </section>
  )
}

function Slot({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ borderLeft: '2px solid var(--ac)', paddingLeft: 10 }}>
      <div className="t-mono-sm" style={{ fontSize: 10, letterSpacing: 1, textTransform: 'uppercase', color: 'var(--ac)', marginBottom: 4 }}>
        {label}
      </div>
      {children}
    </div>
  )
}

function Actions({ children }: { children: React.ReactNode }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>{children}</div>
}

function WorkLine({ w, untitled }: { w: SeeAgainWork; untitled: string }) {
  // Pem 2026-11-14: tapping a work here must not leave the Journal for Inventory — a tap (or a long
  // press) shows the picture full screen, any tap closes it; « Ouvrir l'œuvre » still opens the card.
  const src = thumbUrl(w.image)
  const line = (
    <div data-testid={`see-again-work-${w.id}`} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44 }}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- R2 thumbnails, same as the inventory list
        <img src={src} alt="" width={56} height={56} style={{ width: 56, height: 56, objectFit: 'cover', flexShrink: 0, border: '1px solid var(--bd)' }} />
      ) : null}
      <span style={{ fontSize: 13, minWidth: 0, overflowWrap: 'anywhere' }}>
        #{w.id} {w.title?.trim() || untitled}
      </span>
    </div>
  )
  return w.image ? (
    <ImageLoupe file={w.image} alt={w.title?.trim() || untitled} tapOpens>
      {line}
    </ImageLoupe>
  ) : (
    line
  )
}
