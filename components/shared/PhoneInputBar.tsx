'use client'

// R2 → T-187 — the one sticky input bar on every phone screen, now the input dock (mock docs/design/2026-12-02/
// InputDock.mock.html, owner GO 03/12): six tiles of one family (components/shared/InputDock.tsx) — Écrire · Voix · Photo ·
// Document · Œuvre · Plus. A tap does the tile's first choice straight away; a tile with a little grip line on top opens a
// slide-up menu of its other choices when swiped up (the hold-and-slide is retired: Pem 02/12, « the hold did not work » —
// and a real tap on a menu row is what lets iOS open a file picker). « Tous les choix » (screen reader) opens the same menu.
// Écrire opens a writing sheet over the page, saved on the day shown (PhoneNav.notes.md, option A):
// `?write=1` (empty) or `?write=#1234` (a mention) on the URL, or the PHONE_WRITE_EVENT, open it too — except a
// `?write=1` the page was opened with from outside (the Back Tap Shortcut), which opens the capture box below.
// Double tap on an empty part of any phone screen, or `?capture=1` (the Back Tap Shortcut): the capture box with
// three forks — note · voix · document — nothing chosen when it opens (docs/archive/design/2026-11-29/DoubleTapCapture.md).
//
// T-196 HOOK (not built): the same dock as a sheet from Back Tap / one gesture, from any app. The capture box (`fork`) is where
// that opens today; the dock's tiles and doors below are what it would show instead of its three forks.
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import type { DictKey } from '@/lib/i18n/dictionary'
import { PEM_Z_INDEX, useBottomChromeHeight } from '@/components/shared/BottomStack'
import { PhoneSheet } from '@/components/shared/phone/PhoneSheet'
import { DockTile } from '@/components/shared/InputDock'
import { armTestStamp } from '@/components/journal/TestSwitch'
import { INSPIRATION_SQL_LIVE } from '@/lib/inspiration-photo'
import { todayCalendarDayInParis } from '@/lib/session-calendar-day'
import { PHONE_WRITE_EVENT } from '@/lib/phone-write-event'
import { DOC_CAPTURE_HREF, setPendingCaptureFiles } from '@/lib/pending-capture-files'
import { usePhoneDoubleTap } from '@/hooks/usePhoneDoubleTap'

const DayWriteSheet = dynamic(() => import('@/components/shared/DayWriteSheet').then((m) => m.DayWriteSheet), { ssr: false })
const CaptureForkBox = dynamic(() => import('@/components/shared/CaptureForkBox').then((m) => m.CaptureForkBox), { ssr: false })

/**
 * The page was opened from outside on an address with `?write=1` — the Back Tap Shortcut, a home-screen link — and
 * not by the app's own « Écrire » (an in-app move): it opens the capture box, not the writing sheet (Pem 2026-11-29:
 * the double tap on the back kept opening « the usual writing card »). Read from the document's own first address,
 * so the phone Journal's redirect to the day screen keeps it; used once.
 */
let entryAskedToWrite: boolean | null = null
function takeEntryAskedToWrite(): boolean {
  if (entryAskedToWrite == null) {
    try {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
      entryAskedToWrite = !!nav && new URL(nav.name).searchParams.get('write') === '1'
    } catch {
      entryAskedToWrite = false
    }
  }
  const asked = entryAskedToWrite
  entryAskedToWrite = false
  return asked
}

const DOC_CHOICES = [
  { href: DOC_CAPTURE_HREF, icon: '📄', label: 'today_doc_document', sub: 'today_doc_document_sub' },
  { href: '/atelier/capture?mode=card', icon: '👤', label: 'today_doc_card', sub: 'today_doc_card_sub' },
  { href: '/atelier/scan', icon: '🔍', label: 'today_doc_qr', sub: 'today_doc_qr_sub' },
] as const

/** Photo → Inspiration (R1 / R2): Pem's goes straight on the day; a team member's waits for Pem (team_inputs.sql). */
const INSPIRATION_CHOICE = {
  href: '/atelier/capture?mode=inspiration',
  icon: '✦',
  label: 'insp_label',
  sub: 'insp_sub',
  testId: 'phone-doc-inspiration',
} as const

/** Today's session capture (Lightroom → Share). Callers pass it as `workHref` for admins only. */
const SESSION_CAPTURE_HREF = '/atelier/session/new'

// Œuvre: tap = Nouvelle, hold = Reprise · Session. Nouvelle / Reprise open the R3 phone recording screen (`WorkRecordPhone`) on that mode.
const WORK_CHOICES = [
  { href: '/atelier/works/new', icon: '✨', label: 'today_work_new', sub: 'today_work_new_sub', testId: 'phone-work-new' },
  { href: '/atelier/works/new?record=reprise', icon: '⟳', label: 'today_work_reprise', sub: 'today_work_reprise_sub', testId: 'phone-work-reprise' },
  { href: SESSION_CAPTURE_HREF, icon: '📷', label: 'today_work_session', sub: 'today_work_session_sub', testId: 'phone-work-session' },
] as const

type Choice = { href?: string; run?: () => void; /** Opens a file picker: iOS only allows that from a real tap, so a hold-and-release lands on the choice sheet instead. */ tap?: boolean; /** With `tap`: the file input the row is a real <label> for (no programmatic click). */ inputId?: string; icon: string; label: DictKey; sub?: DictKey; testId?: string; /** A switch row (the Test arm): shows « ✓ » when on. */ on?: boolean }

/** Bottom sheet of all of a button's choices (« Tous les choix »: the way in without a hold). */
function ChoiceSheet({ title, choices, onClose, testId }: { title: string; choices: readonly Choice[]; onClose: () => void; testId: string }) {
  const { t } = useI18n()
  const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, width: '100%', minHeight: 56, borderTop: '1px solid var(--bd)', color: 'var(--tx)', textDecoration: 'none', background: 'none', borderLeft: 0, borderRight: 0, borderBottom: 0, padding: 0, font: 'inherit', textAlign: 'left', cursor: 'pointer' }
  const inner = (c: Choice) => (
    <>
      <span aria-hidden="true" style={{ fontSize: 20, width: 24, textAlign: 'center', flexShrink: 0 }}>{c.icon}</span>
      <span style={{ minWidth: 0 }}>
        <span style={{ display: 'block', fontSize: 15 }}>{t(c.label)}{c.on ? ' ✓' : ''}</span>
        {c.sub ? <span style={{ display: 'block', fontSize: 12, color: 'var(--tx3)' }}>{t(c.sub)}</span> : null}
      </span>
    </>
  )
  return (
    <PhoneSheet title={title} onClose={onClose} testId={testId}>
        {choices.map((c) => c.inputId ? (
          <label key={c.label} htmlFor={c.inputId} data-testid={c.testId} style={row}>{inner(c)}</label>
        ) : c.href ? (
          <Link key={c.label} href={c.href} onClick={onClose} data-testid={c.testId} style={row}>{inner(c)}</Link>
        ) : (
          <button key={c.label} type="button" onClick={() => { onClose(); c.run?.() }} data-testid={c.testId} style={row}>{inner(c)}</button>
        ))}
    </PhoneSheet>
  )
}

const IMPORT_INPUT_ID = 'phone-voice-import-input-id'

/**
 * One tile of the bar: a tap = `choices[0]`; with more choices the tile shows a grip and a swipe up (or the hidden « Tous les
 * choix » button, for the screen reader and the keyboard) opens the slide-up menu through `onMore`.
 */
function PhoneTile({ icon, label, choices, onPick, onMore, testId, tone, expanded, on }: {
  icon: string; label: string; choices: readonly Choice[]; onPick: (c: Choice) => void; onMore: () => void; testId: string
  tone?: 'main'; expanded?: boolean; on?: boolean
}) {
  const { t } = useI18n()
  const more = choices.length > 1
  return (
    <div style={{ display: 'flex', minWidth: 0, flex: '1 1 0', position: 'relative' }}>
      <DockTile icon={icon} label={label} size="phone" tone={tone} testId={testId} grip={more} expanded={expanded} on={on} onClick={() => onPick(choices[0])} onSwipeUp={more ? onMore : undefined} />
      {more ? (
        <button type="button" onClick={onMore} data-testid={`${testId}-more`} style={{ position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', border: 0 }}>
          {t('bar_all_choices').replace('{label}', label)}
        </button>
      ) : null}
    </div>
  )
}

/** The input dock of the phone: ✍️ · 🎙️ · 📷 · 📄 · 🖼️ · ⋯ — same doors, one family of tiles, at the thumb. */
export function PhoneInputBar({ onVoice, onImportAudio, workHref, writeDay }: { onVoice: () => void; /** « Importer un enregistrement » (Voice Memos): the picked file opens the voice sheet on it. */ onImportAudio?: (file: File) => void; workHref: string; writeDay?: string }) {
  const { t } = useI18n()
  const router = useRouter()
  /** The « Tous les choix » sheet open, if any. */
  const [sheet, setSheet] = useState<'doc' | 'voice' | 'work' | 'plus' | null>(null)
  /** « Test » armed for the next entry (Plus): the next sheet that opens takes it once (`takeTestStamp`). */
  const [testArm, setTestArm] = useState(false)
  /** Écrire sheet: null = closed, else the text it starts with. */
  const [writing, setWriting] = useState<string | null>(null)
  /** The capture box (double tap / `?capture=1`): three forks, nothing chosen. */
  const [fork, setFork] = useState(false)
  const importRef = useRef<HTMLInputElement>(null)
  const docRef = useRef<HTMLInputElement>(null)
  // Its height (safe area included) → `--pem-phone-bar-h`: toasts, the selection bar and page padding sit above it.
  const barRef = useRef<HTMLElement>(null)
  useBottomChromeHeight(barRef, '--pem-phone-bar-h')
  // An armed Test never outlives the bar silently (the sheet that takes it has already done so when it mounted).
  useEffect(() => () => armTestStamp(false), [])

  useEffect(() => {
    const onWrite = (ev: Event) => setWriting(String((ev as CustomEvent<string>).detail ?? ''))
    window.addEventListener(PHONE_WRITE_EVENT, onWrite)
    const url = new URL(window.location.href)
    const w = url.searchParams.get('write')
    // On the Journal the phone goes on to the day screen, which opens the sheet (`?write=` is carried over).
    if (w && !url.pathname.startsWith('/atelier/journal')) {
      if (w === '1' && takeEntryAskedToWrite()) setFork(true)
      else setWriting(w === '1' ? '' : /^(#\d+ ?)+$/.test(`${w.trim()} `) ? w : '')
      url.searchParams.delete('write')
      window.history.replaceState(window.history.state, '', url.toString())
    }
    if (url.searchParams.get('capture') === '1') {
      setFork(true)
      url.searchParams.delete('capture')
      window.history.replaceState(window.history.state, '', url.toString())
    }
    // The sheet's code, fetched once the page is idle, so the tap never waits on it.
    const id = window.setTimeout(() => void import('@/components/shared/DayWriteSheet'), 1500)
    return () => {
      window.removeEventListener(PHONE_WRITE_EVENT, onWrite)
      window.clearTimeout(id)
    }
  }, [])
  usePhoneDoubleTap(() => setFork(true), !fork && writing == null && sheet == null)
  // Capture is admin-only: only the session-capture href gets the sheet; anyone else keeps the plain link.
  const workSheet = workHref === SESSION_CAPTURE_HREF

  /** Any tile's action disarms the local « Test » mark: the sheet it opens has taken the stamp. */
  const spent = () => setTestArm(false)
  const pick = (c: Choice) => {
    spent()
    // A work or the sessions page never takes the stamp: drop the module flag too, or a later note would carry « Test ».
    if ((WORK_CHOICES as readonly Choice[]).includes(c) || c.testId === 'phone-plus-seances') armTestStamp(false)
    return c.run ? c.run() : c.href ? router.push(c.href) : undefined
  }
  const photoChoices: readonly Choice[] = [INSPIRATION_CHOICE]
  const docChoices: readonly Choice[] = DOC_CHOICES
  const voiceChoices: readonly Choice[] = [
    { run: () => onVoice(), icon: '🎙️', label: 'dk_voice', testId: 'phone-voice-record' },
    ...(onImportAudio ? [{ run: () => importRef.current?.click(), icon: '🎧', label: 'vc_import', sub: 'vc_import_sub', testId: 'phone-voice-import', tap: true, inputId: IMPORT_INPUT_ID } as const] : []),
  ]
  const plusChoices: readonly Choice[] = [
    ...(onImportAudio ? [{ icon: '🎧', label: 'vc_import', sub: 'vc_import_sub', testId: 'phone-plus-import', inputId: IMPORT_INPUT_ID } as const] : []),
    { href: `/atelier/journal?seance=${todayCalendarDayInParis()}`, icon: '🗓️', label: 'dk_seances', sub: 'dk_seances_sub', testId: 'phone-plus-seances' },
    { run: () => { armTestStamp(!testArm); setTestArm(!testArm) }, icon: '🧪', label: 'dk_test_next', sub: 'dk_test_next_sub', testId: 'phone-plus-test', on: testArm },
  ]

  return (
    <>
      <nav
        ref={barRef}
        role="toolbar"
        aria-label={t('today_bar_aria')}
        data-testid="phone-input-bar"
        style={{
          position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: PEM_Z_INDEX.mobileActionBar,
          display: 'flex', gap: 4,
          paddingTop: 6,
          paddingLeft: 'max(6px, env(safe-area-inset-left, 0px))',
          paddingRight: 'max(6px, env(safe-area-inset-right, 0px))',
          paddingBottom: 'max(8px, env(safe-area-inset-bottom, 0px))',
          background: 'var(--bg1)', borderTop: `${testArm ? 2 : 1}px solid ${testArm ? 'var(--rust)' : 'var(--bd)'}`,
        }}
      >
        <div style={{ display: 'flex', minWidth: 0, flex: '1 1 0' }}>
          <DockTile icon="✍️" label={t('today_bar_write')} size="phone" tone="main" testId="phone-bar-write" expanded={writing != null} onClick={() => { spent(); setWriting('') }} />
        </div>
        <PhoneTile icon="🎙️" label={t('dk_voice')} choices={voiceChoices} onPick={pick} onMore={() => setSheet('voice')} testId="phone-bar-voice" />
        {INSPIRATION_SQL_LIVE ? <PhoneTile icon="📷" label={t('js_bar_photo')} choices={photoChoices} onPick={pick} onMore={() => setSheet('doc')} testId="phone-bar-photo" /> : null}
        <PhoneTile icon="📄" label={t('dk_document')} choices={docChoices} onPick={pick} onMore={() => setSheet('doc')} testId="phone-bar-doc" />
        {workSheet ? (
          <PhoneTile icon="🖼️" label={t('today_bar_work')} choices={WORK_CHOICES} onPick={pick} onMore={() => setSheet('work')} testId="phone-bar-work" />
        ) : (
          <div style={{ display: 'flex', minWidth: 0, flex: '1 1 0' }}>
            <DockTile icon="🖼️" label={t('today_bar_work')} size="phone" testId="phone-bar-work" href={workHref} />
          </div>
        )}
        <PhoneTile icon="⋯" label={t('dk_plus')} choices={[{ icon: '⋯', label: 'dk_plus' }]} onPick={() => setSheet('plus')} onMore={() => setSheet('plus')} testId="phone-bar-plus" on={testArm} />
      </nav>
      {/* Voice Memos import: one hidden picker, opened from Vocal's stack or its sheet (a tap, so Safari allows it). */}
      {onImportAudio ? (
        <input id={IMPORT_INPUT_ID} ref={importRef} type="file" accept="audio/*,audio/x-m4a,audio/mp4,.m4a" tabIndex={-1} style={{ position: 'fixed', width: 1, height: 1, opacity: 0, overflow: 'hidden', pointerEvents: 'none' }} data-testid="phone-voice-import-input" onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          setSheet(null)
          if (f) onImportAudio(f)
        }} />
      ) : null}

      {/* The capture box's 📄: the phone's own chooser (photo · library · file), then the document screen with the pictures. */}
      <input ref={docRef} type="file" accept="image/*" multiple hidden data-testid="fork-doc-input" onChange={(e) => {
        const files = Array.from(e.target.files ?? [])
        e.target.value = ''
        if (!files.length) return
        setPendingCaptureFiles(files)
        router.push(DOC_CAPTURE_HREF)
      }} />
      {fork ? (
        <CaptureForkBox
          onClose={() => setFork(false)}
          onWrite={() => { setFork(false); setWriting('') }}
          onVoice={() => { setFork(false); spent(); onVoice() }}
          onPhoto={INSPIRATION_SQL_LIVE ? () => { setFork(false); router.push(INSPIRATION_CHOICE.href) } : undefined}
          onDocument={() => { docRef.current?.click(); setFork(false) }}
        />
      ) : null}

      {sheet === 'doc' ? <ChoiceSheet title={t('dk_document')} choices={docChoices} onClose={() => setSheet(null)} testId="phone-doc-sheet" /> : null}
      {sheet === 'voice' ? <ChoiceSheet title={t('today_bar_voice')} choices={voiceChoices} onClose={() => setSheet(null)} testId="phone-voice-sheet" /> : null}
      {sheet === 'plus' ? <ChoiceSheet title={t('dk_plus')} choices={plusChoices} onClose={() => setSheet(null)} testId="phone-plus-sheet" /> : null}
      {sheet === 'work' ? <ChoiceSheet title={t('today_work_title')} choices={WORK_CHOICES} onClose={() => setSheet(null)} testId="phone-work-sheet" /> : null}
      {writing != null ? <DayWriteSheet day={writeDay ?? todayCalendarDayInParis()} initialText={writing} onClose={() => setWriting(null)} /> : null}
    </>
  )
}
