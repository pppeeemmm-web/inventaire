'use client'

// R2 « Aujourd'hui » v1 — light view of the day (docs/archive/design/2026-11-17/PhoneToday.notes.md).
// Phone navigation (docs/archive/design/2026-11-18/PhoneNav.notes.md, option A): this is THE day screen on the
// phone — today or any other day; the phone Journal day page opens here. ☰ opens the menu sheet over
// the page (the Bureau rows and the account moved there), Écrire writes on the day shown.
// Streaming (Speed first, rule 2): `TodayFrame` (header, bar) is in the first HTML; each section below
// is its own component, filled by app/hub/today/page.tsx as its query finishes (Suspense).
import { ReviewMark, reviewCardStyle } from '@/components/journal/ReviewMark'
import { LookupChips } from '@/components/journal/LookupChips'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useEffect, useState, useTransition, type CSSProperties, type ReactNode, type SyntheticEvent } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useMediaQuery } from '@/lib/useMediaQuery'
import { atelierTabHref } from '@/lib/atelier/tab-routes'
import { PhoneMenuButton } from '@/components/shared/PhoneMenu'
import type { FieldPulseMetric, FieldPulseMetricKey } from '@/app/atelier/field-inbox/data'
import type { SeeAgainSlots, SeeAgainWork } from '@/app/atelier/see-again/actions'
import {
  rateJournalLink,
  getJournalDayFolds,
  type JournalDayChange,
  type JournalDayCreation,
  type JournalDayEntry,
  type JournalDayVoice,
} from '@/app/atelier/(portal)/journal/entry-actions'
import type { InspirationPhoto } from '@/lib/inspiration-photo'
import { toast } from '@/lib/ui/toast'
import { bumpTabUse } from '@/app/atelier/tab-use-actions'
import { imageUrl, thumbUrl } from '@/lib/data'
import { RatingDots, ratingErrorKey } from '@/components/shared/RatingDots'
import { useI18n } from '@/lib/i18n/context'
import { useOnTopLinks, workHref } from '@/components/atelier/on-top/OpenOnTopProvider'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import { versionFieldLabel } from '@/lib/oeuvre-version-fields'
import { PhoneInputBar } from '@/components/shared/PhoneInputBar'
import { CaptureQueueFlusher, OutboxBar } from '@/components/journal/CaptureQueue'
import { SeeAgainCard } from '@/components/atelier/SeeAgainCard'
import { WorkChip as WorkPreviewChip } from '@/components/atelier/WorkChip'
import { IdeaGlimpseLine } from '@/components/atelier/IdeaRef'
import { SuggestionPreview } from '@/components/journal/SuggestionPreview'
import { isNothingHeard, isWaitingTranscript } from '@/lib/journal/nothing-heard'
import { CorrectedOriginal } from '@/components/atelier/journal/CorrectedOriginal'
import { InspirationText } from '@/components/atelier/journal/InspirationText'
import { ImageLoupe } from '@/components/atelier/ImageLoupe'
import type { DictKey } from '@/lib/i18n/dictionary'
import { AuthorBadges } from '@/components/shared/AuthorBadge'
import { LinkedText } from '@/components/journal/LinkedText'
import { FoldText, ScanHead } from '@/components/journal/EntryFold'
import { ReminderChip } from '@/components/atelier/todo/ReminderPanel'
import { TEST_CARD_STYLE, TestBadge } from '@/components/journal/TestSwitch'
import { testLabelOf } from '@/lib/journal/labels'

const VoiceNoteSheet = dynamic(
  () => import('@/components/shared/VoiceNoteSheet').then((m) => m.VoiceNoteSheet),
  { ssr: false },
)
/** Pem's « #équipe » voice card (TODO 24): its own chunk, so the phone page stays light. */
const TeamVoiceCard = dynamic(() => import('@/components/hub/TeamVoiceCard'), { ssr: false })
/** Entry / session tools (Relier, hide, Modifier la séance): their own chunk, loaded on tap. */
const DayEntryTools = dynamic(() => import('@/components/hub/DayTools').then((m) => m.DayEntryTools), { ssr: false })
const DaySessionEdit = dynamic(() => import('@/components/hub/DayTools').then((m) => m.DaySessionEdit), { ssr: false })

export type TodayWork = { id: number; title: string | null; thumb: string | null }
/** A session item with no work yet (no catalogue record): shown by its title hint, not a link. */
export type TodayPendingItem = { key: string; title: string | null }

const METRIC_LABELS: Record<FieldPulseMetricKey, DictKey> = {
  past_due: 'field_pulse_metric_past_due',
  today: 'field_pulse_metric_today',
  pending_review: 'field_pulse_metric_pending_review',
  inbox: 'field_pulse_metric_inbox',
}

/** YYYY-MM-DD ± n days (calendar arithmetic at noon UTC: no DST edge). */
function shiftDay(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const iconLink: CSSProperties = { minWidth: 44, minHeight: 44, display: 'grid', placeItems: 'center', color: 'var(--tx)', textDecoration: 'none', fontSize: 20, flex: 'none' }

const section: CSSProperties = { padding: '14px 16px', borderTop: '1px solid var(--bd)' }
const heading: CSSProperties = { fontSize: 12, letterSpacing: '0.04em', color: 'var(--tx3)', margin: '0 0 8px' }
const muted: CSSProperties = { fontSize: 13, color: 'var(--tx3)', margin: 0 }

function Thumb({ file, size }: { file: string | null; size: number }) {
  const src = thumbUrl(file)
  const box: CSSProperties = { width: size, height: size, borderRadius: 6, objectFit: 'cover', background: 'var(--bg2)', flex: 'none' }
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" width={size} height={size} loading="lazy" style={box} /> : <span style={{ ...box, display: 'inline-block' }} />
}

/** R4: thumbnail + `#id` + title; hold = the picture with its caption. */
function WorkChip({ work }: { work: SeeAgainWork | TodayWork }) {
  const file = 'image' in work ? work.image : work.thumb
  return <WorkPreviewChip id={work.id} href={workHref(work.id)} title={work.title ?? null} image={file ?? null} style={{ fontSize: 14 }} />
}

/** `stream`: the Journal stream (components/journal/JournalPhone.tsx) brings its own header; the frame keeps the record bar. */
export function TodayFrame({ day, today, children, stream = false }: { day: string; today: string; children: ReactNode; stream?: boolean }) {
  const { t, lang } = useI18n()
  const router = useRouter()
  const pathname = usePathname() || '/hub'
  const narrow = useMediaQuery('(max-width: 767px)')
  const [mounted, setMounted] = useState(false)
  const [voiceOpen, setVoiceOpen] = useState(false)
  /** « Importer un enregistrement » (Voice Memos): the voice sheet opens on this file. */
  const [importFile, setImportFile] = useState<File | null>(null)
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'

  useEffect(() => {
    setMounted(true)
    // The voice sheet's code, fetched in the background so the tap never waits on it.
    void import('@/components/shared/VoiceNoteSheet')
  }, [])
  // Usage count per tab (MasterPlan §5.7): the phone /hub counts as « journal », once per opening, after the
  // first sections (2 s); never awaited, a failure is only logged.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void bumpTabUse('journal')
        .then((r) => { if ('error' in r) console.warn('[tab use]', r.error) })
        .catch((e: unknown) => console.warn('[tab use]', e))
    }, 2000)
    return () => window.clearTimeout(timer)
  }, [])
  // Phone page: a desktop-wide window goes on to Overview (as the old /hub launcher did).
  useEffect(() => {
    if (mounted && !narrow) router.replace(atelierTabHref('overview'))
  }, [mounted, narrow, router])

  // Short form so the one header row (☰ · date · ‹ › · 📅) fits at 360 px. This year: « Mar. 17 nov. »;
  // another year: « 23/09/2024 », a size smaller.
  const sameYear = day.slice(0, 4) === today.slice(0, 4)
  const date = new Date(`${day}T12:00:00Z`)
    .toLocaleDateString(
      locale,
      sameYear
        ? { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }
        : { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' },
    )
    .replace(/^./, (c) => c.toUpperCase())
  // ‹ › step a day (`?day=` on this same route); today has no query and no « next ».
  const dayHref = (d: string) => (d >= today ? pathname : `${pathname}?day=${d}`)
  const isToday = day >= today

  return (
    <div data-testid="hub-today-root" style={{ minHeight: '100dvh', background: 'var(--bg0)', color: 'var(--tx)', overflowX: stream ? 'clip' : 'hidden', paddingBottom: stream ? 'max(104px, calc(100px + env(safe-area-inset-bottom)), calc(var(--pem-phone-bar-h) + 32px))' : 'max(80px, calc(76px + env(safe-area-inset-bottom)), calc(var(--pem-phone-bar-h) + 8px))' }}>
      {/* One header row: ☰ · date · ‹ › · 📅 (the signed-in badge is off on the phone: the account is in the menu). */}
      {stream ? null : <header data-testid="hub-today-header" style={{ display: 'flex', alignItems: 'center', gap: 2, padding: '12px 8px 4px 8px' }}>
        <PhoneMenuButton />
        <h1 data-testid="hub-today-date" data-day={day} style={{ fontSize: sameYear ? 22 : 18, margin: '0 4px', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{date}</h1>
        <Link href={dayHref(shiftDay(day, -1))} aria-label={t('today_prev_day')} data-testid="hub-today-prev" style={iconLink}>‹</Link>
        {isToday ? (
          <span aria-hidden="true" data-testid="hub-today-next" style={{ ...iconLink, color: 'var(--tx3)', opacity: 0.4 }}>›</span>
        ) : (
          <Link href={dayHref(shiftDay(day, 1))} aria-label={t('today_next_day')} data-testid="hub-today-next" style={iconLink}>›</Link>
        )}
        <Link href="/atelier/journal?days=1" aria-label={t('today_days')} style={{ ...iconLink, fontSize: 18 }}>📅</Link>
      </header>}

      {/* The outbox (PhoneOutbox.md): what waits on the phone, « Envoyer », the hold switch (the stream mounts its own). */}
      {stream ? null : <div style={{ padding: '0 12px' }}><OutboxBar onSent={() => router.refresh()} /></div>}
      {children}

      {/* Captures kept on the phone with no network are sent from here too (the stream mounts its own). */}
      {stream ? null : <CaptureQueueFlusher onSent={() => router.refresh()} />}
      <PhoneInputBar onVoice={() => { setImportFile(null); setVoiceOpen(true) }} onImportAudio={(f) => { setImportFile(f); setVoiceOpen(true) }} workHref="/atelier/session/new" writeDay={day} stream={stream} />

      {voiceOpen ? <VoiceNoteSheet open={voiceOpen} importFile={importFile} onClose={() => { setVoiceOpen(false); setImportFile(null) }} onSaved={() => { if (navigator.onLine !== false) router.refresh() }} oeuvreOptions={[]} /> : null}
    </div>
  )
}

/** Grey bars while a section's query runs (fixed heights: nothing jumps when it arrives). */
export function TodaySkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <div aria-hidden="true" style={{ ...section, display: 'grid', gap: 8 }}>
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} style={{ display: 'block', height: i === 0 ? 12 : 44, width: i === 0 ? '40%' : '100%', borderRadius: 6, background: 'var(--bg2)' }} />
      ))}
    </div>
  )
}

export function TodayLoadError() {
  const { t } = useI18n()
  return <p style={{ ...muted, padding: '0 16px 12px', color: 'var(--rust)' }}>{t('today_load_error')}</p>
}

export function TodaySummary({ entries, works, voices, moments = 0, photos = 0 }: { entries: number; works: number; voices: number; moments?: number; photos?: number }) {
  const { t } = useI18n()
  const part = (n: number, one: DictKey, many: DictKey) => (n === 1 ? t(one) : t(many).replace('{n}', String(n)))
  const summary = [
    part(entries, 'today_sum_entry_one', 'today_sum_entries'),
    part(works, 'today_sum_work_one', 'today_sum_works'),
    part(voices, 'today_sum_note_one', 'today_sum_notes'),
    ...(moments > 0 ? [part(moments, 'today_sum_moment_one', 'today_sum_moments')] : []),
    // Inspiration photos: named only when the day has some (the Journal's day list counts them too).
    ...(photos > 0 ? [part(photos, 'today_sum_photo_one', 'today_sum_photos')] : []),
  ].join(' · ')
  return <p data-testid="hub-today-summary" style={{ ...muted, padding: '0 16px 8px' }}>{summary}</p>
}

/** Pulse line: the Fil count first (R1 step 6; admin only, `fil` null otherwise), then the field inbox. */
export function TodayPulse({ metrics, fil = null }: { metrics: FieldPulseMetric[]; fil?: number | null }) {
  const { t } = useI18n()
  return (
    <nav data-testid="hub-field-pulse" style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', padding: '0 16px 12px', fontSize: 13 }}>
      {fil != null ? (
        <Link href="/hub/fil" data-testid="hub-pulse-fil" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none', color: fil === 0 ? 'var(--tx3)' : 'var(--tx)' }}>
          <b>{fil}</b>
          {t('fil_title')}
        </Link>
      ) : null}
      {metrics.map((m) => (
        <Link key={m.key} href={m.href} style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 4, textDecoration: 'none', color: m.count === 0 ? 'var(--tx3)' : m.tone === 'urgent' ? 'var(--rust)' : 'var(--tx)' }}>
          <b>{m.count}</b>
          {t(METRIC_LABELS[m.key])}
        </Link>
      ))}
    </nav>
  )
}

export function TodaySeeAgain({ seeAgain }: { seeAgain: SeeAgainSlots }) {
  const has = !!(seeAgain.then || seeAgain.alone || seeAgain.close)
  // Same card and actions as the Journal (Ouvrir, Plus tard, Écrire à ce sujet, Lier, Sans rapport), one slot at a time.
  // Pem's voice card for the team sits above it (renders nothing when there is none).
  return (
    <>
      <TeamVoiceCard />
      {has ? (
        <div data-testid="hub-today-see-again" style={{ padding: '10px 12px', borderTop: '1px solid var(--bd)' }}>
          <SeeAgainCard context="today" initialSlots={seeAgain} oneAtATime />
        </div>
      ) : null}
    </>
  )
}

export function TodayWorks({ works, pending = [], isToday = true }: { works: TodayWork[]; pending?: TodayPendingItem[]; isToday?: boolean }) {
  const { t } = useI18n()
  return (
    <section data-testid="hub-today-works" style={section}>
      <h2 style={heading}>{t('today_works')}</h2>
      {works.length || pending.length ? (
        <div style={{ display: 'grid', gap: 6 }}>
          {works.map((w) => <WorkChip key={w.id} work={w} />)}
          {pending.map((p, i) => (
            <div key={p.key} data-testid="hub-today-work-pending" style={{ fontSize: 14, lineHeight: 1.4, minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, overflowWrap: 'anywhere' }}>
              <span>{p.title || `${t('session_painting_label')} ${works.length + i + 1}`}</span>
              <span style={{ ...muted, fontSize: 12 }}>{t('today_work_no_record')}</span>
            </div>
          ))}
        </div>
      ) : (
        <p style={muted}>{t(isToday ? 'today_works_empty' : 'today_works_empty_day')}</p>
      )}
    </section>
  )
}

/** Another day, folded: works whose photo file name carries that date — the day it was photographed, not made. */
export function TodayPhotographed({ works, more }: { works: TodayWork[]; more: number }) {
  const { t } = useI18n()
  return (
    <details className="pem-fold" data-testid="hub-today-photographed" style={section}>
      <summary style={{ minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14, color: 'var(--tx2)' }}>
        {t('today_photographed')} <span style={{ color: 'var(--tx3)' }}>({works.length + more})</span>
      </summary>
      <p style={{ ...muted, fontSize: 12, marginBottom: 8 }}>{t('today_photographed_hint')}</p>
      <div style={{ display: 'grid', gap: 6 }}>{works.map((w) => <WorkChip key={w.id} work={w} />)}</div>
      {more > 0 ? <p style={{ ...muted, marginTop: 6 }}>{t('today_photographed_more').replace('{n}', String(more))}</p> : null}
    </details>
  )
}

type DayItem =
  | { at: string; entry: JournalDayEntry; voice?: undefined; photo?: undefined }
  | { at: string; voice: JournalDayVoice; entry?: undefined; photo?: undefined }
  | { at: string; photo: InspirationPhoto; entry?: undefined; voice?: undefined }

/** The day's writings, voice notes (before their PC transcript) and inspiration photos, by time — the
 *  Journal day page's content in this screen's look. « ⋯ » opens that item's tools (DayTools chunk). */
export function TodayEntries({
  entries,
  voices = [],
  photos = [],
  isToday = true,
  isAdmin = false,
  done = [],
}: {
  entries: JournalDayEntry[]
  /** « ✓ Fait » — « À faire » reminders ticked that day (2026-11-30). */
  done?: Array<{ key: string; at: string; text: string }>
  voices?: JournalDayVoice[]
  photos?: InspirationPhoto[]
  isToday?: boolean
  isAdmin?: boolean
}) {
  const { t, lang } = useI18n()
  const onTopLinks = useOnTopLinks()
  const router = useRouter()
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const time = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })
  const addedDay = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'Europe/Paris' })
  const [toolsOpen, setToolsOpen] = useState<string | null>(null)
  // The ⏰ chip opens the line's tools with its reminder panel already open (one tap).
  const [reminderKey, setReminderKey] = useState<string | null>(null)
  const items: DayItem[] = [
    ...entries.map((e) => ({ at: e.created_at, entry: e })),
    ...voices.filter((v) => !v.hasEntry).map((v) => ({ at: v.created_at, voice: v })),
    ...photos.filter((p) => !p.hidden).map((p) => ({ at: p.created_at, photo: p })),
  ].sort((a, b) => a.at.localeCompare(b.at))
  const meta: CSSProperties = { fontSize: 12, color: 'var(--tx3)', display: 'flex', alignItems: 'center', gap: 4, minHeight: 20 }
  const more = (key: string) => (
    <button
      type="button"
      aria-label={t('pn_entry_tools')}
      aria-expanded={toolsOpen === key}
      data-testid={`hub-today-entry-tools-${key}`}
      onClick={() => { setReminderKey(null); setToolsOpen((k) => (k === key ? null : key)) }}
      style={{ minWidth: 44, minHeight: 44, margin: '-12px -8px -12px auto', background: 'none', border: 0, color: 'var(--tx3)', fontSize: 18, cursor: 'pointer' }}
    >
      ⋯
    </button>
  )
  const audio = (key: string | null) =>
    key ? <audio controls preload="none" src={imageUrl(key) ?? undefined} style={{ display: 'block', width: '100%', margin: '4px 0' }} /> : null

  return (
    <section data-testid="hub-today-entries" style={section}>
      <h2 style={heading}>{t('today_entries')}</h2>
      {items.length ? (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 12 }}>
          {items.map((it) => {
            if (it.photo) {
              const p = it.photo
              return (
                <li key={`p-${p.id}`} data-testid={`hub-today-photo-${p.id}`} style={{ fontSize: 14, lineHeight: 1.45, overflowWrap: 'anywhere', ...reviewCardStyle(p.review) }}>
                  <span style={meta}>
                    <ReviewMark review={p.review} /> {time(p.created_at)} · {p.author} · ✦ {t('pn_inspiration')}
                    {/* Added later to a past day: say when (as the desk Journal does), the clock time alone would mislead. */}
                    {calendarDayInParisFromIso(p.created_at) !== p.day ? (
                      <span data-testid={`hub-today-photo-added-${p.id}`}> · {t('jd_added_on').replace('{day}', addedDay(p.created_at))}</span>
                    ) : null}
                  </span>
                  {/* Hold = the picture large, as on the desk Journal (same piece, Pem 2026-11-21); a tap still opens it in a tab. */}
                  <ImageLoupe file={p.image_key} alt={p.caption ?? ''} caption={p.caption?.trim() || undefined} style={{ display: 'inline-block', maxWidth: '100%', marginTop: 4 }}>
                    <a href={imageUrl(p.image_key) ?? undefined} target="_blank" rel="noreferrer" style={{ display: 'block' }}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- R2 AVIF thumb, like the Journal */}
                      <img src={thumbUrl(p.image_key) ?? undefined} alt={p.caption ?? ''} loading="lazy" style={{ display: 'block', maxWidth: '100%', maxHeight: 260, objectFit: 'contain', borderRadius: 6, background: 'var(--bg2)' }} />
                    </a>
                  </ImageLoupe>
                  {/* The page is server-rendered: after a save, ask it again so the picture's alt, the loupe and a later « back » show the new text. */}
                  <InspirationText id={p.id} caption={p.caption} canEdit={isAdmin} render={(text) => <LinkedText text={text} />} onSaved={() => router.refresh()} />
                  {p.works?.length || p.concepts?.length || p.people?.length || p.lookups?.length || p.oeuvre_id != null || p.conceptTitle ? (
                    <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                      {p.works?.length
                        ? p.works.map((w) => <WorkPreviewChip key={`w-${w.id}`} id={w.id} href={workHref(w.id)} size="chip" />)
                        : p.oeuvre_id != null
                          ? <WorkPreviewChip id={p.oeuvre_id} href={workHref(p.oeuvre_id)} size="chip" />
                          : null}
                      {p.concepts?.length
                        ? p.concepts.map((c) => (
                            <Link key={`c-${c.id}`} href={`/atelier/concepts?concept=${c.id}`} style={{ color: 'var(--ac)', fontSize: 12 }}>
                              ✦ {c.title ?? '—'}
                            </Link>
                          ))
                        : p.concept_id ? (
                            <Link href={`/atelier/concepts?concept=${p.concept_id}`} style={{ color: 'var(--ac)', fontSize: 12 }}>
                              ✦ {p.conceptTitle ?? '—'}
                            </Link>
                          ) : null}
                      {(p.people ?? []).map((q) => (
                        <Link key={`q-${q.id}`} {...onTopLinks.contact(q.id)} style={{ color: 'var(--ac)', fontSize: 12 }}>
                          @ {q.name}
                        </Link>
                      ))}
                      <LookupChips lookups={p.lookups} />
                    </div>
                  ) : null}
                </li>
              )
            }
            if (it.voice) {
              const v = it.voice
              const key = `v-${v.id}`
              return (
                <li key={key} data-testid={`hub-today-voice-${v.id}`} style={{ fontSize: 14, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
                  <span style={meta}>
                    {time(v.created_at)} · {v.author} · {t('today_voice_note')}
                    {v.duration_ms != null ? ` · ${Math.round(v.duration_ms / 1000)} s` : ''}
                    {more(key)}
                  </span>
                  {v.subject?.trim() ? <b style={{ display: 'block' }}><LinkedText line text={v.subject} /></b> : null}
                  {audio(v.audioKey)}
                  {v.transcript?.trim() ? <LinkedText text={v.transcript} /> : null}
                  {v.oeuvre_id != null ? (
                    <div style={{ marginTop: 4 }}>
                      <WorkPreviewChip id={v.oeuvre_id} href={workHref(v.oeuvre_id)} size="chip" />
                    </div>
                  ) : null}
                  {toolsOpen === key ? <DayEntryTools voice={v} isAdmin={isAdmin} /> : null}
                </li>
              )
            }
            const e = it.entry
            const key = `e-${e.id}`
            // Everyone can stamp or un-stamp (TestStamp.md step 2): an entry shown has its tools.
            const hasTools = isAdmin || !e.hidden || !!(e.voiceNoteId && e.voiceLinks)
            const stamped = !!testLabelOf(e.labels)
            return (
              <li key={key} data-testid={`hub-today-entry-${e.id}`} data-test-stamp={stamped ? '1' : undefined} style={{ fontSize: 14, lineHeight: 1.45, overflowWrap: 'anywhere', opacity: e.hidden ? 0.5 : 1, ...reviewCardStyle(e.review), ...(stamped ? { ...TEST_CARD_STYLE, border: '1px dashed var(--bd2)', borderRadius: 8, padding: '4px 8px' } : {}) }}>
                <span style={meta}>
                  {stamped ? <><TestBadge testId={`hub-today-entry-test-${e.id}`} />{' '}</> : null}
                  <ReviewMark review={e.review} /> {time(e.created_at)}
                  {' · '}
                  {e.author}
                  {e.voiceNoteId ? <>{' · '}{t('today_voice_note')}</> : null}
                  {e.hidden ? <>{' · '}{t('je_hidden_label')}</> : null}
                  {hasTools ? more(key) : null}
                </span>
                {e.voiceLinks?.subject?.trim() ? <b style={{ display: 'block' }}><LinkedText line text={e.voiceLinks.subject} /></b> : null}
                {audio(e.audioKey)}
                {e.scanDoc ? <ScanHead doc={e.scanDoc} testId={`hub-today-scan-${e.id}`} /> : null}
                {isNothingHeard(e) ? <span style={{ color: 'var(--tx3)' }}>{t('js_nothing_heard')}</span> : isWaitingTranscript(e) ? <span style={{ color: 'var(--tx3)' }}>{t('js_waiting')}</span> : <FoldText text={e.body} scan={!!e.scanDoc} testId={`hub-today-text-${e.id}`} style={{ margin: 0, overflowWrap: 'anywhere' }} />}
                <CorrectedOriginal original={e.original} />
                {e.lookups?.length ? (
                  <div style={{ marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    <LookupChips lookups={e.lookups} />
                  </div>
                ) : null}
                {e.reminder ? <ReminderChip r={e.reminder} onOpen={() => { setReminderKey(key); setToolsOpen(key) }} /> : null}
                {e.voiceLinks?.oeuvre_id != null ? (
                  <div style={{ marginTop: 4 }}>
                    <WorkPreviewChip id={e.voiceLinks.oeuvre_id} href={workHref(e.voiceLinks.oeuvre_id)} size="chip" />
                  </div>
                ) : null}
                {toolsOpen === key ? <DayEntryTools key={reminderKey === key ? 'r' : 't'} entry={e} isAdmin={isAdmin} reminderOpen={reminderKey === key} /> : null}
              </li>
            )
          })}
        </ul>
      ) : !done.length ? (
        <p style={muted}>{t(isToday ? 'today_entries_empty' : 'today_entries_empty_day')}</p>
      ) : null}
      {done.length ? (
        <ul data-testid="hub-today-todo-done" style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 6 }}>
          {done.map((x) => (
            <li key={x.key} style={{ fontSize: 14, lineHeight: 1.45, overflowWrap: 'anywhere', color: 'var(--tx2)' }}>
              <span style={meta}>{time(x.at)} · {t('todo_done_line')}</span>
              <LinkedText line text={x.text} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

/** The day's field session: its note for everyone, « Modifier la séance » for an admin. */
export function TodaySession({ sessionId, day, notes, isAdmin }: { sessionId: string; day: string; notes: string | null; isAdmin: boolean }) {
  const { t } = useI18n()
  const [editing, setEditing] = useState(false)
  if (!notes?.trim() && !isAdmin) return null
  return (
    <section data-testid="hub-today-session" style={section}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <h2 style={{ ...heading, margin: 0, flex: 1 }}>{t('pn_session_notes')}</h2>
        {isAdmin && !editing ? (
          <button type="button" className="btn ghost sm" data-testid="hub-today-session-edit" onClick={() => setEditing(true)} style={{ minHeight: 44 }}>
            {t('pn_session_edit')}
          </button>
        ) : null}
      </div>
      {editing ? (
        <DaySessionEdit sessionId={sessionId} day={day} notes={notes ?? ''} onDone={() => setEditing(false)} />
      ) : notes?.trim() ? (
        <p style={{ margin: '6px 0 0', fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{notes}</p>
      ) : null}
    </section>
  )
}

type Suggestion = JournalDayEntry['proposals'][number]

/** ✦ AI link suggestions of the day: thumbnail + `#id` + title; under the chip, Pem's 0–5 rating (admin) = the Journal's `rateJournalLink`. */
export function TodaySuggestions({ rows, canDecide }: { rows: Suggestion[]; canDecide: boolean }) {
  const { t } = useI18n()
  const onTopLinks = useOnTopLinks()
  const [done, setDone] = useState<Set<number>>(() => new Set())
  const [pending, startTransition] = useTransition()
  const open = rows.filter((r) => !done.has(r.linkId))
  if (!open.length) return null

  function rate(linkId: number, n: number) {
    startTransition(async () => {
      const res = await rateJournalLink(linkId, n)
      if ('error' in res) {
        const k = ratingErrorKey(res.error)
        toast.error(k ? t(k) : t('rating_err_other').replace('{msg}', res.error))
        return
      }
      setDone((prev) => new Set(prev).add(linkId))
    })
  }

  return (
    <section data-testid="hub-today-suggestions" style={section}>
      <h2 style={heading}>{t('je_ai_proposals')}</h2>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {open.map((p) => (
          <li key={p.linkId} data-testid={`hub-today-suggestion-${p.linkId}`} style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {p.workId != null ? (
              <div style={{ flex: 1, minWidth: 0 }}>
                <WorkPreviewChip id={p.workId} href={workHref(p.workId)} title={p.title ?? null} image={p.thumb ?? null} sub="✦" style={{ fontSize: 14 }} />
              </div>
            ) : p.contactId != null ? (
              // A person the PC found by name (Kaizen #69): their card.
              <SuggestionPreview target={{ contactId: p.contactId }} disabled={!canDecide} style={{ flex: 1 }}>
                <Link
                  {...onTopLinks.contact(p.contactId)}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, flex: 1, minWidth: 0, color: 'var(--tx)', textDecoration: 'none' }}
                >
                  <span style={{ fontSize: 14, lineHeight: 1.3, minWidth: 0, overflowWrap: 'anywhere' }}>
                    <span style={{ color: 'var(--tx3)' }}>✦ @</span>
                    {p.title || t('wr_untitled')}
                  </span>
                </Link>
              </SuggestionPreview>
            ) : (
              <SuggestionPreview target={{ conceptId: p.conceptId }} disabled={!canDecide} style={{ flex: 1 }}>
              <Link
                href={p.conceptId ? `/atelier/concepts?concept=${p.conceptId}` : '/atelier/concepts'}
                style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, flex: 1, minWidth: 0, color: 'var(--tx)', textDecoration: 'none' }}
              >
                <Thumb file={p.thumb} size={44} />
                <span style={{ fontSize: 14, lineHeight: 1.3, minWidth: 0, overflowWrap: 'anywhere' }}>
                  <span style={{ color: 'var(--tx3)' }}>✦ {t('today_suggestion_idea')}</span>
                  {' · '}
                  {p.title || t('wr_untitled')}
                  {/* What the idea is about, so the guess can be judged on the phone too (#68, principle 10). */}
                  <IdeaGlimpseLine glimpse={p.glimpse} testId={`hub-today-suggestion-glimpse-${p.linkId}`} />
                </span>
              </Link>
              </SuggestionPreview>
            )}
            </div>
            {canDecide ? (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <RatingDots key={`hub-today-rate-${p.linkId}`} testId={`hub-today-rate-${p.linkId}`} disabled={pending} onRate={(n) => rate(p.linkId, n)} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}

type Folds = { changes: JournalDayChange[]; creation: JournalDayCreation[] }

/** Two folds, closed; the day's work changes and Création items are read when either opens (once). */
export function TodayFolds({ day, showChanges }: { day: string; showChanges: boolean }) {
  const { t, lang } = useI18n()
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const time = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })
  const [data, setData] = useState<Folds | 'loading' | 'error' | null>(null)

  function load() {
    if (data !== null && data !== 'error') return
    setData('loading')
    getJournalDayFolds(day)
      .then((res) => setData('error' in res ? 'error' : { changes: res.changes, creation: res.creation }))
      .catch(() => setData('error'))
  }
  const onToggle = (e: SyntheticEvent<HTMLDetailsElement>) => {
    if (e.currentTarget.open) load()
  }

  const summary: CSSProperties = { minHeight: 44, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14, color: 'var(--tx2)' }
  const status = data === 'loading' ? <p style={muted}>{t('today_fold_loading')}</p> : data === 'error' ? <TodayLoadError /> : null
  const ready = data !== null && typeof data === 'object' ? data : null
  const count = (n: number | undefined) => (n == null ? null : <span style={{ color: 'var(--tx3)' }}>({n})</span>)

  return (
    <>
      {showChanges ? (
        <details className="pem-fold" data-testid="hub-today-fold-changes" style={section} onToggle={onToggle}>
          <summary style={summary}>
            {t('today_fold_changes')} {count(ready?.changes.length)}
          </summary>
          {status}
          {ready ? (
            ready.changes.length ? (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
                {ready.changes.map((c) => (
                  <li key={c.oeuvre_id} style={{ fontSize: 13, lineHeight: 1.45, overflowWrap: 'anywhere', display: 'flex', gap: 8, alignItems: 'center' }}>
                    <AuthorBadges authors={c.by} />
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <WorkPreviewChip id={c.oeuvre_id} href={workHref(c.oeuvre_id)} title={c.title ?? null} sub={c.fields.map((f) => versionFieldLabel(f, t)).join(', ')} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p style={muted}>{t('je_changes_empty')}</p>
            )
          ) : null}
        </details>
      ) : null}
      {/* « Création (Kaizen) » fold removed: Création moved to Idées (R1, Pem 2026-11-18). */}
    </>
  )
}
