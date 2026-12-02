'use client'

// « Bureau IA », phase 1 (Pem « go for ai build », 2026-11-18; docs/archive/design/2026-11-18/AiDesk.notes.md):
// engines as this server sees them + what waits for the studio PC's local jobs + the command for each queue.
// « Tout lancer » queues one `ai_job` row per task with work waiting (queueAllPending); the PC agent (scripts/ai-agent) runs them. Commands stay as « by hand ».

import { createContext, useCallback, useContext, useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { surfaceError } from '@/lib/error-reporter/client'
import {
  decideAiJob,
  loadAiDesk,
  queueAllPending,
  queueSiteReread,
  searchContactsToLink,
  searchContactsWithSite,
  type AiDeskData,
  type AiRunKind,
  type CardReview,
  type ExistingCard,
  type NameReview,
  type CardLook,
} from '../actions'
import type { WebContact, WebPerson, WebSocial, WebSource } from '@/lib/ai-web-suggestion'
import StickyBar from '@/components/shared/StickyBar'
import { socialDisplay } from '@/lib/contacts/contact-links'
import { StreamGuesses } from '@/components/atelier/ai/StreamGuesses'
import { ContactQuickModal } from '@/components/atelier/work-drawer/ContactQuickModal'
import { contactHref, onTopClick } from '@/components/atelier/on-top/OpenOnTopProvider'

/**
 * Kaizen #63 (Pem 2026-11-30: « do I really need to be switched to the contact tab? »): « Ouvrir et vérifier » /
 * « Accepter » open the contact card over Bureau IA (ContactQuickModal). The link stays a link: Ctrl / Cmd-click or a
 * middle click still opens the Contacts tab.
 */
const OpenCard = createContext<((jobId: number, contactId: number | null) => void) | null>(null)
const openCardClick = (open: ((jobId: number, contactId: number | null) => void) | null, jobId: number, contactId: number | null) =>
  (e: MouseEvent<HTMLAnchorElement>) => {
    onTopClick(e, open ? () => open(jobId, contactId) : null)
  }

/** Same scripts as the Overview « Local jobs » card (the `pem-embed:` protocol runs embed-run.ps1). */
const CMD_VOICE_INDEX = 'pwsh scripts/embed-run.ps1'
const CMD_DESCRIBE = 'pwsh scripts/describe-run.ps1'
const PROTOCOL_HREF = 'pem-embed:run'
/** Starts ONE pass of the PC agent on this PC (scripts/register-ai-agent.ps1 registers it): it runs what waits, then stops. */
const AGENT_HREF = 'pem-ai:run'

/** On the PC (not a phone): open the pem-ai: link, which starts the agent for one pass. Chrome asks the first time. */
function startAgentHere() {
  // A real anchor click, as « Lancer sur ce PC » does (a plain <a href>): Chrome keeps it, a hidden frame could be dropped.
  const a = document.createElement('a')
  a.href = AGENT_HREF
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

function Dot({ on }: { on: boolean }) {
  return <span aria-hidden style={{ width: 9, height: 9, borderRadius: '50%', flex: '0 0 auto', background: on ? 'var(--sage)' : 'var(--tx3)', opacity: on ? 1 : 0.5 }} />
}

function Row({ on, label, value }: { on: boolean; label: string; value: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderBottom: '1px solid var(--bd)', minHeight: 44, flexWrap: 'wrap' }}>
      <Dot on={on} />
      <span style={{ flex: '1 1 220px', color: 'var(--tx)' }}>{label}</span>
      <span style={{ color: 'var(--tx2)', fontSize: 13 }}>{value}</span>
    </div>
  )
}

function Command({ cmd, withLink }: { cmd: string; withLink?: boolean }) {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(cmd)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    // eslint-disable-next-line pem-i18n/no-silent-catch -- clipboard refusal is expected; the command stays on screen
    } catch {
      setCopied(false)
    }
  }
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', margin: '4px 0 0 19px' }}>
      <code style={{ fontSize: 12, padding: '4px 8px', background: 'var(--bg1)', border: '1px solid var(--bd)', overflowWrap: 'anywhere' }}>{cmd}</code>
      <button type="button" className="btn ghost sm" style={{ minHeight: 36 }} onClick={() => void copy()}>
        {copied ? t('ai_copied') : t('ai_copy')}
      </button>
      {withLink ? (
        <a href={PROTOCOL_HREF} className="btn ghost sm" style={{ minHeight: 36, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
          {t('ai_run_link')}
        </a>
      ) : null}
    </div>
  )
}

/**
 * « Tout lancer » (Pem 2026-11-30: one launch does everything waiting). On the PC the agent is started right away,
 * while the browser still counts this as the click (after an await Chrome may drop the pem-ai: link silently); the
 * agent waits a few seconds for the jobs below to land. On a phone the jobs wait for the next pass on the PC.
 */
function RunAllButton({ running, onDone, onPc }: { running: boolean; onDone: () => void; onPc: boolean }) {
  const { t } = useI18n()
  const [pending, setPending] = useState(false)
  // A short pause after a click: a second click on the PC would start a second agent, which fails the first one's job.
  const [cooling, setCooling] = useState(false)
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null)
  const name = (k: AiRunKind) => t(k === 'voice' ? 'ai_kind_voice' : k === 'embed' ? 'ai_kind_embed' : 'ai_kind_describe')
  const click = async () => {
    setPending(true)
    setCooling(true)
    window.setTimeout(() => setCooling(false), 20_000)
    setSaid(null)
    if (onPc) startAgentHere()
    try {
      const res = await queueAllPending()
      if ('error' in res) setSaid({ ok: false, text: t('ai_run_failed') })
      else if (res.failed.length) setSaid({ ok: false, text: t('ai_run_all_failed_fmt').replace('{list}', res.failed.map(name).join(', ')) })
      else {
        const started = [...res.queued, ...res.already]
        const list = started.map(name).join(', ')
        // On a phone nothing starts here: the work waits for the PC's next pass.
        const text = onPc
          ? started.length ? t('ai_run_all_done_fmt').replace('{list}', list) : t('ai_run_all_nothing')
          : started.length ? t('ai_run_all_queued_fmt').replace('{list}', list) : t('ai_run_all_nothing_phone')
        setSaid({ ok: true, text })
      }
      onDone()
    } catch (e) {
      surfaceError(String(e), e, { source: 'ai-desk.queue-all' })
      setSaid({ ok: false, text: t('ai_run_failed') })
    } finally {
      setPending(false)
    }
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
      <button type="button" data-testid="ai-desk-launch" className="btn primary sm" style={{ minHeight: 44 }} disabled={pending || running || (onPc && cooling)} onClick={() => void click()}>
        {running ? t('ai_pass_running_short') : t('ai_run_all')}
      </button>
      {said ? <span data-testid="ai-desk-launch-said" style={{ fontSize: 13, color: said.ok ? 'var(--tx2)' : 'var(--rust)', maxWidth: 260, textAlign: 'right' }}>{said.text}</span> : null}
    </div>
  )
}

/** A task's state, read from the open jobs: running, queued, or nothing (then its count says the rest). */
function JobState({ kind, jobs }: { kind: string; jobs: AiDeskData['jobs'] }) {
  const { t } = useI18n()
  const active = jobs.find((j) => j.kind === kind && (j.status === 'waiting' || j.status === 'running'))
  if (!active) return null
  return <span style={{ fontSize: 13, color: active.status === 'running' ? 'var(--sage)' : 'var(--tx2)' }}>{t(active.status === 'running' ? 'ai_task_running' : 'ai_task_queued')}</span>
}

/**
 * Phase 3: business cards the PC read, one block each — what it would add to the contact, the card's text as read,
 * « Ouvrir et vérifier » (contact editor pre-filled; accepted when Pem saves there) or « Rejeter ».
 */
function CardReviews({ items, onDone }: { items: CardReview[]; onDone: () => void }) {
  const { t } = useI18n()
  const openCard = useContext(OpenCard)
  const [pending, setPending] = useState<number | null>(null)
  const [err, setErr] = useState<number | null>(null)
  const labels: Record<CardReview['changes'][number]['field'], string> = {
    prenom: t('ai_card_f_prenom'),
    nom: t('ai_card_f_nom'),
    institution: t('ai_card_f_institution'),
    email: t('ai_card_f_email'),
    phone: t('ai_card_f_phone'),
    website: t('ai_card_f_website'),
    address: t('ai_card_f_address'),
  }
  const fieldLabel = (f: CardReview['changes'][number]['field']) => labels[f]
  const reject = async (jobId: number) => {
    setPending(jobId)
    setErr(null)
    try {
      const res = await decideAiJob(jobId, 'rejected')
      if ('error' in res && res.error !== 'gone') setErr(jobId)
      else onDone()
    } catch (e) {
      surfaceError(String(e), e, { source: 'ai-desk.card-reject' })
      setErr(jobId)
    } finally {
      setPending(null)
    }
  }
  return (
    <div data-testid="ai-desk-cards" style={{ marginTop: 20 }}>
      <div className="t-eyebrow" style={{ color: 'var(--tx3)' }}>{t('ai_cards_review').replace('{n}', String(items.length))}</div>
      {items.map((c) => (
        <div key={c.jobId} data-testid="ai-desk-card" style={{ padding: '12px 0', borderBottom: '1px solid var(--bd)' }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
            <span style={{ color: 'var(--tx)', fontSize: 15 }}>{c.name}</span>
            {c.from === 'web' ? (
              <span style={{ fontSize: 12, color: 'var(--tx3)' }} data-testid="ai-desk-site-why">
                {t('ai_web_from_site')}
                {c.why ? ` · ${t(c.why === 'first' ? 'ai_why_first' : c.why === 'yearly' ? 'ai_why_yearly' : c.why === 'follow-up' ? 'ai_why_follow_up' : 'ai_why_asked')}` : null}
              </span>
            ) : null}
          </div>
          {c.changes.length === 0 ? (
            <p style={{ fontSize: 13, color: 'var(--tx3)', margin: '4px 0 0' }}>{t('ai_card_nothing_new')}</p>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: '6px 0 0', fontSize: 13 }}>
              {c.changes.map((ch, i) => (
                <li key={i} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '2px 0' }}>
                  <span style={{ color: 'var(--tx3)', minWidth: 90 }}>{fieldLabel(ch.field)}</span>
                  <span style={{ color: 'var(--tx3)' }}>{ch.before ?? t('ai_card_empty')} →</span>
                  <span style={{ color: 'var(--tx)', overflowWrap: 'anywhere' }}>{ch.after}</span>
                </li>
              ))}
            </ul>
          )}
          {c.text ? (
            <details style={{ marginTop: 4 }}>
              <summary style={{ fontSize: 12, color: 'var(--tx3)', cursor: 'pointer', minHeight: 32, display: 'flex', alignItems: 'center' }}>{t('ai_card_text_read')}</summary>
              <pre style={{ fontSize: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', margin: '4px 0 0', color: 'var(--tx2)' }}>{c.text}</pre>
            </details>
          ) : null}
          {c.socials?.length || c.people?.length || c.cited?.length ? <WebFields socials={c.socials} people={c.people} cited={c.cited} /> : null}
          {c.sources?.length ? <Sources items={c.sources} /> : null}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
            {c.changes.length > 0 ? (
              <a
                href={`${contactHref(c.contactId)}&aiJob=${c.jobId}`}
                onClick={openCardClick(openCard, c.jobId, c.contactId)}
                className="btn primary sm"
                style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}
              >
                {t('ai_card_open')}
              </a>
            ) : null}
            <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} disabled={pending === c.jobId} onClick={() => void reject(c.jobId)}>
              {c.changes.length === 0 ? t('ai_card_close') : t('ai_card_reject')}
            </button>
            {err === c.jobId ? <span style={{ color: 'var(--rust)', fontSize: 13 }}>{t('ai_run_failed')}</span> : null}
          </div>
        </div>
      ))}
    </div>
  )
}

/** Where a value was read, as a short host (« museothyssen.org »). */
function hostOf(u: string | null | undefined): string | null {
  if (!u) return null
  try {
    return new URL(u).hostname.replace(/^www\./, '')
  // eslint-disable-next-line pem-i18n/no-silent-catch -- a malformed source shows no host
  } catch {
    return null
  }
}

/** One value the PC found, with the site it was read on (Pem 2026-11-30 « what found what »). */
function Found({ label, value, source }: { label: string; value: string; source: string | null | undefined }) {
  const host = hostOf(source)
  return (
    <li style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '2px 0' }}>
      <span style={{ color: 'var(--tx3)', minWidth: 90 }}>{label}</span>
      <span style={{ color: 'var(--tx)', overflowWrap: 'anywhere', flex: '1 1 160px' }}>{value}</span>
      {/* A label, not a link: the « Pages lues » list below opens every page at a full tap size. */}
      {host ? (
        <span title={source ?? undefined} style={{ color: 'var(--tx3)', fontSize: 12, overflowWrap: 'anywhere' }}>
          ← {host}
        </span>
      ) : null}
    </li>
  )
}

/** Every value of a web card, each with its source; then social accounts and the people in charge. */
function WebFields({ c, people, socials, cited }: { c?: WebContact | null; people?: WebPerson[]; socials?: WebSocial[]; cited?: WebSocial[] }) {
  const { t } = useI18n()
  const name = c ? c.institution || [c.prenom, c.nom].filter(Boolean).join(' ') : ''
  const ppl = people ?? c?.people ?? []
  const soc = socials ?? c?.socials ?? []
  // Accounts the pages only cite (Kaizen #50): shown apart, folded, never proposed for the card.
  const cit = cited ?? c?.cited ?? []
  return (
    <>
    <ul data-testid="ai-desk-web-fields" style={{ listStyle: 'none', padding: 0, margin: '6px 0 0', fontSize: 13 }}>
      {name ? <Found label={t('ai_card_f_institution')} value={name} source={null} /> : null}
      {c?.websites.map((w) => <Found key={w.url} label={t('ai_card_f_website')} value={w.url} source={w.source} />)}
      {c?.emails.map((e) => <Found key={e.email} label={t('ai_card_f_email')} value={e.email} source={e.source} />)}
      {c?.phones.map((p) => <Found key={p.phone} label={t('ai_card_f_phone')} value={p.phone} source={p.source} />)}
      {c?.addresses.map((a, i) => (
        <Found key={i} label={t('ai_card_f_address')} value={[a.adresse, [a.code_postal, a.ville].filter(Boolean).join(' '), a.pays].filter(Boolean).join(', ')} source={a.source} />
      ))}
      {soc.map((s) => <Found key={`${s.platform}-${s.handle}`} label={s.platform} value={socialDisplay(s.handle)} source={s.source} />)}
      {ppl.map((p) => <Found key={p.name} label={t('ai_web_person')} value={p.role ? `${p.name} — ${p.role}` : p.name} source={p.source} />)}
    </ul>
    {cit.length ? (
      <details data-testid="ai-desk-web-cited" style={{ marginTop: 4, fontSize: 13 }}>
        <summary style={{ cursor: 'pointer', color: 'var(--tx3)', minHeight: 32 }}>{t('ai_web_cited_fmt').replace('{n}', String(cit.length))}</summary>
        <ul style={{ listStyle: 'none', padding: 0, margin: '4px 0 0', color: 'var(--tx3)' }}>
          {cit.map((s) => <li key={`${s.platform}-${s.handle}`}>{s.platform} · {socialDisplay(s.handle)}</li>)}
        </ul>
      </details>
    ) : null}
    </>
  )
}

/** What the model may call a name (scripts/ai-agent/web.mjs). */
const KINDS = ['person', 'institution', 'gallery', 'museum', 'other'] as const

/** The pages the PC opened for a web reading: each a link (new tab), the evidence beside the fields. */
function Sources({ items }: { items: WebSource[] }) {
  const { t } = useI18n()
  if (!items.length) return null
  return (
    <details style={{ marginTop: 4 }} open>
      <summary style={{ fontSize: 12, color: 'var(--tx3)', cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' }}>{t('ai_web_sources')}</summary>
      <ul data-testid="ai-desk-web-sources" style={{ listStyle: 'none', padding: 0, margin: '2px 0 0', fontSize: 12 }}>
        {items.map((s) => (
          <li key={s.url} style={{ overflowWrap: 'anywhere' }}>
            <a href={s.url} target="_blank" rel="noreferrer noopener" style={{ color: 'var(--ac)', display: 'flex', alignItems: 'center', minHeight: 44 }}>
              {s.title ? `${s.title} — ` : ''}{s.url.replace(/^https?:\/\//, '')}
              {s.guessed ? <span style={{ color: 'var(--tx3)' }}>{` (${t('ai_web_guessed')})`}</span> : null}
            </a>
          </li>
        ))}
      </ul>
    </details>
  )
}

/**
 * « C'est une fiche existante » (Pem 2026-11-30): search a contact for a name the PC looked up. With a card proposed,
 * the contact editor opens on that card pre-filled (empty fields only; Save = save_contact, then the link); without
 * one, the name becomes the `@` link right away (decide_web_job).
 */
function LinkExisting({ item, onDone }: { item: NameReview; onDone: () => void }) {
  const { t } = useI18n()
  const openCard = useContext(OpenCard)
  const c = item.web?.contact ?? null
  const first = c?.institution || [c?.prenom, c?.nom].filter(Boolean).join(' ') || item.name
  // Cards already named so: the list is open from the start, with them (no search to run).
  const [open, setOpen] = useState(!!item.existing?.length)
  const [q, setQ] = useState(item.existing?.length ? '' : first)
  const [found, setFound] = useState<ExistingCard[] | null>(item.existing?.length ? item.existing : null)
  const [pending, setPending] = useState<number | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    if (!open) return
    const term = q.trim()
    if (term.length < 2) {
      setFound(item.existing?.length ? item.existing : null)
      return
    }
    let live = true
    const id = window.setTimeout(() => {
      void searchContactsToLink(term)
        .then((r) => {
          if (live) setFound(r)
        })
        .catch((e: unknown) => surfaceError(String(e), e, { source: 'ai-desk.link-search' }))
    }, 250)
    return () => {
      live = false
      window.clearTimeout(id)
    }
  }, [q, open, item.existing])
  const linkNow = async (contactId: number) => {
    setPending(contactId)
    setErr(false)
    try {
      const res = await decideAiJob(item.jobId, 'accepted', contactId)
      if ('error' in res && res.error !== 'gone') setErr(true)
      else onDone()
    } catch (e) {
      surfaceError(String(e), e, { source: 'ai-desk.link-existing' })
      setErr(true)
    } finally {
      setPending(null)
    }
  }
  if (!open) {
    return (
      <button type="button" data-testid="ai-desk-name-existing" className="btn ghost sm" style={{ minHeight: 44 }} onClick={() => setOpen(true)}>
        {t('ai_web_existing')}
      </button>
    )
  }
  return (
    <div data-testid="ai-desk-name-existing-box" style={{ flex: '1 1 100%', marginTop: 4 }}>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('ai_web_site_search')}
        aria-label={t('ai_web_existing')}
        style={{ width: '100%', maxWidth: 360, minHeight: 44, boxSizing: 'border-box', fontSize: 16 }}
      />
      {found && found.length === 0 ? <p style={{ fontSize: 13, color: 'var(--tx3)', margin: '6px 0 0' }}>{t('ai_web_existing_none')}</p> : null}
      {found?.map((f) => (
        <div key={f.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '4px 0', minHeight: 44 }}>
          <span style={{ flex: '1 1 200px', minWidth: 0, overflowWrap: 'anywhere' }}>
            <span style={{ color: 'var(--tx)' }}>{f.name}</span>
            {f.city ? <span style={{ color: 'var(--tx3)', fontSize: 12 }}> · {f.city}</span> : null}
            {f.isPrivate ? <span style={{ color: 'var(--tx3)', fontSize: 12 }}> · {t('ai_web_private')}</span> : null}
            {f.archived ? <span style={{ color: 'var(--tx3)', fontSize: 12 }}> · {t('ai_web_archived')}</span> : null}
          </span>
          {c ? (
            <a
              href={`${contactHref(f.id)}&aiJob=${item.jobId}`}
              onClick={openCardClick(openCard, item.jobId, f.id)}
              className="btn primary sm"
              style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}
            >
              {t('ai_web_existing_open')}
            </a>
          ) : (
            <button type="button" className="btn primary sm" style={{ minHeight: 44 }} disabled={pending === f.id} onClick={() => void linkNow(f.id)}>
              {t('ai_web_existing_link')}
            </button>
          )}
        </div>
      ))}
      {err ? <span style={{ color: 'var(--rust)', fontSize: 13 }}>{t('ai_run_failed')}</span> : null}
    </div>
  )
}

/**
 * `@name` the PC looked up (ai_job_web.sql), one block each: the card it proposes with its sources, or why none.
 * « Accepter » opens a new contact card pre-filled (Save = save_contact; the name in its record then becomes the real
 * `@` link); « Ignorer » keeps the text as it is.
 */
function NameReviews({ items, onDone }: { items: NameReview[]; onDone: () => void }) {
  const { t } = useI18n()
  const openCard = useContext(OpenCard)
  // Names a card already carries: « Accepter » (a NEW card) only after « Ce n'est aucune de ces fiches ».
  const [newAnyway, setNewAnyway] = useState<Set<number>>(() => new Set())
  const [pending, setPending] = useState<number | null>(null)
  const [err, setErr] = useState<number | null>(null)
  const ignore = async (jobId: number) => {
    setPending(jobId)
    setErr(null)
    try {
      const res = await decideAiJob(jobId, 'rejected')
      if ('error' in res && res.error !== 'gone') setErr(jobId)
      else onDone()
    } catch (e) {
      surfaceError(String(e), e, { source: 'ai-desk.web-ignore' })
      setErr(jobId)
    } finally {
      setPending(null)
    }
  }
  return (
    <div data-testid="ai-desk-names" style={{ marginTop: 20 }}>
      <div className="t-eyebrow" style={{ color: 'var(--tx3)' }}>{t('ai_web_names').replace('{n}', String(items.length))}</div>
      {items.map((n) => {
        const c = n.web?.contact ?? null
        const proposal = !n.failed && !n.gone && n.web?.verdict === 'contact' && c
        const named = !n.gone && !n.site && (!!n.existing?.length || !!n.existingUnknown) && !newAnyway.has(n.jobId)
        return (
          <div key={n.jobId} data-testid="ai-desk-name" style={{ padding: '12px 0', borderBottom: '1px solid var(--bd)' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--tx)', fontSize: 15 }}>{n.site ? t('ai_web_from_site') : `@${n.name}`}</span>
              {n.web?.kind && KINDS.includes(n.web.kind as (typeof KINDS)[number]) ? (
                <span style={{ fontSize: 12, color: 'var(--tx3)' }}>{t(`ai_web_kind_${n.web.kind as (typeof KINDS)[number]}`)}</span>
              ) : null}
            </div>
            {n.context ? <p style={{ fontSize: 13, color: 'var(--tx3)', margin: '2px 0 0', overflowWrap: 'anywhere' }}>{t('ai_web_context').replace('{text}', n.context)}</p> : null}
            {n.gone ? (
              <p style={{ fontSize: 13, color: 'var(--tx3)', margin: '4px 0 0' }}>{t(n.site ? 'ai_web_contact_gone' : 'ai_web_entry_gone')}</p>
            ) : n.failed ? (
              <p style={{ fontSize: 13, color: 'var(--rust)', margin: '4px 0 0' }}>{t('ai_web_failed').replace('{why}', n.error ?? '—')}</p>
            ) : n.site ? (
              <p style={{ fontSize: 13, color: 'var(--tx3)', margin: '4px 0 0' }}>{t('ai_web_site_nothing')}</p>
            ) : n.web?.verdict === 'historical' ? (
              <>
                <p data-testid="ai-desk-name-historical" style={{ fontSize: 13, color: 'var(--tx2)', margin: '4px 0 0' }}>{t('ai_web_historical')}</p>
                {n.web.born || n.web.died ? (
                  <p data-testid="ai-desk-name-dates" style={{ fontSize: 13, color: 'var(--tx)', margin: '2px 0 0' }}>
                    {[n.web.born ? t('ai_web_born').replace('{d}', n.web.born) : null, n.web.died ? t('ai_web_died').replace('{d}', n.web.died) : null].filter(Boolean).join(' · ')}
                  </p>
                ) : null}
              </>
            ) : !proposal ? (
              <p style={{ fontSize: 13, color: 'var(--tx3)', margin: '4px 0 0' }}>{t('ai_web_nothing')}</p>
            ) : (
              <WebFields c={c} />
            )}
            {n.web?.summary ? <p style={{ fontSize: 13, color: 'var(--tx2)', margin: '4px 0 0', overflowWrap: 'anywhere' }}>{n.web.summary}</p> : null}
            {n.web?.query ? <p style={{ fontSize: 12, color: 'var(--tx3)', margin: '4px 0 0', overflowWrap: 'anywhere' }}>{t('ai_web_query').replace('{q}', n.web.query)}</p> : null}
            <Sources items={n.web?.sources ?? []} />
            {named ? (
              <p data-testid="ai-desk-name-existing-warning" style={{ fontSize: 13, color: 'var(--rust)', margin: '8px 0 0' }}>
                {t(n.existing?.length ? 'ai_web_existing_found' : 'ai_web_existing_unknown')}
              </p>
            ) : null}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
              {/* Also for a historical name: no card is created, but one Pem already keeps can be linked. */}
              {named ? <LinkExisting item={n} onDone={onDone} /> : null}
              {proposal && named ? (
                <button
                  type="button"
                  data-testid="ai-desk-name-none-of-these"
                  className="btn ghost sm"
                  style={{ minHeight: 44 }}
                  onClick={() => setNewAnyway((cur) => new Set(cur).add(n.jobId))}
                >
                  {t('ai_web_none_of_these')}
                </button>
              ) : null}
              {proposal && !named ? (
                <a
                  href={`/atelier/contacts?aiJob=${n.jobId}`}
                  onClick={openCardClick(openCard, n.jobId, null)}
                  data-testid="ai-desk-name-accept"
                  className="btn primary sm"
                  style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}
                >
                  {t('ai_web_accept')}
                </a>
              ) : null}
              {!named && !n.gone && !n.site ? <LinkExisting item={n} onDone={onDone} /> : null}
              <button type="button" data-testid="ai-desk-name-ignore" className="btn ghost sm" style={{ minHeight: 44 }} disabled={pending === n.jobId} onClick={() => void ignore(n.jobId)}>
                {proposal ? t('ai_web_ignore') : t('ai_web_close')}
              </button>
              {err === n.jobId ? <span style={{ color: 'var(--rust)', fontSize: 13 }}>{t('ai_run_failed')}</span> : null}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** Person cards the PC looked up (T-175): each line opens the card, where the findings are answered one by one. */
function CardLooks({ items }: { items: CardLook[] }) {
  const { t } = useI18n()
  const openCard = useContext(OpenCard)
  return (
    <div data-testid="ai-desk-card-looks" style={{ marginTop: 20 }}>
      <div className="t-eyebrow" style={{ color: 'var(--tx3)' }}>{t('ai_card_looks').replace('{n}', String(items.length))}</div>
      {items.map((c) => (
        <a
          key={c.jobId}
          href={contactHref(c.contactId)}
          onClick={openCardClick(openCard, c.jobId, c.contactId)}
          data-testid="ai-desk-card-look"
          style={{ display: 'flex', alignItems: 'center', minHeight: 44, padding: '6px 0', borderBottom: '1px solid var(--bd)', color: 'var(--ac)', textDecoration: 'none', overflowWrap: 'anywhere' }}
        >
          {t('ai_card_look_line').replace('{name}', c.name).replace('{n}', String(c.open))}
        </a>
      ))}
    </div>
  )
}

/** « Relire son site » for one contact (on demand only; which contacts and how often stays Pem's call). */
function SiteReread({ jobs, onDone, onPc }: { jobs: AiDeskData['jobs']; onDone: () => void; onPc: boolean }) {
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Array<{ id: number; name: string; url: string }> | null>(null)
  const [queued, setQueued] = useState<Set<number>>(() => new Set())
  const [pending, setPending] = useState<number | null>(null)
  const [err, setErr] = useState<number | null>(null)
  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) {
      setFound(null)
      return
    }
    let live = true
    const id = window.setTimeout(() => {
      void searchContactsWithSite(term)
        .then((r) => {
          if (live) setFound(r)
        })
        .catch((e: unknown) => surfaceError(String(e), e, { source: 'ai-desk.site-search' }))
    }, 250)
    return () => {
      live = false
      window.clearTimeout(id)
    }
  }, [q])
  const run = async (contactId: number) => {
    setPending(contactId)
    setErr(null)
    if (onPc) startAgentHere()
    try {
      const res = await queueSiteReread(contactId)
      if ('error' in res && res.error !== 'already') setErr(contactId)
      else {
        setQueued((s) => new Set(s).add(contactId))
        onDone()
      }
    } catch (e) {
      surfaceError(String(e), e, { source: 'ai-desk.site-queue' })
      setErr(contactId)
    } finally {
      setPending(null)
    }
  }
  const webWaiting = jobs.some((j) => j.kind === 'web' && (j.status === 'waiting' || j.status === 'running'))
  return (
    <div data-testid="ai-desk-site" style={{ padding: '12px 0', borderBottom: '1px solid var(--bd)' }}>
      <div style={{ color: 'var(--tx)', fontSize: 15 }}>{t('ai_web_site_title')}</div>
      <div style={{ color: 'var(--tx3)', fontSize: 13, marginTop: 2 }}>{t('ai_web_site_what')}</div>
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t('ai_web_site_search')}
        aria-label={t('ai_web_site_search')}
        data-testid="ai-desk-site-search"
        style={{ marginTop: 8, width: '100%', maxWidth: 360, minHeight: 44, boxSizing: 'border-box', fontSize: 16 }}
      />
      {found && found.length === 0 ? <p style={{ fontSize: 13, color: 'var(--tx3)', margin: '6px 0 0' }}>{t('ai_web_site_none')}</p> : null}
      {found?.map((c) => (
        <div key={c.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '6px 0', minHeight: 44 }}>
          <span style={{ flex: '1 1 200px', minWidth: 0, overflowWrap: 'anywhere' }}>
            <span style={{ color: 'var(--tx)' }}>{c.name}</span>
            <span style={{ color: 'var(--tx3)', fontSize: 12 }}> · {c.url.replace(/^https?:\/\//, '')}</span>
          </span>
          {queued.has(c.id) && webWaiting ? (
            <span style={{ fontSize: 13, color: 'var(--tx2)' }}>{t('ai_web_site_queued')}</span>
          ) : (
            <button type="button" className="btn primary sm" style={{ minHeight: 44 }} disabled={pending === c.id} onClick={() => void run(c.id)}>
              {t('ai_web_site_run')}
            </button>
          )}
          {err === c.id ? <span style={{ color: 'var(--rust)', fontSize: 13 }}>{t('ai_run_failed')}</span> : null}
        </div>
      ))}
    </div>
  )
}

/** One task in the pinned bar: a short name and what waits (or « en cours » / « en file » while its job runs). */
function Chip({ label, count, kind, jobs }: { label: string; count: number | null | undefined; kind: string; jobs: AiDeskData['jobs'] }) {
  const { t } = useI18n()
  const active = jobs.find((j) => j.kind === kind && (j.status === 'waiting' || j.status === 'running'))
  const waiting = (count ?? 0) > 0
  return (
    <span
      data-testid={`ai-chip-${kind}`}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 28, padding: '2px 8px', fontSize: 12, borderRadius: 999,
        border: `1px solid ${active ? 'var(--sage)' : waiting ? 'var(--ac)' : 'var(--bd)'}`,
        color: active ? 'var(--sage)' : waiting ? 'var(--tx)' : 'var(--tx3)',
      }}
    >
      {label} {active ? t(active.status === 'running' ? 'ai_task_running' : 'ai_task_queued') : count == null ? '—' : count}
    </span>
  )
}

/** One job the PC's assistant does, in plain words: title, what it is for, how many wait, its button. */
function Task({ title, what, count, zero, children }: { title: string; what: string; count: string; zero: boolean; children?: ReactNode }) {
  const { t } = useI18n()
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '12px 0', borderBottom: '1px solid var(--bd)', minHeight: 56 }}>
      <div style={{ flex: '1 1 240px', minWidth: 0 }}>
        <div style={{ color: 'var(--tx)', fontSize: 15 }}>{title}</div>
        <div style={{ color: 'var(--tx3)', fontSize: 13, marginTop: 2 }}>{what}</div>
      </div>
      <div style={{ fontSize: 13, color: zero ? 'var(--tx3)' : 'var(--tx)', minWidth: 90 }}>
        {zero ? t('ai_plain_nothing') : t('ai_plain_waiting').replace('{n}', count)}
      </div>
      {children}
    </div>
  )
}

export function AiDesk({ isAdmin }: { isAdmin: boolean }) {
  const { t, lang } = useI18n()
  const [data, setData] = useState<AiDeskData | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  // The pem-ai: switch exists on the studio PC only; a phone just queues (the next pass on the PC does it).
  const onPc = !useMediaQuery('(max-width: 767px)')
  // Kaizen #63: the reading being checked, its card open over Bureau IA (null contact = a new card).
  const [card, setCard] = useState<{ jobId: number; contactId: number | null } | null>(null)
  const openCard = useCallback((jobId: number, contactId: number | null) => setCard({ jobId, contactId }), [])

  const refresh = useCallback(async () => {
    setBusy(true)
    setFailed(false)
    try {
      const res = await loadAiDesk()
      if ('error' in res) setFailed(true)
      else setData(res)
    } catch (e) {
      surfaceError(String(e), e, { source: 'ai-desk.load' })
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (isAdmin) void refresh()
  }, [isAdmin, refresh])

  const hasActiveJob = !!data?.jobs.some((j) => j.status === 'waiting' || j.status === 'running')
  useEffect(() => {
    if (!isAdmin || !hasActiveJob) return
    const id = setInterval(() => void refresh(), 2000)
    return () => clearInterval(id)
  }, [isAdmin, hasActiveJob, refresh])

  if (!isAdmin) return <p style={{ padding: 24, color: 'var(--tx3)' }}>{t('ai_admin_only')}</p>

  const loc = lang === 'en' ? 'en-GB' : 'fr-FR'
  const n = (v: number | null | undefined) => (data === null ? '…' : v == null ? '—' : v.toLocaleString(loc))
  const agent = data?.agent ?? null
  const jobs = data?.jobs ?? []
  const running = jobs.some((j) => j.status === 'running')
  const when = (d: string) => new Date(d).toLocaleString(loc, { dateStyle: 'short', timeStyle: 'short' })
  const kindLabel = (k: string) =>
    k === 'voice' ? t('ai_kind_voice') : k === 'embed' ? t('ai_kind_embed') : k === 'describe' ? t('ai_kind_describe') : k === 'card' ? t('ai_kind_card') : k === 'equipment' ? t('ai_kind_equipment') : k === 'scan' ? t('ai_kind_scan') : k === 'cover' ? t('ai_kind_cover') : k === 'web' ? t('ai_kind_web') : k === 'stream' ? t('ai_kind_stream') : k
  const statusLabel = (s: string) =>
    s === 'waiting' ? t('ai_job_waiting') : s === 'running' ? t('ai_job_running') : s === 'done' ? t('ai_job_done') : t('ai_job_failed')
  const ollamaOk = data?.ollama != null
  const textEngine = (m: AiDeskData['cardText']) =>
    m === 'openai' ? t('ai_engine_openai') : m === 'ollama' ? (ollamaOk ? t('ai_engine_ollama_ok') : t('ai_engine_ollama_out')) : t('ai_engine_none')
  const date = (d: string) => new Date(d).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR')
  const q = data?.queues
  const toCheck = (q?.web?.names.length ?? 0) + (q?.cards?.review.length ?? 0) + (q?.web?.cardLooks.length ?? 0)

  return (
    <OpenCard.Provider value={openCard}>
    {card ? (
      <ContactQuickModal
        key={`${card.jobId}-${card.contactId ?? 'new'}`}
        contactId={card.contactId}
        aiJobId={card.jobId}
        narrow={!onPc}
        // Closed, saved or not: the lists are read again (a Save's decision re-reads once more when it is stored).
        onClose={() => {
          setCard(null)
          void refresh()
        }}
        onSaved={() => undefined}
        onAiDecided={() => void refresh()}
      />
    ) : null}
    <div data-testid="ai-desk" style={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
      {/* 1. At a glance, always on hand (Kaizen #52, Pem 2026-11-30): when the PC last ran, what waits per task, what
          waits for Pem, and « Tout lancer » — one pinned bar, the shared one. */}
      <StickyBar testId="ai-desk-status" style={{ padding: '10px clamp(16px, 3vw, 32px)', borderLeft: `3px solid ${running ? 'var(--sage)' : 'transparent'}` }}>
        <h1 className="serif" style={{ fontSize: 22, fontWeight: 400, margin: 0, color: 'var(--tx)' }}>{t('ai_tab')}</h1>
        <span style={{ fontSize: 13, color: running ? 'var(--sage)' : 'var(--tx2)', flex: '1 1 160px', minWidth: 0 }}>
          {data === null ? '…' : running ? t('ai_pass_running') : agent ? t('ai_pass_short_fmt').replace('{d}', when(agent.seenAt)) : t('ai_pass_never')}
        </span>
        <span data-testid="ai-desk-queues" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <Chip label={t('ai_chip_voice')} count={q?.voice} kind="voice" jobs={jobs} />
          <Chip label={t('ai_chip_index')} count={q?.index} kind="embed" jobs={jobs} />
          <Chip label={t('ai_chip_describe')} count={q?.describe} kind="describe" jobs={jobs} />
          <Chip label={t('ai_chip_cards')} count={q?.cards?.waiting} kind="card" jobs={jobs} />
          <Chip label={t('ai_chip_scans')} count={q?.scans} kind="scan" jobs={jobs} />
          <Chip label={t('ai_chip_web')} count={q?.web?.waiting} kind="web" jobs={jobs} />
        </span>
        <button type="button" className="btn ghost sm" style={{ minHeight: 44 }} disabled={busy} onClick={() => void refresh()}>
          {t('ai_refresh')}
        </button>
        {data !== null ? <RunAllButton running={running} onDone={() => void refresh()} onPc={onPc} /> : null}
      </StickyBar>
      <div style={{ maxWidth: 760, padding: '16px clamp(16px, 3vw, 32px) clamp(16px, 3vw, 32px)' }}>
        {failed ? <p style={{ color: 'var(--rust)' }}>{t('ai_load_error')}</p> : null}

        {/* 2. What waits for Pem: every PC result to check, right under the bar. */}
        {toCheck > 0 ? (
          <section data-testid="ai-desk-to-check" style={{ marginBottom: 28 }}>
            <div className="t-eyebrow" style={{ color: 'var(--ac)' }}>{t('ai_review_group_fmt').replace('{n}', String(toCheck))}</div>
            {q?.web && q.web.cardLooks.length > 0 ? <CardLooks items={q.web.cardLooks} /> : null}
            {q?.web && q.web.names.length > 0 ? <NameReviews items={q.web.names} onDone={() => void refresh()} /> : null}
            {q?.cards && q.cards.review.length > 0 ? <CardReviews items={q.cards.review} onDone={() => void refresh()} /> : null}
          </section>
        ) : data !== null ? (
          <p data-testid="ai-desk-nothing-to-check" style={{ fontSize: 14, color: 'var(--tx3)', margin: '0 0 24px' }}>{t('ai_nothing_to_check')}</p>
        ) : null}
        {/* The stream colours the PC guessed: they already count, nothing to accept — folded, « Changer » and « Vu » per
            line, « Tout est vu » (Kaizen #70: a reviewed guess leaves the list); its own reads; nothing when there is
            none; not in « À vérifier · n ». */}
        {data !== null ? (
          <div style={{ marginBottom: 24 }}>
            <StreamGuesses onDone={() => void refresh()} />
          </div>
        ) : null}

        {/* 3. What each task does, and re-reading one contact's site by hand: folded, for when it is needed. */}
        <details data-testid="ai-desk-tasks" style={{ marginBottom: 8 }}>
          <summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontSize: 13, color: 'var(--tx3)' }}>{t('ai_tasks_more')}</summary>
          <p style={{ fontSize: 13, color: 'var(--tx2)', margin: '4px 0 8px' }}>{data === null ? null : onPc ? t('ai_pass_sub_pc') : t('ai_pass_sub_phone')}</p>
          <Task title={t('ai_plain_voice')} what={t('ai_plain_voice_what')} count={n(q?.voice)} zero={(q?.voice ?? 0) === 0}>
            <JobState kind="voice" jobs={jobs} />
          </Task>
          <Task title={t('ai_plain_index')} what={t('ai_plain_index_what')} count={n(q?.index)} zero={(q?.index ?? 0) === 0}>
            <JobState kind="embed" jobs={jobs} />
          </Task>
          <Task title={t('ai_plain_describe')} what={t('ai_plain_describe_what')} count={n(q?.describe)} zero={(q?.describe ?? 0) === 0}>
            <JobState kind="describe" jobs={jobs} />
          </Task>
          <Task title={t('ai_plain_cards')} what={t('ai_plain_cards_what')} count={n(q?.cards?.waiting)} zero={(q?.cards?.waiting ?? 0) === 0}>
            <JobState kind="card" jobs={jobs} />
          </Task>
          <Task title={t('ai_plain_scans')} what={t('ai_plain_scans_what')} count={n(q?.scans)} zero={(q?.scans ?? 0) === 0}>
            <JobState kind="scan" jobs={jobs} />
          </Task>
          <Task title={t('ai_plain_web')} what={t('ai_plain_web_what')} count={n(q?.web?.waiting)} zero={(q?.web?.waiting ?? 0) === 0}>
            <JobState kind="web" jobs={jobs} />
          </Task>
          {data ? <SiteReread jobs={jobs} onDone={() => void refresh()} onPc={onPc} /> : null}
        </details>

        <div className="t-eyebrow" style={{ color: 'var(--tx3)', marginTop: 28 }}>{t('ai_jobs')}</div>
        {data && jobs.length === 0 ? <p style={{ color: 'var(--tx3)', fontSize: 13 }}>{t('ai_jobs_none')}</p> : null}
        <div data-testid="ai-desk-jobs">
          {jobs.map((j) => (
            <div key={j.id} style={{ padding: '9px 0', borderBottom: '1px solid var(--bd)', minHeight: 44 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span style={{ flex: '1 1 200px', color: 'var(--tx)' }}>{kindLabel(j.kind)}</span>
                <span style={{ color: j.status === 'failed' ? 'var(--rust)' : 'var(--tx2)', fontSize: 13 }}>{statusLabel(j.status)}</span>
                <span style={{ color: 'var(--tx3)', fontSize: 13 }}>{new Date(j.createdAt).toLocaleString(loc, { dateStyle: 'short', timeStyle: 'short' })}</span>
              </div>
              {j.status === 'waiting' && Date.now() - new Date(j.createdAt).getTime() > 20_000 ? (
                <p style={{ fontSize: 13, color: 'var(--rust)', margin: '4px 0 0' }}>{t('ai_job_not_started')}</p>
              ) : null}
              {j.status === 'running' ? (
                <pre
                  data-testid="ai-desk-live-log"
                  style={{ fontSize: 11, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 320, overflow: 'auto', margin: '6px 0 0', padding: 10, background: '#111', color: '#d8d8d8', borderRadius: 4 }}
                >
                  {j.log || t('ai_job_live_empty')}
                </pre>
              ) : null}
              {j.status !== 'running' && j.log ? (
                <details style={{ marginTop: 4 }} open={j.status === 'failed'}>
                  <summary style={{ fontSize: 12, color: 'var(--tx3)', cursor: 'pointer' }}>{t('ai_job_log')}</summary>
                  <pre style={{ fontSize: 11, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 240, overflow: 'auto', margin: '4px 0 0' }}>{j.log}</pre>
                </details>
              ) : null}
            </div>
          ))}
        </div>

        <details style={{ marginTop: 32 }} data-testid="ai-desk-technical">
          <summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center', fontSize: 13, color: 'var(--tx3)' }}>{t('ai_plain_tech')}</summary>
          <p style={{ fontSize: 13, color: 'var(--tx3)', margin: '4px 0 10px' }}>{t('ai_plain_tech_note')}</p>
          {data ? (
            <div data-testid="ai-desk-engines">
              <Row
                on={running}
                label={t('ai_agent')}
                value={agent ? when(agent.seenAt) + (agent.models.length > 0 ? ' · ' + agent.models.map((m) => `${m.name} ${m.present ? t('ai_model_present') : t('ai_model_missing')}`).join(' · ') : '') : t('ai_agent_never')}
              />
              <Row on={!data.openaiKey} label={t('ai_openai_key')} value={data.openaiKey ? t('ai_yes') : t('ai_no')} />
              <Row on={data.cardPhoto !== 'none'} label={t('ai_card_photo')} value={data.cardPhoto === 'openai' ? t('ai_engine_openai') : t('ai_engine_none')} />
              <Row on={data.cardText === 'openai' || (data.cardText === 'ollama' && ollamaOk)} label={t('ai_card_text')} value={textEngine(data.cardText)} />
              <Row on={ollamaOk} label={t('ai_ollama')} value={data.ollama ? data.ollama.map((m) => `${m.model} ${m.present ? t('ai_model_present') : t('ai_model_missing')}`).join(' · ') : t('ai_no')} />
              {!ollamaOk ? <p style={{ fontSize: 13, color: 'var(--tx3)', margin: '6px 0 0 19px' }}>{data.server === 'live' ? t('ai_ollama_out_live') : t('ai_ollama_out_pc')}</p> : null}
              <p style={{ fontSize: 13, color: 'var(--tx3)', margin: '12px 0 0' }}>{t('ai_agent_start')}</p>
              <Command cmd="npm run ai:agent" />
              <Command cmd="pwsh scripts/register-ai-agent.ps1" />
              <p style={{ fontSize: 13, color: 'var(--tx3)', margin: '12px 0 0' }}>{t('ai_by_hand')}</p>
              <Command cmd={CMD_VOICE_INDEX} withLink />
              <Command cmd="npm run embed:worker -- --drain" />
              <Command cmd={CMD_DESCRIBE} />
              {q?.cardPhotos?.latest ? <p style={{ fontSize: 13, color: 'var(--tx3)', margin: '12px 0 0' }}>{t('ai_q_cards')} · {n(q.cardPhotos.count)} · {t('ai_latest').replace('{d}', date(q.cardPhotos.latest))}</p> : null}
            </div>
          ) : null}
        </details>
      </div>
    </div>
    </OpenCard.Provider>
  )
}
