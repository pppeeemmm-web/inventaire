'use client'

// Kaizen — a sidebar group (owner 2026-11-02) with two entries: Création (`/atelier/kaizen`) and
// Opérations & Stratégie (`/atelier/kaizen-ops`: Système + Business, plus "À valider" for entries
// moved from the System ledger). Ticked done or reopened, never deleted. Opening an entry marks it
// seen (sidebar badge) and flags what others added since the last visit.

import { WorkRef } from '@/components/atelier/WorkRef'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useI18n } from '@/lib/i18n/context'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { PhoneListToolbar, PhoneChip } from '@/components/shared/phone/PhoneListToolbar'
import { toast } from '@/lib/ui/toast'
import { ReportLinkButton } from '@/components/atelier/ReportLinkButton'
import { KaizenScreenshots } from './KaizenScreenshots'
import { WhatsNewList } from '@/components/atelier/WhatsNew'
import { WHATS_NEW_RELEASE } from '@/lib/whats-new'
import StickyBar from '@/components/shared/StickyBar'
import { KAIZEN_SECTIONS, kaizenStateOf, type KaizenItem, type KaizenScope, type KaizenSection } from '@/lib/kaizen'
import {
  confirmKaizenSections,
  createKaizen,
  listKaizen,
  markKaizenSeen,
  reviewKaizen,
  setKaizenDone,
  updateKaizen,
} from '@/app/atelier/(portal)/kaizen/actions'

// The 'website' section is shown as "Système" (owner 2026-11-02): app/site improvements. `?view=system`
// (old links) opens it. Its Studio Bible tool went with the Aide (batch 6, 2026-11-18).
type View = KaizenSection | 'review'

const SECTION_KEY = {
  creation: 'kaizen_section_creation',
  website: 'kaizen_section_website',
  business: 'kaizen_section_business',
  app: 'kaizen_section_app',
} as const

const STATE_KEY = {
  proposed: 'kaizen_state_proposed',
  open: 'kaizen_state_open',
  to_verify: 'kaizen_state_to_verify',
  confirmed: 'kaizen_state_confirmed',
} as const

function parseView(raw: string | null): View | null {
  if (raw === 'system') return 'website'
  return raw === 'review' || (KAIZEN_SECTIONS as readonly string[]).includes(raw ?? '') ? (raw as View) : null
}

/** Closed = « done » for a stack; an app report closes only when Pem confirms it (« à vérifier » stays live). */
function isClosed(i: KaizenItem): boolean {
  return i.section === 'app' ? !!i.verified_at : !!i.done_at
}

export function Kaizen({ scope = 'creation' }: { scope?: KaizenScope }) {
  const { t, lang } = useI18n()
  const narrow = useMediaQuery('(max-width: 767px)')
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const loc = lang === 'fr' ? 'fr-FR' : 'en-GB'

  const [items, setItems] = useState<KaizenItem[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [me, setMe] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState(false)
  const [stack, setStack] = useState<'live' | 'done'>('live')
  const [q, setQ] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newBody, setNewBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [draft, setDraft] = useState({ title: '', body: '' })
  const [reviewPick, setReviewPick] = useState<Record<number, KaizenSection>>({})
  /** Last visit before this one: entries by others created after it are flagged "Nouveau". */
  const [seenBefore, setSeenBefore] = useState<string | null>(null)
  /** Kaizen → What's new (3.0 list); `?whatsnew=1` opens it (link from the popup). */
  const [showWhatsNew, setShowWhatsNew] = useState(() => searchParams.get('whatsnew') === '1')

  useEffect(() => {
    void markKaizenSeen(scope).then((r) => { if (!('error' in r)) setSeenBefore(r.previous) })
  }, [scope])

  const load = useCallback(async () => {
    setLoading(true)
    const res = await listKaizen()
    if ('error' in res) {
      setErr(true)
    } else {
      setErr(false)
      setItems(res.items)
      setNames(res.names)
      setMe(res.me)
      setIsAdmin(res.isAdmin)
    }
    setLoading(false)
  }, [])
  useEffect(() => { void load() }, [load])

  const pending = useMemo(() => items.filter((i) => i.section == null), [items])
  const raw = parseView(searchParams.get('view'))
  // Opens on App, the ⚑ reports (Pem 2026-11-29: « the one we use the most »); « À valider » keeps its count on its pill.
  const opsDefault: View = 'app'
  const view: View =
    scope === 'creation'
      ? 'creation'
      : raw === 'website' || raw === 'business' || raw === 'review' || raw === 'app'
        ? raw
        : opsDefault
  // Old links (`/atelier/kaizen?view=website|business|system|review`) → the Opérations & Stratégie entry.
  useEffect(() => {
    if (scope === 'creation' && raw && raw !== 'creation') router.replace(`/atelier/kaizen-ops?view=${raw}`)
    if (scope === 'ops' && raw === 'creation') router.replace('/atelier/concepts')
  }, [scope, raw, router])
  const setView = (v: View) => {
    const p = new URLSearchParams(searchParams.toString())
    p.set('view', v)
    router.replace(`${pathname}?${p.toString()}`, { scroll: false })
  }

  // `?k=32` (a « Kaizen #32 » link in the Journal, lib/journal/kaizen-ref.ts): open that item's view and find it by
  // number (the search below puts it first), once per link.
  const kParam = searchParams.get('k')
  const kDone = useRef<string | null>(null)
  useEffect(() => {
    if (scope !== 'ops' || !kParam || loading || kDone.current === kParam) return
    kDone.current = kParam
    const it = items.find((i) => String(i.id) === kParam)
    if (!it) { setQ(`#${kParam}`); return }
    const v: View = it.section ?? 'review'
    if (v === 'creation') router.replace('/atelier/concepts')
    else {
      setQ(`#${kParam}`)
      setStack(it.section && isClosed(it) ? 'done' : 'live')
      if (v !== view) setView(v)
    }
  }, [kParam, items, loading, scope, view])

  const replace = (it: KaizenItem) => setItems((prev) => prev.map((x) => (x.id === it.id ? it : x)))
  const errText = (code: string) =>
    code === 'forbidden' || /kaizen_admin_only|kaizen_not_approved/.test(code) ? t('kaizen_forbidden') : `${t('error_prefix')} ${code}`

  const visible = useMemo(() => {
    if (view === 'review') return pending
    const qq = q.trim().toLowerCase()
    // Kaizen #62 (Pem 2026-11-30 « put numbers on the Kaizen tasks »): « 62 » or « #62 » finds that entry first, open or
    // done, then the entries whose text holds it.
    const num = /^#?\s*(\d{1,6})$/.exec(qq)?.[1]
    const byNumber = num ? items.filter((i) => i.section === view && String(i.id) === num) : []
    const rows = items.filter((i) => {
      if (i.section !== view) return false
      if (byNumber.includes(i)) return false
      if ((stack === 'done') !== isClosed(i)) return false
      if (!qq) return true
      return `${i.title} ${i.body ?? ''}`.toLowerCase().includes(qq)
    })
    // Live: newest idea first. Done: most recently ticked first.
    // App: « à vérifier » on top (Pem confirms or reopens), then newest.
    const sorted =
      stack === 'done'
        ? [...rows].sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? ''))
        : view === 'app'
          ? [...rows].sort((a, b) => Number(!!b.done_at) - Number(!!a.done_at))
          : rows
    return byNumber.length ? [...byNumber, ...sorted] : sorted
  }, [items, pending, view, stack, q])
  const stackCount = (done: boolean) => items.filter((i) => i.section === view && isClosed(i) === done).length
  const countOf = (s: KaizenSection) => items.filter((i) => i.section === s && !isClosed(i)).length

  async function add() {
    if (!newTitle.trim() || view === 'review') return
    setBusy(true)
    const res = await createKaizen({ title: newTitle, body: newBody, section: view })
    setBusy(false)
    if ('error' in res) { toast.error(errText(res.error)); return }
    setItems((prev) => [res.item, ...prev])
    setNewTitle(''); setNewBody(''); setShowNew(false)
    toast.success(t('kaizen_added'))
  }

  async function toggleDone(it: KaizenItem) {
    const res = await setKaizenDone(it.id, !it.done_at)
    if ('error' in res) { toast.error(errText(res.error)); return }
    replace(res.item)
  }

  async function saveEdit(it: KaizenItem) {
    const res = await updateKaizen(it.id, { title: draft.title, body: draft.body })
    if ('error' in res) { toast.error(errText(res.error)); return }
    replace(res.item)
    setEditingId(null)
    toast.success(t('kaizen_saved'))
  }

  async function move(it: KaizenItem, section: KaizenSection) {
    const res = await updateKaizen(it.id, { section })
    if ('error' in res) { toast.error(errText(res.error)); return }
    replace(res.item)
  }

  async function confirm(rows: KaizenItem[]) {
    setBusy(true)
    const res = await confirmKaizenSections(
      rows.map((r) => ({ id: r.id, section: reviewPick[r.id] ?? r.suggested_section ?? 'creation' })),
    )
    setBusy(false)
    if ('error' in res) { toast.error(errText(res.error)); return }
    setItems((prev) => prev.map((x) => res.items.find((y) => y.id === x.id) ?? x))
    toast.success(t('kaizen_review_done'))
  }

  async function review(it: KaizenItem, what: 'approve' | 'verify') {
    const res = await reviewKaizen(it.id, what)
    if ('error' in res) { toast.error(res.error === 'unchanged' ? t('kaizen_unchanged') : errText(res.error)); return }
    replace(res.item)
  }

  const canEdit = (it: KaizenItem) => isAdmin || it.author_id === me
  const who = (id: string | null) => (id ? names[id] ?? t('kaizen_unknown_author') : t('kaizen_unknown_author'))
  const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(loc)

  // Opérations & Stratégie: Système / Business pills (+ À valider when entries wait for review).
  const subTab = (v: View, label: string, count = 0) => (
    <button
      key={v}
      type="button"
      role="tab"
      aria-selected={view === v}
      data-testid={`kaizen-view-${v}`}
      onClick={() => setView(v)}
      style={{
        padding: '6px 14px',
        minHeight: 36,
        fontSize: 12,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        border: `1px solid ${v === 'review' ? 'var(--rust)' : 'var(--bd)'}`,
        borderRadius: 18,
        background: view === v ? (v === 'review' ? 'var(--rust)' : 'var(--tx)') : 'transparent',
        color: view === v ? 'var(--bg1)' : v === 'review' ? 'var(--rust)' : 'var(--tx2)',
      }}
    >
      {label}{count > 0 ? ` · ${count}` : ''}
    </button>
  )
  const stackBtn = (s: 'live' | 'done', label: string) => (
    <button
      key={s}
      type="button"
      aria-pressed={stack === s}
      data-testid={`kaizen-stack-${s}`}
      onClick={() => setStack(s)}
      style={{
        padding: '6px 12px',
        minHeight: 44,
        fontSize: 12,
        border: 'none',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        background: stack === s ? 'var(--bg2)' : 'transparent',
        color: stack === s ? 'var(--tx)' : 'var(--tx3)',
      }}
    >
      {label}
    </button>
  )

  const sectionSelect = (value: KaizenSection, onChange: (s: KaizenSection) => void, label: string) => (
    <select className="input" style={{ fontSize: 12 }} value={value} aria-label={label} onChange={(e) => onChange(e.target.value as KaizenSection)}>
      {/* « Création » is no longer offered (it moved to Idées, Pem 2026-11-18); an old entry still shows it. */}
      {KAIZEN_SECTIONS.filter((s) => s !== 'creation' || s === value).map((s) => (
        <option key={s} value={s}>{t(SECTION_KEY[s])}</option>
      ))}
    </select>
  )

  return (
    <div data-testid="kaizen-tab-root" style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0, minWidth: 0 }}>
      <div style={{ padding: narrow ? '12px' : '16px 28px 0', borderBottom: '1px solid var(--bd)' }}>
        <div className="t-eyebrow" style={{ color: 'var(--tx3)' }}>{t('tab_kaizen')}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="serif" style={{ fontSize: 22, flex: 1 }}>
            {scope === 'creation' ? t('kaizen_section_creation') : t('kaizen_group_ops')}
          </div>
          <button
            type="button"
            className="btn sm"
            aria-expanded={showWhatsNew}
            data-testid="kaizen-whats-new-toggle"
            onClick={() => setShowWhatsNew((v) => !v)}
            style={{ minHeight: 44, whiteSpace: 'nowrap', borderColor: 'var(--ac)', color: showWhatsNew ? 'var(--bg0)' : 'var(--ac)', background: showWhatsNew ? 'var(--ac)' : undefined }}
          >
            {showWhatsNew ? t('wn_kaizen_hide') : t('wn_kaizen_btn').replace('{v}', WHATS_NEW_RELEASE)}
          </button>
          <ReportLinkButton source="kaizen" />
        </div>
        <p style={{ fontSize: 12, color: 'var(--tx2)', margin: '4px 0 12px', maxWidth: 760 }}>{t('kaizen_intro')}</p>
        {showWhatsNew ? (
          <div data-testid="kaizen-whats-new" style={{ maxWidth: 760, margin: '0 0 16px', padding: '14px 16px', border: '1px solid var(--ac)', background: 'var(--bg1)' }}>
            <div className="serif" style={{ fontSize: 18, color: 'var(--ac)', marginBottom: 10 }}>{t('wn_title').replace('{v}', WHATS_NEW_RELEASE)}</div>
            <WhatsNewList isAdmin={isAdmin} />
          </div>
        ) : null}
      </div>
      {scope === 'ops' ? (
        <div role="tablist" style={{ display: 'flex', gap: 8, padding: narrow ? '10px 12px 0' : '12px 28px 0', overflowX: 'auto' }}>
          {subTab('app', t('kaizen_section_app'), countOf('app'))}
          {subTab('website', t('kaizen_section_website'), countOf('website'))}
          {subTab('business', t('kaizen_section_business'), countOf('business'))}
          {pending.length > 0 ? subTab('review', t('kaizen_review_fmt').replace('{n}', String(pending.length))) : null}
        </div>
      ) : null}

      <div style={{ flex: 1, overflow: 'auto', padding: narrow ? '12px' : '16px 28px' }}>
        {/* The tools stay on hand on long lists (Kaizen #49): one shared pinned bar, first in the list (the creation hint
            rides inside it, so the bar's negative margin never covers it). */}
        {/* `top` = minus the list's own padding: the bar sticks to the very top edge, nothing shows above it. */}
        <StickyBar testId="kaizen-sticky" style={{ display: 'block', top: narrow ? -12 : -16, margin: narrow ? '-12px -12px 12px' : '-16px -28px 14px', padding: narrow ? '12px 12px 8px' : '16px 28px 10px' }}>
        {view === 'creation' ? (
          <p style={{ fontSize: 12, color: 'var(--tx3)', margin: '0 0 10px' }}>{t('kaizen_section_creation_hint')}</p>
        ) : null}
        {view === 'review' ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <p style={{ fontSize: 12, color: 'var(--tx2)', margin: 0, flex: 1, minWidth: 240 }}>
              {isAdmin ? t('kaizen_review_intro') : t('kaizen_review_admin_only')}
            </p>
            {isAdmin && pending.length > 0 ? (
              <button type="button" className="btn primary sm" disabled={busy} onClick={() => void confirm(pending)} data-testid="kaizen-confirm-all">
                {t('kaizen_review_confirm_all_fmt').replace('{n}', String(pending.length))}
              </button>
            ) : null}
          </div>
        ) : narrow ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div className="t-mono-sm" style={{ flex: 1, minWidth: 0, color: 'var(--tx3)' }}>
                {stack === 'live' ? t('kaizen_stack_live_fmt').replace('{n}', String(stackCount(false))) : t('kaizen_stack_done_fmt').replace('{n}', String(stackCount(true)))}
              </div>
              <button type="button" className="btn primary sm" aria-label={showNew ? t('kaizen_new_close') : t('kaizen_new')} data-testid="kaizen-new-toggle" onClick={() => setShowNew((v) => !v)} style={{ minWidth: 44, minHeight: 44, borderRadius: 22, fontSize: 20 }}>{showNew ? '×' : '+'}</button>
            </div>
            <PhoneListToolbar
              query={q}
              onQuery={setQ}
              placeholder={t('kaizen_search_ph')}
              testId="kaizen-phone-toolbar"
              chips={(['live', 'done'] as const).map((s) => (
                <PhoneChip key={s} testId={`kaizen-stack-${s}`} active={stack === s} removable={false} onClick={() => setStack(s)} label={t(s === 'live' ? 'kaizen_stack_live_fmt' : 'kaizen_stack_done_fmt').replace('{n}', String(stackCount(s === 'done')))} />
              ))}
            />
          </>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <button type="button" className="btn sm" style={{ minHeight: 44 }} onClick={() => setShowNew((v) => !v)} data-testid="kaizen-new-toggle">
              {showNew ? t('kaizen_new_close') : t('kaizen_new')}
            </button>
            <input
              className="input"
              style={{ fontSize: 12, flex: 1, minWidth: 140, maxWidth: 320 }}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('kaizen_search_ph')}
              aria-label={t('kaizen_search_ph')}
            />
            <div role="group" style={{ display: 'inline-flex', border: '1px solid var(--bd)' }}>
              {stackBtn('live', t('kaizen_stack_live_fmt').replace('{n}', String(stackCount(false))))}
              {stackBtn('done', t('kaizen_stack_done_fmt').replace('{n}', String(stackCount(true))))}
            </div>
          </div>
        )}
        </StickyBar>

        {showNew && view !== 'review' ? (
          <div data-testid="kaizen-new-form" style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 720, marginBottom: 18, padding: 12, border: '1px solid var(--bd)', background: 'var(--bg1)' }}>
            <input className="input" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder={t('kaizen_title_ph')} aria-label={t('kaizen_title_ph')} />
            <textarea className="input" rows={4} value={newBody} onChange={(e) => setNewBody(e.target.value)} placeholder={t('kaizen_body_ph')} aria-label={t('kaizen_body_ph')} style={{ resize: 'vertical' }} />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="t-label">{t('kaizen_section_label')}: {t(SECTION_KEY[view])}</span>
              <button type="button" className="btn primary sm" style={{ marginLeft: 'auto', minHeight: 44 }} disabled={busy || !newTitle.trim()} onClick={() => void add()}>
                {t('kaizen_add')}
              </button>
            </div>
          </div>
        ) : null}

        {loading ? (
          <div className="t-mono-sm" style={{ opacity: 0.6 }}>{t('kaizen_loading')}</div>
        ) : err ? (
          <div className="t-mono-sm" style={{ color: 'var(--rust)' }}>{t('kaizen_load_error')}</div>
        ) : visible.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--tx3)' }}>{t('kaizen_empty')}</div>
        ) : (
          visible.map((it) => {
            const editing = editingId === it.id
            const done = isClosed(it)
            const state = it.section === 'app' ? kaizenStateOf(it) : null
            const ctx = it.context
            return (
              <article
                key={it.id}
                data-testid={`kaizen-item-${it.id}`}
                style={{ borderBottom: '1px solid var(--bd)', padding: '12px 0', opacity: done ? 0.6 : 1, maxWidth: 900 }}
              >
                {editing ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} aria-label={t('kaizen_title_ph')} />
                    <textarea className="input" rows={4} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} aria-label={t('kaizen_body_ph')} style={{ resize: 'vertical' }} />
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="btn primary sm" onClick={() => void saveEdit(it)}>{t('kaizen_save')}</button>
                      <button type="button" className="btn ghost sm" onClick={() => setEditingId(null)}>{t('kaizen_cancel')}</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: 14, fontWeight: 600, textDecoration: done ? 'line-through' : undefined }}>
                      {/* The number everyone uses (« #62 »): on every entry, open, done or still to sort (Kaizen #62). */}
                      <span className="t-mono-sm" data-testid={`kaizen-num-${it.id}`} style={{ fontSize: 12, fontWeight: 400, color: 'var(--tx3)', marginRight: 8, textDecoration: 'none', display: 'inline-block' }}>
                        #{it.id}
                      </span>
                      {ctx?.kind ? (
                        <span className="t-mono-sm" data-testid={`kaizen-kind-${it.id}`} style={{ fontSize: 10, fontWeight: 400, color: 'var(--tx3)', border: '1px solid var(--bd)', padding: '0 5px', marginRight: 8, textDecoration: 'none', display: 'inline-block' }}>
                          {t(ctx.kind === 'bug' ? 'review_kind_bug' : 'review_kind_improvement')}
                        </span>
                      ) : null}
                      {it.title}
                    </div>
                    {it.body ? (
                      <div style={{ fontSize: 12, color: 'var(--tx2)', whiteSpace: 'pre-wrap', lineHeight: 1.5, marginTop: 4 }}>{it.body}</div>
                    ) : null}
                  </>
                )}
                {state ? (
                  <div className="t-mono-sm" data-testid={`kaizen-state-${it.id}`} style={{ fontSize: 10, color: state === 'to_verify' || state === 'proposed' ? 'var(--rust)' : 'var(--tx3)', marginTop: 4 }}>
                    {t(STATE_KEY[state])}
                    {it.fixed_sha ? ` · ${it.fixed_sha.slice(0, 7)}` : ''}
                    {ctx ? ` · ${[ctx.page, ctx.build, ctx.pointed].filter(Boolean).join(' · ')}` : ''}
                  </div>
                ) : null}
                <KaizenScreenshots item={it} canEdit={canEdit(it) && view !== 'review'} onItem={replace} />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 8 }}>
                  {seenBefore && it.created_at > seenBefore && it.author_id !== me ? (
                    <span className="t-mono-sm" data-testid={`kaizen-new-${it.id}`} style={{ fontSize: 10, color: 'var(--bg1)', background: 'var(--ac)', padding: '1px 6px' }}>
                      {t('kaizen_new_badge')}
                    </span>
                  ) : null}
                  <span className="t-mono-sm" style={{ fontSize: 10, color: 'var(--tx3)' }}>
                    {fmtDate(it.created_at)} · {who(it.author_id)}
                  </span>
                  {it.work_ids.map((w) => (
                    <WorkRef key={w} id={w} className="t-mono-sm" style={{ fontSize: 10, color: 'var(--ac)' }} />
                  ))}
                  {done ? (
                    <span className="t-mono-sm" style={{ fontSize: 10, color: 'var(--sage)' }}>
                      {t('kaizen_done_fmt').replace('{date}', fmtDate(it.done_at!)).replace('{who}', who(it.done_by))}
                    </span>
                  ) : null}
                  <span style={{ flex: 1 }} />
                  {view === 'review' ? (
                    isAdmin ? (
                      <>
                        {sectionSelect(reviewPick[it.id] ?? it.suggested_section ?? 'creation', (s) => setReviewPick((p) => ({ ...p, [it.id]: s })), t('kaizen_section_label'))}
                        <button type="button" className="btn sm" disabled={busy} onClick={() => void confirm([it])}>{t('kaizen_review_confirm')}</button>
                      </>
                    ) : (
                      <span className="t-mono-sm" style={{ fontSize: 10 }}>{t(SECTION_KEY[it.suggested_section ?? 'creation'])}</span>
                    )
                  ) : canEdit(it) && !editing ? (
                    <>
                      {isAdmin && state === 'proposed' ? (
                        <button type="button" className="btn primary sm" data-testid={`kaizen-approve-${it.id}`} onClick={() => void review(it, 'approve')}>{t('kaizen_approve')}</button>
                      ) : null}
                      {isAdmin && state === 'to_verify' ? (
                        <>
                          {ctx?.page ? <a className="btn ghost sm" href={ctx.page} target="_blank" rel="noreferrer">{t('kaizen_open_page')}</a> : null}
                          <button type="button" className="btn primary sm" data-testid={`kaizen-verify-${it.id}`} onClick={() => void review(it, 'verify')}>{t('kaizen_verify')}</button>
                        </>
                      ) : null}
                      {sectionSelect(it.section ?? 'creation', (s) => void move(it, s), t('kaizen_move_aria'))}
                      <button type="button" className="btn ghost sm" onClick={() => { setEditingId(it.id); setDraft({ title: it.title, body: it.body ?? '' }) }}>
                        {t('kaizen_edit')}
                      </button>
                      {/* App: the database refuses a team member ticking an unapproved report or reopening a confirmed one. */}
                      {isAdmin || (state !== 'proposed' && state !== 'confirmed') ? (
                        <button type="button" className="btn sm" onClick={() => void toggleDone(it)} data-testid={`kaizen-done-${it.id}`}>
                          {it.done_at ? t('kaizen_reopen') : t('kaizen_mark_done')}
                        </button>
                      ) : null}
                    </>
                  ) : null}
                </div>
              </article>
            )
          })
        )}
      </div>
    </div>
  )
}
