'use client'

// « À décider » (design 2026-11-29 TeamInputs.md §4): what the team added waits for Pem — Accepter / Plus tard / Refuser,
// and the links they suggested, ✓ / ✗. The same list on the phone and the desk (the Fil: `/hub/fil`, the Overview column), the same doors:
// `decideTeamInput`, `decideJournalLink`, and a team member's stream colour (`decideStreamMark`, StreamDecide.md §4).
// Each answer is taken from the door; the page is read again after it.

import { useState, useTransition, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { imageUrl, thumbUrl } from '@/lib/data'
import { decideJournalLink, decideTeamInput } from '@/app/atelier/(portal)/journal/entry-actions'
import { decideStreamMark } from '@/app/atelier/(portal)/journal/stream-mark-actions'
import { STREAM_COLOUR, type Stream } from '@/lib/journal/streams'
import { getSignedUrl } from '@/app/atelier/(portal)/vault/actions'
import type { WaitingColour, WaitingInput, WaitingLink, WaitingList } from '@/lib/journal/team-inputs'
import { LinkedText } from '@/components/journal/LinkedText'

const card: CSSProperties = { background: 'var(--bg1)', border: '1px solid var(--bd)', borderRadius: 10, padding: '10px 12px', display: 'grid', gap: 8, minWidth: 0 }
const meta: CSSProperties = { fontSize: 12, color: 'var(--tx3)', display: 'flex', flexWrap: 'wrap', gap: 6 }
/** Wrap in a narrow column (desk Overview's left column): side by side when there is room, else one under the other. */
const btn: CSSProperties = { minHeight: 44, flex: '1 1 96px', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }

const STREAM_LABEL: Record<Stream, 'js_stream_creation' | 'js_stream_business' | 'js_stream_operations'> = {
  creation: 'js_stream_creation',
  business: 'js_stream_business',
  operations: 'js_stream_operations',
}

/** Colours as dots with their names; an empty list says « aucune couleur ». */
function Colours({ streams }: { streams: Stream[] }) {
  const { t } = useI18n()
  if (!streams.length) return <span>{t('ti_colour_none')}</span>
  return (
    <span style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
      {streams.map((s) => (
        <span key={s} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <i style={{ width: 9, height: 9, borderRadius: '50%', display: 'inline-block', background: STREAM_COLOUR[s] }} />
          {t(STREAM_LABEL[s])}
        </span>
      ))}
    </span>
  )
}

function ColourCard({ c, busy, onDecide }: { c: WaitingColour; busy: boolean; onDecide: (markId: number, ok: boolean) => void }) {
  const { t } = useI18n()
  const day = useDay()
  return (
    <article data-testid={`ti-colour-${c.markId}`} style={card}>
      <div style={meta}>
        <span>{c.item.day ? t('ti_by_on').replace('{name}', c.author).replace('{day}', day(c.item.day)) : c.author}</span>
        {c.item.href ? (
          <a href={c.item.href} style={{ color: 'var(--ac)' }}>
            {t('ti_colour_open')}
          </a>
        ) : null}
      </div>
      <div style={{ fontSize: 14, color: 'var(--tx2)', overflowWrap: 'anywhere' }}>{c.item.text}</div>
      <div style={{ display: 'grid', gap: 4, fontSize: 13 }}>
        <div style={{ color: 'var(--tx3)', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {t('ti_colour_now')} {c.current ? <Colours streams={c.current.streams} /> : <span>{t('ti_colour_by_kind')}</span>}
          {c.current?.guessed ? <span>{t('ti_colour_guessed')}</span> : null}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {t('ti_colour_proposed')} <Colours streams={c.streams} />
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button type="button" className="btn primary" disabled={busy} data-testid={`ti-colour-accept-${c.markId}`} onClick={() => onDecide(c.markId, true)} style={btn}>
          {t('ti_accept')}
        </button>
        <button type="button" className="btn ghost" disabled={busy} data-testid={`ti-colour-refuse-${c.markId}`} onClick={() => onDecide(c.markId, false)} style={{ ...btn, color: 'var(--rust)' }}>
          {t('ti_refuse')}
        </button>
      </div>
    </article>
  )
}

function useDay() {
  const { lang } = useI18n()
  return (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' })
}

function LinkRow({ link, busy, onDecide }: { link: WaitingLink; busy: boolean; onDecide: (l: WaitingLink, ok: boolean) => void }) {
  const { t } = useI18n()
  const title = link.title ?? t('ti_link_untitled')
  const icon = link.kind === 'oeuvre' ? '🖼' : link.kind === 'contact' ? '👤' : '✦'
  return (
    <div data-testid={`ti-link-${link.linkId}`} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14 }}>
      <span aria-hidden="true">{icon}</span>
      <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
        {link.kind === 'oeuvre' ? `#${link.targetId} ` : ''}
        {title}
      </span>
      <button type="button" className="btn sm" disabled={busy} aria-label={t('ti_link_ok_aria').replace('{title}', title)} data-testid={`ti-link-ok-${link.linkId}`} onClick={() => onDecide(link, true)} style={{ minWidth: 44, minHeight: 44 }}>
        ✓
      </button>
      <button type="button" className="btn ghost sm" disabled={busy} aria-label={t('ti_link_no_aria').replace('{title}', title)} data-testid={`ti-link-no-${link.linkId}`} onClick={() => onDecide(link, false)} style={{ minWidth: 44, minHeight: 44 }}>
        ✗
      </button>
    </div>
  )
}

function InputCard({ item, busy, onDecide }: { item: WaitingInput; busy: boolean; onDecide: (id: number, d: 'accept' | 'park' | 'refuse') => void }) {
  const { t } = useI18n()
  const day = useDay()
  const openScan = async () => {
    if (!item.document?.storagePath) return
    const res = await getSignedUrl(item.document.storagePath)
    if ('error' in res) toast.error(t('ti_err').replace('{why}', res.error))
    else window.open(res.url, '_blank', 'noopener')
  }
  const showText = item.body.trim() && item.body.trim() !== '📷'
  return (
    <article data-testid={`ti-item-${item.id}`} data-review={item.review} style={{ ...card, ...(item.review === 'parked' ? { opacity: 0.6 } : {}) }}>
      <div style={meta}>
        <span>{t('ti_by_on').replace('{name}', item.author).replace('{day}', day(item.day))}</span>
        <span style={{ color: 'var(--ac)' }}>· {t(`ti_medium_${item.medium}` as const)}</span>
      </div>
      {item.imageKey ? (
        <a href={imageUrl(item.imageKey) ?? undefined} target="_blank" rel="noreferrer" style={{ display: 'block' }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- R2 AVIF thumb, like the stream */}
          <img src={thumbUrl(item.imageKey) ?? undefined} alt="" loading="lazy" style={{ display: 'block', maxWidth: '100%', maxHeight: 280, objectFit: 'contain', borderRadius: 8, background: 'var(--bg3)' }} />
        </a>
      ) : null}
      {item.audioKey && imageUrl(item.audioKey) ? <audio controls preload="none" src={imageUrl(item.audioKey) as string} style={{ display: 'block', width: '100%', height: 36 }} /> : null}
      {showText ? (
        <div style={{ fontSize: 15, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
          <LinkedText text={item.body} />
        </div>
      ) : null}
      {item.document?.storagePath ? (
        <button type="button" className="btn ghost sm" onClick={() => void openScan()} data-testid={`ti-scan-${item.id}`} style={{ minHeight: 44, justifySelf: 'start' }}>
          📄 {t('ti_open_scan')}
        </button>
      ) : null}
      {item.links.length ? (
        // Confirmed once the input is accepted (a link on an input then refused would show on the work's page): read here,
        // ✓ / ✗ in « Liens proposés » after « Accepter ».
        <div data-testid={`ti-links-${item.id}`} style={{ display: 'grid', gap: 2, borderTop: '1px solid var(--bd)', paddingTop: 6 }}>
          {item.links.some((l) => l.own) ? <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{t('ti_links_with')}</span> : null}
          {item.links.filter((l) => l.own).map((l) => (
            <span key={l.linkId} data-testid={`ti-own-link-${l.linkId}`} style={{ fontSize: 14, overflowWrap: 'anywhere' }}>
              ✦ {t('ti_new_idea').replace('{title}', l.title ?? t('ti_link_untitled'))}
            </span>
          ))}
          {item.links.some((l) => !l.own) ? <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{t('ti_links_after')}</span> : null}
          {item.links.filter((l) => !l.own).map((l) => (
            <span key={l.linkId} style={{ fontSize: 14, overflowWrap: 'anywhere' }}>
              {l.kind === 'oeuvre' ? `🖼 #${l.targetId} ` : l.kind === 'contact' ? '👤 ' : '✦ '}
              {l.title ?? t('ti_link_untitled')}
            </span>
          ))}
        </div>
      ) : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        <button type="button" className="btn primary" disabled={busy} data-testid={`ti-accept-${item.id}`} onClick={() => onDecide(item.id, 'accept')} style={btn}>
          {t('ti_accept')}
        </button>
        {item.review !== 'parked' ? (
          <button type="button" className="btn" disabled={busy} data-testid={`ti-park-${item.id}`} onClick={() => onDecide(item.id, 'park')} style={btn}>
            {t('ti_park')}
          </button>
        ) : null}
        {item.review !== 'refused' ? (
          <button type="button" className="btn ghost" disabled={busy} data-testid={`ti-refuse-${item.id}`} onClick={() => onDecide(item.id, 'refuse')} style={{ ...btn, color: 'var(--rust)' }}>
            {t('ti_refuse')}
          </button>
        ) : null}
      </div>
    </article>
  )
}

/** The list, inside the Fil (`FilDecideSection`). `onChanged` reads it again after a decision. */
export function TeamInputsDecide({ list, onChanged }: { list: WaitingList; onChanged: () => void }) {
  const { t } = useI18n()
  const reread = onChanged
  const day = useDay()
  const [pending, start] = useTransition()
  const [busy, setBusy] = useState(false)

  const onDecide = async (id: number, d: 'accept' | 'park' | 'refuse') => {
    setBusy(true)
    try {
      const res = await decideTeamInput(id, d)
      if ('error' in res) {
        // Already decided (another tab, a double tap): said as such, and the list read again.
        if (res.error === 'unchanged') {
          toast.info(t('ti_unchanged'))
          start(reread)
        } else toast.error(t('ti_err').replace('{why}', res.error))
        return
      }
      toast.success(t(d === 'accept' ? 'ti_accepted' : d === 'park' ? 'ti_parked' : 'ti_refused'))
      // Accepted, but a link of the author's did not follow: said, never hidden behind the success (principle 3).
      if (res.linkError) toast.error(t('ti_link_not_followed'))
      start(reread)
    } finally {
      setBusy(false)
    }
  }
  const onLink = async (l: WaitingLink, ok: boolean) => {
    setBusy(true)
    try {
      const res = await decideJournalLink(l.linkId, ok)
      if ('error' in res) toast.error(t('ti_err').replace('{why}', res.error))
      else start(reread)
    } finally {
      setBusy(false)
    }
  }
  const onColour = async (markId: number, ok: boolean) => {
    setBusy(true)
    try {
      const res = await decideStreamMark(markId, ok ? 'accepted' : 'refused')
      // Already decided (another tab, a double tap): said as such, and the list read again.
      if ('error' in res) {
        if (res.error === 'gone') toast.info(t('ti_unchanged'))
        else toast.error(t('ti_err').replace('{why}', res.error))
      } else toast.success(t(ok ? 'ti_colour_accepted' : 'ti_colour_refused'))
      start(reread)
    } finally {
      setBusy(false)
    }
  }
  const disabled = busy || pending
  const colours = list.colours ?? []
  const nothing = !list.pending.length && !list.links.length && !colours.length

  return (
    <div data-testid="team-inputs-decide" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10, minWidth: 0 }}>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--tx2)' }}>{t('ti_intro')}</p>
      {nothing ? <p data-testid="ti-empty" style={{ color: 'var(--tx3)' }}>{t('ti_empty')}</p> : null}
      {list.pending.map((i) => (
        <InputCard key={i.id} item={i} busy={disabled} onDecide={(id, d) => void onDecide(id, d)} />
      ))}
      {list.links.length ? (
        <details open data-testid="ti-fold-links">
          <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', color: 'var(--tx2)' }}>{t('ti_fold_links').replace('{n}', String(list.links.length))}</summary>
          <div style={{ display: 'grid', gap: 8 }}>
            {list.links.map((l) => (
              <div key={l.linkId} style={card}>
                <div style={meta}>
                  <span>{t('ti_by_on').replace('{name}', l.author).replace('{day}', day(l.day))}</span>
                </div>
                <div style={{ fontSize: 14, color: 'var(--tx2)', overflowWrap: 'anywhere' }}>{l.snippet}</div>
                <LinkRow link={l} busy={disabled} onDecide={(x, ok) => void onLink(x, ok)} />
              </div>
            ))}
          </div>
        </details>
      ) : null}
      {colours.length ? (
        <details open data-testid="ti-fold-colours">
          <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', color: 'var(--tx2)' }}>{t('ti_fold_colours').replace('{n}', String(colours.length))}</summary>
          <div style={{ display: 'grid', gap: 8 }}>
            {colours.map((c) => (
              <ColourCard key={c.markId} c={c} busy={disabled} onDecide={(id, ok) => void onColour(id, ok)} />
            ))}
          </div>
        </details>
      ) : null}
      {list.parked.length ? (
        <details data-testid="ti-fold-parked">
          <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', color: 'var(--tx2)' }}>{t('ti_fold_parked').replace('{n}', String(list.parked.length))}</summary>
          <div style={{ display: 'grid', gap: 8 }}>
            {list.parked.map((i) => (
              <InputCard key={i.id} item={i} busy={disabled} onDecide={(id, d) => void onDecide(id, d)} />
            ))}
          </div>
        </details>
      ) : null}
      {list.refused.length ? (
        <details data-testid="ti-fold-refused">
          <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', cursor: 'pointer', color: 'var(--tx2)' }}>{t('ti_fold_refused').replace('{n}', String(list.refused.length))}</summary>
          <div style={{ display: 'grid', gap: 8 }}>
            {list.refused.map((i) => (
              <InputCard key={i.id} item={i} busy={disabled} onDecide={(id, d) => void onDecide(id, d)} />
            ))}
          </div>
        </details>
      ) : null}
    </div>
  )
}
