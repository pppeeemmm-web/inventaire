'use client'

// The PC's first look at a person card (T-175): a « PC · n » badge beside the title, the open findings in a panel OVER
// the card, ✓ take / ✕ refuse per line, « Tout refuser ». Read on demand when the card opens (never on list load or
// while typing). The write goes through the door `card_look_take` (people-actions.ts); the card merges its answer.

import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { formatDated } from '@/lib/dated'
import { toast } from '@/lib/ui/toast'
import {
  readCardFindings,
  takeCardFinding,
  type CardFinding,
  type CardFindings,
  type TakeFindingResult,
} from '@/app/atelier/(portal)/contacts/people-actions'
import { openReadOr } from '@/lib/atelier/open-reads'
import { useConfirmStep } from '@/hooks/useConfirmStep'
import { contactOpenKey } from '@/lib/atelier/open-read-keys'

export type TakenAnswer = Extract<TakeFindingResult, { ok: true }>

export function useCardFindings(contactId: number | null, enabled: boolean, onTaken: (a: TakenAnswer) => void) {
  const { t } = useI18n()
  const [data, setData] = useState<CardFindings | null>(null)
  const [busy, setBusy] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setData(null)
    setOpen(false)
    if (!enabled || contactId == null) return
    let cancelled = false
    // The person page's one read carries it (T-188); the editor opened later reads alone.
    void openReadOr(contactOpenKey.findings(contactId), () => readCardFindings(contactId), () => null)
      .then((r) => {
        if (!cancelled) setData(r)
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [contactId, enabled])

  const refusal = useCallback(
    (reason: string) => {
      const msg: Record<string, string> = {
        admin_only: t('cf_err_admin_only'),
        not_found: t('cf_err_not_found'),
        gone: t('cf_err_gone'),
        key: t('cf_err_key'),
        unchanged: t('cf_err_unchanged'),
        institution: t('cf_err_institution'),
        date: t('cf_err_date'),
        value: t('cf_err_value'),
        not_live: t('cf_err_not_live'),
      }
      toast.error(msg[reason] ?? t('cf_err_error'))
    },
    [t],
  )

  const answer = useCallback(
    async (key: string, take: boolean) => {
      if (!data || busy.has(key)) return
      setBusy((b) => new Set(b).add(key))
      try {
        const r = await takeCardFinding(data.jobId, key, take)
        if ('refused' in r) {
          refusal(r.refused)
          return
        }
        setData((d) =>
          d
            ? {
                ...d,
                findings: d.findings.map((f) => (key === '*' ? (f.taken === null ? { ...f, taken: false } : f) : f.key === key ? { ...f, taken: r.taken } : f)),
              }
            : d,
        )
        if (r.taken) onTaken(r)
      // eslint-disable-next-line pem-i18n/no-silent-catch -- said to Pem as a toast (refusal)
      } catch {
        refusal('error')
      } finally {
        setBusy((b) => {
          const n = new Set(b)
          n.delete(key)
          return n
        })
      }
    },
    [data, busy, onTaken, refusal],
  )

  const openFindings = data && data.status === 'done' ? data.findings.filter((f) => f.taken === null) : []
  // Closes by itself once every finding is answered.
  useEffect(() => {
    if (open && openFindings.length === 0) setOpen(false)
  }, [open, openFindings.length])

  return { data, openFindings, busy, open, setOpen, answer }
}

type Hook = ReturnType<typeof useCardFindings>

export function CardFindingsBadge({ f, narrow }: { f: Hook; narrow: boolean }) {
  const { t } = useI18n()
  const n = f.openFindings.length
  if (n === 0) return null
  return (
    <button
      type="button"
      data-testid="card-findings-badge"
      aria-label={t('cf_badge_aria_fmt').replace('{n}', String(n))}
      aria-expanded={f.open}
      onClick={() => f.setOpen(true)}
      style={{
        marginLeft: 8,
        minHeight: narrow ? 44 : 28,
        minWidth: narrow ? 44 : undefined,
        padding: '0 10px',
        border: '1px solid var(--ac)',
        borderRadius: 14,
        background: 'var(--bg0)',
        color: 'var(--ac)',
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: 0,
        textTransform: 'none',
        cursor: 'pointer',
        verticalAlign: 'middle',
      }}
    >
      {t('cf_badge_fmt').replace('{n}', String(n))}
    </button>
  )
}

/** « The PC looked on <date> — nothing found »: only when the look is done and proposed nothing. */
export function CardFindingsQuiet({ f }: { f: Hook }) {
  const { t, lang } = useI18n()
  const d = f.data
  if (!d || !d.nothing) return null
  const when = d.doneAt ? new Date(d.doneAt).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''
  return (
    <div data-testid="card-findings-nothing" style={{ fontSize: 12, color: 'var(--tx3)', marginBottom: 8 }}>
      {t('cf_nothing_fmt').replace('{d}', when)}
    </div>
  )
}

function hostOf(u: string): string {
  try {
    return new URL(u).host.replace(/^www\./, '')
  // eslint-disable-next-line pem-i18n/no-silent-catch -- an unreadable address shows as written
  } catch {
    return u
  }
}

function FindingLine({ f, hook, narrow }: { f: CardFinding; hook: Hook; narrow: boolean }) {
  const { t, lang } = useI18n()
  const locale = lang === 'en' ? 'en-GB' : 'fr-FR'
  const fam = f.key.split(':')[0]
  const labels: Record<string, string> = {
    name: t('cf_l_name'),
    born: t('cf_l_born'),
    died: t('cf_l_died'),
    summary: t('cf_l_summary'),
    website: t('cf_l_website'),
    email: t('cf_l_email'),
    phone: t('cf_l_phone'),
    other_name: t('cf_l_other_name'),
  }
  const v = f.value as Record<string, unknown> | string | null
  let shown = ''
  if (typeof v === 'string') shown = v
  else if (v && fam === 'name') shown = [v.prenom, v.nom].filter((x) => typeof x === 'string' && x).join(' ')
  else if (v && (fam === 'born' || fam === 'died')) shown = formatDated(String(v.date ?? ''), String(v.precision ?? ''), v.circa === true, locale)
  const wait = hook.busy.has(f.key)
  const size = narrow ? 44 : 28
  const btn: React.CSSProperties = { minWidth: size, minHeight: size, padding: 0, fontSize: 14, cursor: wait ? 'default' : 'pointer' }
  return (
    <li
      data-testid="card-finding"
      style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '8px 0', borderBottom: '1px solid var(--bd)', opacity: wait ? 0.5 : 1, minWidth: 0 }}
    >
      <div style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
        <div className="t-label">{labels[fam] ?? t('cf_l_other')}</div>
        <div style={{ fontSize: 13, color: 'var(--tx1)', lineHeight: 1.4 }}>
          {f.was ? <span style={{ color: 'var(--tx3)' }}>{f.was} → </span> : null}
          {shown}
        </div>
        <div style={{ fontSize: 11, color: 'var(--tx3)' }}>
          {f.spelled ? <span>{t('cf_spelled')}</span> : null}
          {f.spelled && f.source ? ' · ' : null}
          {f.source ? (
            <a href={f.source} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--tx2)' }}>
              {t('cf_source_fmt').replace('{host}', hostOf(f.source))}
            </a>
          ) : null}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
        <button type="button" className="btn ghost sm" disabled={wait} aria-label={t('cf_take')} onClick={() => void hook.answer(f.key, true)} style={{ ...btn, color: 'var(--sage)' }}>
          ✓
        </button>
        <button type="button" className="btn ghost sm" disabled={wait} aria-label={t('cf_refuse')} onClick={() => void hook.answer(f.key, false)} style={{ ...btn, color: 'var(--rust)' }}>
          ✕
        </button>
      </div>
    </li>
  )
}

/** « Tout refuser » asks first: it answers every open finding at once (T-178). */
function RefuseAllButton({ f, narrow }: { f: Hook; narrow: boolean }) {
  const { t } = useI18n()
  const { confirmStep, confirmDialog } = useConfirmStep()
  const onClick = async () => {
    const ok = await confirmStep({
      title: t('cf_refuse_all_title_fmt').replace('{n}', String(f.openFindings.length)),
      body: t('cf_refuse_all_body'),
      confirmLabel: t('cf_refuse_all'),
      cancelLabel: t('cf_refuse_all_cancel'),
    })
    if (ok) void f.answer('*', false)
  }
  return (
    <>
      <button
        type="button"
        className="btn ghost sm"
        disabled={f.busy.has('*')}
        onClick={() => void onClick()}
        style={{ minHeight: narrow ? 44 : 28, width: narrow ? '100%' : undefined, color: 'var(--rust)' }}
      >
        {t('cf_refuse_all')}
      </button>
      {confirmDialog}
    </>
  )
}

/** The same findings, in the flow of the read-only person view (no overlay): folds with its title, open by default. */
export function CardFindingsInline({ f, narrow }: { f: Hook; narrow: boolean }) {
  const { t } = useI18n()
  const [folded, setFolded] = useState(false)
  const n = f.openFindings.length
  if (n === 0) return <CardFindingsQuiet f={f} />
  return (
    <div data-testid="card-findings-inline" style={{ marginTop: 10, border: '1px solid var(--ac)', borderRadius: 4, padding: narrow ? '0 10px' : '0 12px', minWidth: 0 }}>
      <button
        type="button"
        aria-expanded={!folded}
        onClick={() => setFolded((v) => !v)}
        style={{ width: '100%', minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', color: 'var(--tx)', cursor: 'pointer', padding: 0, textAlign: 'left' }}
      >
        <span style={{ fontSize: 10, color: 'var(--tx3)' }}>{folded ? '▸' : '▾'}</span>
        <span style={{ fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--tx3)' }}>{t('cf_title')}</span>
        <span className="t-mono-sm" style={{ fontSize: 10, color: 'var(--ac)' }}>{n}</span>
      </button>
      {folded ? null : (
        <>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {f.openFindings.map((x) => (
              <FindingLine key={x.key} f={x} hook={f} narrow={narrow} />
            ))}
          </ul>
          <div style={{ padding: '8px 0' }}>
            <RefuseAllButton f={f} narrow={narrow} />
          </div>
        </>
      )}
    </div>
  )
}

/** The panel over the card (absolute inside the editor root, which is positioned). Closes with ✕ or Escape. */
export function CardFindingsOverlay({ f, narrow }: { f: Hook; narrow: boolean }) {
  const { t } = useI18n()
  const { open, setOpen } = f
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, setOpen])
  if (!open || f.openFindings.length === 0) return null
  return (
    <div
      role="dialog"
      aria-label={t('cf_title')}
      data-testid="card-findings-panel"
      style={{ position: 'absolute', inset: 0, zIndex: 20, display: 'flex', flexDirection: 'column', background: 'var(--bg1)', minWidth: 0 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: narrow ? '12px 12px 8px' : '16px 20px 8px' }}>
        <div style={{ flex: 1, fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--tx3)' }}>{t('cf_title')}</div>
        <button type="button" className="btn ghost sm" aria-label={t('cf_close')} onClick={() => setOpen(false)} style={{ minHeight: narrow ? 44 : 28, minWidth: narrow ? 44 : 28 }}>
          ✕
        </button>
      </div>
      <ul style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', minHeight: 0, listStyle: 'none', margin: 0, padding: narrow ? '0 12px' : '0 20px' }}>
        {f.openFindings.map((x) => (
          <FindingLine key={x.key} f={x} hook={f} narrow={narrow} />
        ))}
      </ul>
      <div style={{ padding: narrow ? '8px 12px max(12px, env(safe-area-inset-bottom))' : '8px 20px 16px' }}>
        <RefuseAllButton f={f} narrow={narrow} />
      </div>
    </div>
  )
}

export type { CardFindings }
