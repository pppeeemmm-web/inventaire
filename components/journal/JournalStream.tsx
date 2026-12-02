'use client'

// The Journal stream (design docs/archive/design/2026-11-22/JournalDesign.md, mockup Journal_Mockup.html).
// One list of days, newest first; inside a day, cards in the order they were noted. Each day opens with a
// sticky divider that is also its summary; tapping it folds the day. Older days load as the list is
// scrolled (`/api/journal/stream`). A time scale shrinks the list to one line per day (« Mois ») or one
// line per month (« Années »): two-finger pinch on the phone, a switch on the desk. Each card shows one
// main action — the thing it needs now — and the rest under « ⋯ » (§7 of the design).

import { linkErrorText } from '@/lib/journal/link-error-text'
import { useOnTopLinks, useOpenOnTop, workHref } from '@/components/atelier/on-top/OpenOnTopProvider'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type CSSProperties, type ReactNode } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { AuthorBadges } from '@/components/shared/AuthorBadge'
import { dismissToast, toast } from '@/lib/ui/toast'
import { formatDated, type Dated } from '@/lib/dated'
import DatedInput from '@/components/shared/DatedInput'
import { MAIN_ACTION_STYLE } from '@/lib/ui/main-action'
import StickyBar from '@/components/shared/StickyBar'
import { imageUrl, thumbUrl } from '@/lib/data'
import { ReviewMark, reviewCardStyle } from '@/components/journal/ReviewMark'
import { JournalDayMoments } from '@/components/atelier/journal/JournalDayMoments'
import { STREAMS, STREAM_COLOUR, keepStreamWho, keepStreamsOn, readStreamWho, readStreamsOn, streamItemKeyId, streamShown, streamsOf, streamsOfEntryKind, type Stream, type StreamItemKey, type StreamMarks } from '@/lib/journal/streams'
import { StreamEdge, type StreamEdgeEdit } from '@/components/journal/StreamEdge'
import { JournalDayScans } from '@/components/journal/JournalDayScans'
import { JournalDayReadings } from '@/components/journal/JournalDayReadings'
import { JournalDayResearch } from '@/components/journal/JournalDayResearch'
import { WorkRef } from '@/components/atelier/WorkRef'
import { IdeaRef, IdeaGlimpseLine } from '@/components/atelier/IdeaRef'
import { ImageLoupe } from '@/components/atelier/ImageLoupe'
import { CorrectedOriginal } from '@/components/atelier/journal/CorrectedOriginal'
import { InspirationText } from '@/components/atelier/journal/InspirationText'
import { LinkedText } from '@/components/journal/LinkedText'
import { LinkedTextField, useLinkPicker } from '@/components/journal/LinkedTextField'
import { LookupChips } from '@/components/journal/LookupChips'
import { EntryCorrectAction, canCorrectEntry } from '@/components/atelier/journal/EntryCorrection'
import { VoiceNoteLinkPanel } from '@/components/atelier/journal/VoiceNoteLinkPanel'
import { versionFieldLabel } from '@/lib/oeuvre-version-fields'
import { isNothingHeard, isPlaceholderText, isWaitingTranscript } from '@/lib/journal/nothing-heard'
import { CaptureQueueFlusher, OutboxBar, QueuedCaptureCards } from '@/components/journal/CaptureQueue'
import { JOURNAL_DAYS_CHANGED_EVENT, JOURNAL_ENTRY_SAVED_EVENT } from '@/lib/journal/entry-saved-event'
import { addJournalLabel, addJournalSuite, moveJournalEntry, removeJournalLabel } from '@/app/atelier/(portal)/journal/step-b-actions'
import { JOURNAL_CHIP_LABELS, TEST_LABEL, testLabelOf } from '@/lib/journal/labels'
import { RatingDots, ratingErrorKey } from '@/components/shared/RatingDots'
import { ConfirmRow } from '@/components/journal/ConfirmRow'
import { TEST_CARD_STYLE, TestBadge, toggleTestStamp } from '@/components/journal/TestSwitch'
import { IdeaSessionCard, ideaSessions } from '@/components/journal/JournalIdeaCards'
import { calendarDayInParisFromIso } from '@/lib/session-calendar-day'
import { LineBookPanel } from '@/components/journal/LineBookPanel'
import { SuggestionPreview } from '@/components/journal/SuggestionPreview'
import { PlantIdeaSheet } from '@/components/atelier/concepts/PlantIdeaSheet'
import { ReminderChip, ReminderPanel } from '@/components/atelier/todo/ReminderPanel'
import { FoldText, ScanHead } from '@/components/journal/EntryFold'
import {
  rateJournalLink,
  setJournalEntryHidden,
  type JournalDayEntry,
  type JournalDayVoice,
  type VoiceNoteLinks,
  setJournalVisibility,
  type JournalVisibilityRefusal,
} from '@/app/atelier/(portal)/journal/entry-actions'
import { deleteVoiceNote } from '@/app/atelier/(portal)/notes/actions'
import { removeInspirationPhoto } from '@/app/atelier/capture/inspiration-actions'
import type { InspirationPhoto } from '@/lib/inspiration-photo'
import type { JournalScaleRow, JournalStreamDay, JournalStreamPage } from '@/lib/journal/stream'

type Scale = 0 | 1 | 2

/** What the desk rail shows for the card clicked (design §4 desk step 4). */
export type JournalSelection = {
  key: string
  day: string
  at: string
  kind: 'entry' | 'voice' | 'photo' | 'remark' | 'creation' | 'session'
  text: string
  works: Array<{ id: number; title: string | null; thumb: string | null }>
  concepts: Array<{ id: string; title: string | null; glimpse?: string | null; cover?: string | null }>
  proposals: JournalDayEntry['proposals']
}
type Act = () => Promise<{ ok: true } | { error: string }>

function thumbOf(file: string | null): string | null {
  return thumbUrl(file) ?? null
}

/** A work's small square picture (or a blank square when it has none). */
/** A ✦ suggestion's label: a work with its number, a person with « @ » (found by name, Kaizen #69), an idea by its title. */
function proposalLabel(p: JournalDayEntry['proposals'][number], untitled: string): string {
  const title = p.title ?? untitled
  return p.workId != null ? `#${p.workId} ${title}` : p.contactId != null ? `@${title}` : title
}

function Thumb({ file, size = 22, round = false }: { file: string | null; size?: number; round?: boolean }) {
  const src = thumbOf(file)
  const style: CSSProperties = { width: size, height: size, borderRadius: round ? '50%' : 4, flex: 'none', objectFit: 'cover', background: 'var(--bg3)', display: 'inline-block' }
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <ImageLoupe file={file ?? ''} alt="" style={{ display: 'inline-flex', flex: 'none' }}><img src={src} alt="" loading="lazy" style={style} /></ImageLoupe> : <span aria-hidden="true" style={style} />
}

function useFormat() {
  const { t, lang } = useI18n()
  const locale = lang === 'fr' ? 'fr-FR' : 'en-GB'
  const time = (iso: string) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' })
  const dayLong = (day: string, today: string) => {
    const s = new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, {
      timeZone: 'UTC',
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
    })
    return s.replace(/^./, (c) => c.toUpperCase())
  }
  const shortDay = (day: string) =>
    new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC', day: 'numeric', month: 'short', ...(day.slice(0, 4) !== new Date().getFullYear().toString() ? { year: 'numeric' } : {}) })
  const month = (bucket: string) => new Date(`${bucket}T12:00:00Z`).toLocaleDateString(locale, { timeZone: 'UTC', month: 'long' })
  return { t, time, dayLong, month, locale, shortDay }
}

/** `changes`: works changed that day (admin, from the day's own cards — not part of the database counts). */
function countsLine(c: JournalScaleRow, changes = 0, ideas = 0, done = 0): ReactNode {
  const parts: string[] = []
  const notes = c.entries + c.remarks + c.creation
  if (notes) parts.push(`✍ ${notes}`)
  if (c.voices) parts.push(`🎤 ${c.voices}`)
  if (c.photos) parts.push(`📷 ${c.photos}`)
  if (c.sessionWorks) parts.push(`🖼 ${c.sessionWorks}`)
  if (changes) parts.push(`✎ ${changes}`)
  const ideaLines = ideas || c.ideas || 0
  if (ideaLines) parts.push(`🌱 ${ideaLines}`)
  if (done) parts.push(`✓ ${done}`) // « À faire » reminders ticked that day (read in the open days only)
  return (
    <>
      {parts.join(' · ')}
      {c.proposals ? <span style={{ color: 'var(--ac)' }}>{parts.length ? ' · ' : ''}✦ {c.proposals}</span> : null}
    </>
  )
}

/** The works a day mentions, each once (session works, linked works, remarks), for its divider. */
function dayWorks(d: JournalStreamDay): Array<{ id: number; thumb: string | null }> {
  const out = new Map<number, string | null>()
  for (const w of d.sessionWorks) if (w.id != null && !out.has(w.id)) out.set(w.id, w.thumb)
  for (const r of d.extras.remarks) if (r.oeuvreId != null && !out.has(r.oeuvreId)) out.set(r.oeuvreId, r.workThumb)
  for (const e of d.extras.entries) for (const w of e.works) if (!out.has(w.id)) out.set(w.id, w.thumb ?? null)
  for (const p of d.extras.inspirations) for (const w of p.works ?? []) if (!out.has(w.id)) out.set(w.id, w.thumb ?? null)
  return [...out].map(([id, thumb]) => ({ id, thumb }))
}

/* ───────────────────────────── cards ───────────────────────────── */

const cardStyle: CSSProperties = { border: '1px solid var(--bd)', borderRadius: 10, background: 'var(--bg2)', padding: '10px 12px', position: 'relative', minWidth: 0 }
const metaStyle: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 12, color: 'var(--tx3)', minHeight: 20 }
const textStyle: CSSProperties = { margin: '6px 0 4px', fontSize: 15, lineHeight: 1.5, overflowWrap: 'anywhere' }
/** A private line (Kaizen #43): a faint violet ground, as in StreamPrivate.mockup.html. */
const PRIVATE_CARD_STYLE: CSSProperties = { background: 'color-mix(in srgb, #7a5cd6 9%, var(--bg2))', borderColor: 'color-mix(in srgb, #7a5cd6 35%, var(--bd))' }
/** The lock door's refusal in words (principle 3), for a line and for a photo's line (Kaizen #43). */
function lockRefusalKey(r: JournalVisibilityRefusal): string {
  switch (r) {
    case 'decided': return 'sp_refused_decided'
    case 'reminder_for_other': return 'sp_refused_reminder'
    case 'media_shared': return 'sp_refused_media_shared'
    case 'media_not_yours': return 'sp_refused_media_not_yours'
    case 'hidden': return 'sp_refused_hidden'
    default: return 'sp_refused_other'
  }
}

/** « 🔒 Rendre privé » / « Rendre visible à l'équipe » on one's own line — what it carries (voice note, photo, scan)
 *  locks with it (slice 2). « unchanged » is said as done; a file that kept its address is said too. */
/** A lock already on its way, by line: a second tap waits (two moves would leave a stray copy of the file). */
const lockInFlight = new Set<number>()

function lockItem(entryId: number, isPrivate: boolean, t: (k: string) => string, setBusy: (b: boolean) => void, refresh: () => Promise<void>, errText: (code: string) => string = (c) => c): MenuItem {
  return {
    key: 'private',
    label: t(isPrivate ? 'sp_make_shared' : 'sp_make_private'),
    on: async () => {
      if (lockInFlight.has(entryId)) return
      lockInFlight.add(entryId)
      setBusy(true)
      const r = await setJournalVisibility(entryId, !isPrivate).finally(() => lockInFlight.delete(entryId))
      setBusy(false)
      if ('refused' in r) toast.error(t(lockRefusalKey(r.refused)))
      else if ('error' in r) toast.error(errText(r.error))
      else {
        if (r.fileKept) toast.error(t('sp_file_kept'))
        else toast.success(t(r.visibility === 'private' ? 'sp_made_private' : 'sp_made_shared'))
        await refresh()
      }
    },
  }
}

const quietBtn: CSSProperties = { minWidth: 44, minHeight: 44, background: 'none', border: 0, color: 'var(--tx3)', cursor: 'pointer', borderRadius: 8, fontSize: 18 }
const chipStyle: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 5, border: '1px solid var(--bd2)', borderRadius: 999, padding: '2px 9px 2px 3px', fontSize: 12, color: 'var(--tx2)', textDecoration: 'none', maxWidth: '100%' }

type MenuItem = { key: string; label: string; on: () => void; danger?: boolean }

/** « ⋯ » and its menu: everything that is not the card's main action. */
function MoreMenu({ items, testId }: { items: MenuItem[]; testId: string }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (ev: PointerEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  if (!items.length) return null
  return (
    <div ref={ref} style={{ marginLeft: 'auto', position: 'relative' }}>
      <button type="button" aria-label={t('js_more')} aria-expanded={open} data-testid={testId} onClick={() => setOpen((v) => !v)} style={quietBtn}>
        ⋯
      </button>
      {open ? (
        <div role="menu" style={{ position: 'absolute', right: 0, bottom: '100%', zIndex: 30, background: 'var(--bg1)', border: '1px solid var(--bd2)', borderRadius: 10, minWidth: 210, padding: 4, boxShadow: '0 10px 30px rgba(0,0,0,.45)' }}>
          {items.map((it) => (
            <button
              key={it.key}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                it.on()
              }}
              style={{ display: 'block', width: '100%', textAlign: 'left', background: 'none', border: 0, padding: '10px 12px', minHeight: 44, borderRadius: 7, cursor: 'pointer', color: it.danger ? 'var(--rust)' : 'var(--tx)', borderTop: it.danger ? '1px solid var(--bd)' : undefined }}
            >
              {it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function Audio({ file }: { file: string | null }) {
  const src = imageUrl(file)
  return src ? <audio controls preload="none" src={src} style={{ display: 'block', width: '100%', margin: '6px 0', height: 36 }} /> : null
}

/** Works, ideas and people a card is linked to, as chips. */
function ChipRow({
  works,
  concepts,
  people,
  books,
  lookups,
}: {
  works?: Array<{ id: number }>
  concepts?: Array<{ id: string; title: string | null }>
  people?: Array<{ id: number; name: string }>
  /** Bibliothèque books named with `#`: « 📖 title · author », opens the book page. */
  books?: Array<{ id: string; title: string; author: string | null }>
  /** `@name` with no card yet: dotted, not a link, until Pem decides the studio PC's proposal on Bureau IA. */
  lookups?: Array<{ name: string; ready: boolean }>
}) {
  const { t } = useI18n()
  const onTopLinks = useOnTopLinks()
  if (!works?.length && !concepts?.length && !people?.length && !books?.length && !lookups?.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '6px 0 2px' }}>
      {(works ?? []).map((w) => (
        <WorkRef key={w.id} id={w.id} href={workHref(w.id)} style={chipStyle} />
      ))}
      {(concepts ?? []).map((c) => (
        <IdeaRef key={c.id} idea={c} testId={`js-idea-${c.id}`} style={{ ...chipStyle, padding: '2px 9px', borderStyle: 'dashed' }} />
      ))}
      {(people ?? []).map((q) => (
        <a key={q.id} {...onTopLinks.contact(q.id)} data-testid={`js-person-${q.id}`} style={{ ...chipStyle, padding: '2px 9px' }}>
          @ {q.name}
        </a>
      ))}
      {(books ?? []).map((b) => (
        <a key={b.id} href={`/atelier/library?book=${b.id}`} title={t('bk_chip_title')} data-testid={`js-book-${b.id}`} style={{ ...chipStyle, padding: '2px 9px' }}>
          📖 {b.title}{b.author ? ` · ${b.author}` : ''}
        </a>
      ))}
      <LookupChips lookups={lookups} />
    </div>
  )
}

function originLabel(e: JournalDayEntry, t: (k: never) => string): string {
  const tt = t as unknown as (k: string) => string
  if (e.provenance === 'typed') return tt('js_origin_typed')
  if (e.provenance === 'voice') return tt('js_origin_voice')
  if (e.provenance === 'import') return tt('js_origin_import')
  return tt('js_origin_other')
}

/** A Journal entry (typed, dictated, imported; a voice note's transcript). */
export function EntryCard({
  e,
  isAdmin,
  run,
  refresh,
  pending,
  today,
  reloadTop,
  onMoved,
}: {
  e: JournalDayEntry
  isAdmin: boolean
  run: (fn: Act, done?: string) => void
  refresh: () => Promise<void>
  pending: boolean
  today: string
  /** Reads the newest days again (a suite lands on today, a move on another day). */
  reloadTop: () => Promise<void>
  /** The stream: after a move, go to the day the entry went to and ring it. Elsewhere the newest days are read again. */
  onMoved?: (id: number, day: string) => void
}) {
  const { t, time, shortDay, locale } = useFormat()
  const onTopLinks = useOnTopLinks()
  const [linkOpen, setLinkOpen] = useState(false)
  const [fixOpen, setFixOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const [panel, setPanel] = useState<'labels' | 'suite' | 'move' | 'idea' | 'rappel' | 'book' | null>(null)
  const [suiteText, setSuiteText] = useState('')
  const suitePicker = useLinkPicker(suiteText, setSuiteText, { books: true })
  // Empty until Pem picks a day (29/11: a field pre-filled with today was taken for the choice). Days only: the stream is
  // by day; what runs across days is an idea (StreamTiers.md).
  const [moveDay, setMoveDay] = useState<Dated>({ on: null, precision: null, circa: false })
  const [moveOk, setMoveOk] = useState(true)
  const [busy, setBusy] = useState(false)
  // A line whose reminder is done folds to one line (Kaizen #75); a tap opens it again, on this screen only.
  const [doneOpen, setDoneOpen] = useState(false)
  const errText = (code: string) =>
    code === 'not_allowed'
      ? t('js_err_not_allowed')
      : code === 'same_day'
        ? t('js_err_same_day')
        : code === 'bad_day'
          ? t('js_err_bad_day')
          : /journal_entry_label|journal_move_entry|target_entry_id|schema cache|does not exist/.test(code)
            ? t('js_err_step_b')
            : t('je_err_fmt').replace('{msg}', code)
  const step = async (fn: () => Promise<{ ok: true } | { error: string }>, done: string | null, after: () => Promise<void>) => {
    setBusy(true)
    const res = await fn()
    setBusy(false)
    if ('error' in res) {
      toast.error(errText(res.error))
      return false
    }
    if (done) toast.success(done)
    await after()
    return true
  }
  const labelName = (l: string) => t(`js_label_${l}` as never)
  const stamp = testLabelOf(e.labels)
  const canMove = (e.mine || isAdmin) && !e.hidden
  const correctable = isAdmin && canCorrectEntry(e) && !e.hidden
  // Not checked by a person: the phone's words, an import, or the PC transcript shown as a correction.
  const unchecked = e.verification === 'unverified'
  const proposal = isAdmin ? e.proposals[0] : undefined
  const noteId = e.voiceNoteId
  const links: VoiceNoteLinks | null = e.voiceLinks

  // The one main action: text read by a machine and not checked → « Vérifier · corriger »; else an open ✦.
  const nothing = isNothingHeard(e)
  const waiting = isWaitingTranscript(e)
  let main: ReactNode = null
  if (correctable && e.pcProposal) {
    // The PC's transcript waits beside the words shown: Pem takes it or keeps his (« show the suggestion and I'll decide »).
    main = <EntryCorrectAction entry={e} primary label={t('js_see_proposal')} onDone={refresh} />
  } else if (correctable && nothing) {
    main = <EntryCorrectAction entry={e} primary startEmpty label={t('js_write_said')} onDone={refresh} />
  } else if (correctable && unchecked && !waiting) {
    main = <EntryCorrectAction entry={e} primary onDone={refresh} />
  } else if (proposal) {
    main = (
      <>
        <SuggestionPreview target={{ workId: proposal.workId, conceptId: proposal.conceptId, contactId: proposal.contactId }} testId={`js-proposal-${proposal.linkId}`}>
          <a
            {...(proposal.workId != null
              ? onTopLinks.work(proposal.workId)
              : proposal.contactId != null
                ? onTopLinks.contact(proposal.contactId)
                : { href: proposal.conceptId ? `/atelier/concepts?concept=${proposal.conceptId}` : '/atelier/concepts' })}
            // Kaizen #77: a work with no picture showed a black square and hover said nothing — the work's number
            // now sits in the label and the full name on hover (the label may be cut).
            title={t('js_link_to').replace('{title}', proposalLabel(proposal, t('js_link_untitled')))}
            style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%', color: 'var(--ac)', fontSize: 13, textDecoration: 'none', minWidth: 0 }}
          >
            {proposal.thumb ? <Thumb file={proposal.thumb} size={20} /> : null}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('js_link_to').replace('{title}', proposalLabel(proposal, t('js_link_untitled')))}</span>
          </a>
        </SuggestionPreview>
        <RatingDots
          // A new key per suggestion: the next one starts with empty dots.
          key={proposal.linkId}
          testId={`js-rate-${proposal.linkId}`}
          disabled={pending}
          onRate={(n) =>
            run(async () => {
              const r = await rateJournalLink(proposal.linkId, n)
              if ('error' in r) {
                const k = ratingErrorKey(r.error)
                toast.error(k ? t(k) : t('rating_err_other').replace('{msg}', r.error))
              }
              return { ok: true }
            })
          }
        />
        {e.proposals.length > 1 ? <span style={{ fontSize: 12, color: 'var(--ac)' }}>{t('js_more_suggestions').replace('{n}', String(e.proposals.length - 1))}</span> : null}
        {/* An idea guess says what the idea is about, so it can be judged without opening it (#68). */}
        {proposal.workId == null && proposal.glimpse ? (
          <span style={{ flexBasis: '100%', paddingLeft: 4 }}>
            <IdeaGlimpseLine glimpse={proposal.glimpse} testId={`js-accept-glimpse-${proposal.linkId}`} />
          </span>
        ) : null}
      </>
    )
  }

  const menu: MenuItem[] = []
  if (!e.hidden) menu.push({ key: 'suite', label: t('js_menu_suite'), on: () => setPanel('suite') })
  if (canMove) menu.push({ key: 'move', label: t('js_menu_move'), on: () => setPanel('move') })
  if (!e.hidden) menu.push({ key: 'labels', label: t('js_menu_labels'), on: () => setPanel('labels') })
  // The Test stamp (TestStamp.md step 2): the team stamps and un-stamps through the label door; only the admin purge deletes.
  // Not on a scan's line: the Test purge deletes a stamped line's document, here the Vault scan itself.
  if (!e.hidden && !e.scanDoc)
    menu.push({
      key: 'test',
      label: t(stamp ? 'ts_unmark' : 'ts_mark'),
      on: () => void step(() => toggleTestStamp(e.id, e.labels), t(stamp ? 'ts_unmarked' : 'ts_marked'), refresh),
    })
  // Idées (design 2026-11-23 §2): the moment stays on its day and becomes the idea's first page.
  const isPrivate = e.visibility === 'private'
  // Kaizen #43: its author locks or unlocks a line — and the voice note or scan it carries (slice 2) — not one Pem has
  // decided on, not one with a reminder someone else writes or reads (its own reminder, mine and for me, locks with it:
  // private_reminders.sql). The door says the same in words (someone else's recording or scan, a certificate, a
  // moment's paper, an older reminder by or for someone else).
  const ownReminder = !e.reminder || (e.reminder.byMe === true && e.reminder.forMe)
  const lockable = e.mine && !e.hidden && (isPrivate || (!e.decided && ownReminder))
  if (lockable) menu.push(lockItem(e.id, isPrivate, t as (k: string) => string, setBusy, refresh, errText))
  // An idea or a book is read by the team: not from a private line (ideas get their own lock in slice 3).
  if (!e.hidden && !nothing && !waiting && !isPrivate) menu.push({ key: 'idea', label: t('js_menu_make_idea'), on: () => setPanel('idea') })
  // Bibliothèque (Pem 2026-11-30): the line becomes a book, or is linked to one; the line's author or Pem.
  if (!e.hidden && !nothing && !waiting && !isPrivate && (e.mine || isAdmin)) menu.push({ key: 'book', label: t('bk_menu_book'), on: () => setPanel('book') })
  // « À faire » (2026-11-30): the line gets a date and a person; it stays on its day.
  // A reminder follows its line (private_reminders.sql): on my own private line it is private too.
  if (!e.hidden && !nothing && !waiting && (!isPrivate || e.mine)) menu.push({ key: 'rappel', label: t(e.reminder ? 'todo_sheet_title' : 'todo_to_reminder'), on: () => setPanel('rappel') })
  if (correctable && !nothing && !waiting && !(unchecked && main)) menu.push({ key: 'fix', label: t('js_menu_fix'), on: () => setFixOpen(true) })
  if (noteId && links) menu.push({ key: 'link', label: t('js_menu_link'), on: () => setLinkOpen(true) })
  if (isAdmin) menu.push({ key: 'hide', label: t(e.hidden ? 'js_menu_unhide' : 'js_menu_hide'), on: () => run(() => setJournalEntryHidden(e.id, !e.hidden)) })
  // A voice note's entry: an admin, or its author while only their own words are on it.
  if (noteId && !e.hidden && (isAdmin || (e.mine && !e.original && !e.pcTouched && !e.engine?.startsWith('faster-whisper'))))
    menu.push({ key: 'del', label: t('js_menu_delete'), on: () => setAsking(true), danger: true })

  if (e.reminderDone && !doneOpen)
    return (
      <article data-testid={`js-entry-${e.id}`} data-folded="reminder-done" data-test-stamp={stamp ? '1' : undefined} data-private={isPrivate ? '1' : undefined} style={{ ...cardStyle, padding: '6px 12px', opacity: e.hidden ? 0.55 : 0.75, ...(isPrivate ? PRIVATE_CARD_STYLE : {}), ...reviewCardStyle(e.review), ...(stamp ? TEST_CARD_STYLE : {}) }}>
        <button
          type="button"
          aria-expanded={false}
          onClick={() => setDoneOpen(true)}
          data-testid={`js-done-fold-${e.id}`}
          style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 8, minHeight: 44, border: 0, background: 'none', color: 'var(--tx2)', cursor: 'pointer', textAlign: 'left', font: 'inherit', fontSize: 14 }}
        >
          <span style={{ color: 'var(--tx3)', fontSize: 12 }}>{time(e.created_at)}</span>
          <span style={{ color: 'var(--ac)' }}>{t('js_reminder_done')}</span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{(e.voiceLinks?.subject?.trim() || e.body).split('\n')[0]}</span>
          <span aria-hidden="true">▸</span>
        </button>
      </article>
    )

  return (
    <article data-testid={`js-entry-${e.id}`} data-test-stamp={stamp ? '1' : undefined} data-private={isPrivate ? '1' : undefined} style={{ ...cardStyle, opacity: e.hidden ? 0.55 : 1, ...(isPrivate ? PRIVATE_CARD_STYLE : {}), ...reviewCardStyle(e.review), ...(stamp ? TEST_CARD_STYLE : {}) }}>
      <div style={metaStyle}>
        <span>{time(e.created_at)}</span>
        {stamp ? <TestBadge testId={`js-test-${e.id}`} /> : null}
        {e.event_precision !== 'day' || e.event_circa ? (
          <span data-testid={`js-dated-${e.id}`}>{formatDated(e.event_on, e.event_precision, e.event_circa, locale)}</span>
        ) : null}
        <ReviewMark review={e.review} testId={`js-review-${e.id}`} />
        <span style={{ color: 'var(--ac)' }}>{t(noteId ? 'js_kind_voice' : 'js_kind_note')}</span>
        <span>{originLabel(e, t as never)}</span>
        {unchecked && e.provenance !== 'typed' ? <span style={{ color: 'var(--rust)' }}>· {t('js_unverified')}</span> : null}
        {e.original ? <span>· {t(e.verification === 'unverified' ? 'js_pc_transcript' : 'js_corrected')}</span> : null}
        {e.suiteOf ? <span style={{ color: 'var(--ac)' }}>· {t('js_suite_of').replace('{day}', shortDay(e.suiteOf.day))}</span> : null}
        {isPrivate ? <span data-testid={`js-private-${e.id}`} style={{ color: '#7a5cd6', fontWeight: 600 }}>· {t('sp_private')}</span> : null}
        {e.hidden ? <span>· {t('js_hidden')}</span> : null}
        {!e.mine && e.author !== '—' ? <span>· {t('js_by').replace('{name}', e.author)}</span> : null}
      </div>
      {/* A voice note's subject, as typed (Pem 2026-11-29: « the text should be shown because you input it »), with its links. */}
      {links?.subject?.trim() ? (
        <p data-testid={`js-voice-subject-${e.id}`} style={{ margin: '6px 0 2px', fontSize: 15, fontWeight: 600, lineHeight: 1.4, overflowWrap: 'anywhere' }}>
          <LinkedText line text={links.subject} />
        </p>
      ) : null}
      {e.audioKey ? <Audio file={e.audioKey} /> : null}
      {e.scanDoc ? <ScanHead doc={e.scanDoc} testId={`js-scan-${e.id}`} /> : null}
      {nothing ? (
        <p style={{ ...textStyle, color: 'var(--tx3)', fontSize: 14 }}>{t('js_nothing_heard')}</p>
      ) : waiting ? (
        <p style={{ ...textStyle, color: 'var(--tx3)', fontSize: 14 }}>{t('js_waiting')}</p>
      ) : (
        <FoldText text={e.body} scan={!!e.scanDoc} testId={`js-text-${e.id}`} />
      )}
      <CorrectedOriginal original={e.original} />
      <ChipRow works={e.works} concepts={e.concepts} people={e.people} books={e.books} lookups={e.lookups} />
      {e.reminder ? <ReminderChip r={e.reminder} onOpen={() => setPanel('rappel')} /> : null}

      {e.labels?.some((l) => l.label !== TEST_LABEL) ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '6px 0 2px' }}>
          {e.labels.filter((l) => l.label !== TEST_LABEL).map((l) => (
            <span key={l.id} style={{ ...chipStyle, padding: '2px 9px', borderStyle: 'dashed' }}>
              {labelName(l.label)}
            </span>
          ))}
        </div>
      ) : null}
      {panel === 'labels' ? (
        <div data-testid={`js-labels-${e.id}`} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {JOURNAL_CHIP_LABELS.map((l) => {
            const on = e.labels?.find((x) => x.label === l)
            return (
              <button
                key={l}
                type="button"
                aria-pressed={!!on}
                disabled={busy}
                // The label Idée and the idea are one gesture (Pem 2026-11-23): choosing it plants the idea.
                onClick={() => (l === 'idea' && !on ? setPanel('idea') : void step(() => (on ? removeJournalLabel(on.id) : addJournalLabel(e.id, l)), null, refresh))}
                style={{ ...chipStyle, padding: '6px 12px', minHeight: 36, cursor: 'pointer', background: on ? 'var(--ac)' : 'none', color: on ? 'var(--bg0)' : 'var(--tx2)', borderColor: on ? 'var(--ac)' : 'var(--bd2)' }}
              >
                {labelName(l)}
              </button>
            )
          })}
          <button type="button" className="btn ghost sm" onClick={() => setPanel(null)} style={{ minHeight: 36 }}>
            {t('js_labels_done')}
          </button>
        </div>
      ) : null}
      {panel === 'suite' ? (
        <div data-testid={`js-suite-${e.id}`} style={{ display: 'grid', gap: 8, marginTop: 8 }}>
          <LinkedTextField multiline picker={suitePicker} value={suiteText} onValue={setSuiteText} rows={3} placeholder={t('js_suite_placeholder')} autoFocus style={{ width: '100%', boxSizing: 'border-box', fontSize: 15, padding: 10 }} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn sm"
              disabled={busy || !suiteText.trim()}
              onClick={() =>
                suitePicker.guardSave() && void step(async () => {
                  const res = await addJournalSuite(e.id, suiteText, today, suitePicker.links.map((l) => ({ kind: l.kind, id: l.id })))
                  if (!('error' in res) && res.linkError) toast.error(linkErrorText(res.linkError, t))
                  return res
                }, t('js_suite_done'), async () => {
                  suitePicker.clear()
                  setSuiteText('')
                  setPanel(null)
                  await Promise.all([refresh(), reloadTop()])
                })
              }
              style={{ minHeight: 44, ...(suiteText.trim() ? MAIN_ACTION_STYLE : {}) }}
            >
              {t('js_suite_add')}
            </button>
            <button type="button" className="btn ghost sm" onClick={() => setPanel(null)} style={{ minHeight: 44 }}>
              {t('js_cancel')}
            </button>
          </div>
        </div>
      ) : null}
      {panel === 'move' ? (
        <div data-testid={`js-move-${e.id}`} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 8, marginTop: 8 }}>
          <label style={{ display: 'grid', gap: 4, fontSize: 12, color: 'var(--tx3)' }}>
            {t('js_move_which_day')}
            <DatedInput label={t('js_move_which_day')} testId={`js-move-day-${e.id}`} precisions={['day']} value={moveDay} onChange={setMoveDay} onValidity={setMoveOk} inputStyle={{ fontSize: 16 }} />
          </label>
          <button
            type="button"
            className="btn sm"
            data-testid={`js-move-go-${e.id}`}
            disabled={busy || !moveDay.on || !moveOk || moveDay.on > today}
            onClick={() => {
              const target = moveDay
              const day = target.on as string
              void step(() => moveJournalEntry(e.id, day, target.precision ?? 'day', target.circa), null, async () => {
                setPanel(null)
                setMoveDay({ on: null, precision: null, circa: false })
                // Names the real place and stays until OK (29/11: « Déplacée au 29 nov. » vanished in a second).
                const id: string = toast.success(t('js_move_placed').replace('{day}', formatDated(day, target.precision, target.circa, locale)), {
                  sticky: true,
                  action: { label: t('js_ok'), onClick: () => dismissToast(id) },
                })
                await refresh()
                if (onMoved) onMoved(e.id, day)
                else await reloadTop()
              })
            }}
            style={{ minHeight: 44, ...(moveDay.on ? MAIN_ACTION_STYLE : {}) }}
          >
            {t('js_move_go')}
          </button>
          <button type="button" className="btn ghost sm" onClick={() => { setPanel(null); setMoveDay({ on: null, precision: null, circa: false }) }} style={{ minHeight: 44 }}>
            {t('js_cancel')}
          </button>
        </div>
      ) : null}
      {panel === 'idea' ? (
        <div style={{ marginTop: 8 }}>
          <PlantIdeaSheet fromEntry={{ id: e.id, text: e.body }} onClose={() => setPanel(null)} onPlanted={async () => { setPanel(null); await refresh() }} />
        </div>
      ) : null}
      {panel === 'book' ? (
        <div style={{ marginTop: 8 }}>
          <LineBookPanel entryId={e.id} text={e.body} isAdmin={isAdmin} onClose={() => setPanel(null)} onDone={async () => { setPanel(null); await refresh() }} />
        </div>
      ) : null}
      {panel === 'rappel' ? (
        <div style={{ marginTop: 8 }}>
          <ReminderPanel entryId={e.id} reminder={e.reminder ?? null} today={today} onClose={() => setPanel(null)} onSaved={async () => { setPanel(null); await refresh() }}
            isPrivate={isPrivate} canLock={lockable} />
        </div>
      ) : null}
      {fixOpen && correctable ? (
        <div style={{ marginTop: 8 }}>
          <EntryCorrectAction entry={e} onDone={async () => { setFixOpen(false); await refresh() }} label={t('js_menu_fix')} />
        </div>
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
        {main}
        <MoreMenu items={menu} testId={`js-more-entry-${e.id}`} />
      </div>
      {asking && noteId ? (
        <ConfirmRow text={t('je_voice_delete_ask_entry')} yes={t('je_voice_delete_yes')} pending={pending} onNo={() => setAsking(false)} onYes={() => { setAsking(false); run(() => deleteVoiceNote(noteId), t('je_voice_deleted')) }} />
      ) : null}
      {linkOpen && noteId && links ? (
        <div style={{ marginTop: 8 }}>
          <VoiceNoteLinkPanel noteId={noteId} links={links} onChanged={() => void refresh()} />
          {/* The panel folds back once the links are done (Pem 2026-11-23: it could not be closed). */}
          <button type="button" className="btn ghost sm" data-testid={`js-link-close-${e.id}`} onClick={() => setLinkOpen(false)} style={{ minHeight: 44, marginTop: 6 }}>
            {t('je_voice_link_close')}
          </button>
        </div>
      ) : null}
      {e.suites?.length
        ? e.suites.map((x) => (
            <div key={x.id} data-testid={`js-suite-under-${x.id}`} style={{ margin: '8px 0 0 14px', borderLeft: '2px solid var(--ac2)', padding: '4px 0 2px 10px', fontSize: 14 }}>
              <div style={{ fontSize: 11.5, color: 'var(--tx3)' }}>
                <span style={{ color: 'var(--ac)' }}>{t('js_suite')}</span> · {shortDay(x.day)}
              </div>
              {/* Its full text, folded when long (« Lire la suite »), as a line's: on its own day it shows only here. */}
              <FoldText text={x.body} scan={false} testId={`js-suite-text-${x.id}`} />
              {/* Its own `#` / `@` chips, as a line's: work preview on hover / hold, person card, idea (Pem 30/11). */}
              <ChipRow works={x.works} concepts={x.concepts} people={x.people} books={x.books} lookups={x.lookups} />
            </div>
          ))
        : null}
    </article>
  )
}

/** A voice note that no transcript entry carries yet. */
function VoiceCard({ v, isAdmin, run, refresh, pending }: { v: JournalDayVoice; isAdmin: boolean; run: (fn: Act, done?: string) => void; refresh: () => Promise<void>; pending: boolean }) {
  const { t, time } = useFormat()
  const [linkOpen, setLinkOpen] = useState(false)
  const [asking, setAsking] = useState(false)
  const links: VoiceNoteLinks = { subject: v.subject, oeuvre_id: v.oeuvre_id, concept_id: v.concept_id, process_id: v.process_id, condition_report_id: v.condition_report_id }
  const menu: MenuItem[] = [{ key: 'link', label: t('js_menu_link'), on: () => setLinkOpen(true) }]
  if (v.mine || isAdmin) menu.push({ key: 'del', label: t('js_menu_delete'), on: () => setAsking(true), danger: true })
  return (
    <article data-testid={`js-voice-${v.id}`} style={cardStyle}>
      <div style={metaStyle}>
        <span>{time(v.created_at)}</span>
        <span style={{ color: 'var(--ac)' }}>{t('js_kind_voice')}</span>
        {!v.mine && v.author !== '—' ? <span>· {t('js_by').replace('{name}', v.author)}</span> : null}
      </div>
      {v.subject?.trim() ? (
        <p data-testid={`js-voice-subject-v-${v.id}`} style={{ margin: '6px 0 2px', fontSize: 15, fontWeight: 600, lineHeight: 1.4, overflowWrap: 'anywhere' }}>
          <LinkedText line text={v.subject} />
        </p>
      ) : null}
      <Audio file={v.audioKey} />
      {v.transcript?.trim() ? (
        <div style={textStyle}>
          <LinkedText line text={v.transcript} />
        </div>
      ) : null}
      {v.audioKey ? <p style={{ margin: '4px 0', fontSize: 13, color: 'var(--tx3)' }}>{t('js_waiting')}</p> : null}
      {/* Kaizen #82: the idea it is linked to shows on the card, not only in « Relier ». */}
      <ChipRow concepts={v.idea ? [v.idea] : []} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
        <MoreMenu items={menu} testId={`js-more-voice-${v.id}`} />
      </div>
      {asking ? (
        <ConfirmRow text={t('je_voice_delete_ask')} yes={t('je_voice_delete_yes')} pending={pending} onNo={() => setAsking(false)} onYes={() => { setAsking(false); run(() => deleteVoiceNote(v.id), t('je_voice_deleted')) }} />
      ) : null}
      {linkOpen ? (
        <div style={{ marginTop: 8 }}>
          <VoiceNoteLinkPanel noteId={v.id} links={links} onChanged={() => void refresh()} />
          <button type="button" className="btn ghost sm" data-testid={`js-link-close-v${v.id}`} onClick={() => setLinkOpen(false)} style={{ minHeight: 44, marginTop: 6 }}>
            {t('je_voice_link_close')}
          </button>
        </div>
      ) : null}
    </article>
  )
}

function PhotoCard({
  p,
  day,
  isAdmin,
  run,
  refresh,
  pending,
  editing,
}: {
  p: InspirationPhoto
  day: string
  isAdmin: boolean
  run: (fn: Act, done?: string) => void
  refresh: () => Promise<void>
  pending: boolean
  /** Desk: just pasted or dropped — the text box opens at once. */
  editing?: boolean
}) {
  const { t, time, shortDay } = useFormat()
  // Put on another day than the one it was added (desk drop on a past day, a capture that waited offline).
  const addedOn = calendarDayInParisFromIso(p.created_at)
  const [asking, setAsking] = useState(false)
  const src = imageUrl(p.image_key)
  // F6 A8: « open the work » comes on top (desk and /hub); no provider → the real page.
  const onTop = useOpenOnTop()
  const menu: MenuItem[] = []
  if (p.oeuvre_id != null) menu.push({ key: 'work', label: t('js_menu_open_work'), on: () => (onTop ? onTop.openWork(p.oeuvre_id as number) : window.location.assign(workHref(p.oeuvre_id as number))) })
  // The Test stamp sits on the photo's entry (its text); a photo saved with no text has no entry to stamp.
  const stamp = p.testLabelId != null ? { id: p.testLabelId } : null
  if (p.entryId != null && !p.hidden) {
    const entryId = p.entryId
    menu.push({ key: 'test', label: t(stamp ? 'ts_unmark' : 'ts_mark'), on: () => run(() => toggleTestStamp(entryId, stamp ? [{ id: stamp.id, label: TEST_LABEL }] : []), t(stamp ? 'ts_unmarked' : 'ts_marked')) })
  }
  // Kaizen #43 slice 2: the photo locks with its line, by whoever took it.
  if (p.mine && p.entryId != null && !p.hidden) menu.push(lockItem(p.entryId, !!p.private, t as (k: string) => string, () => {}, refresh))
  if (isAdmin && !p.hidden) menu.push({ key: 'del', label: t('js_menu_delete'), on: () => setAsking(true), danger: true })
  // Camera facts from the file: the day it was taken when that is not this day, the time, the phone model.
  const takenIso = typeof p.meta?.taken_at === 'string' ? p.meta.taken_at : null
  const takenOk = takenIso != null && !Number.isNaN(new Date(takenIso).getTime())
  const takenDay = takenOk ? calendarDayInParisFromIso(takenIso as string) : null
  const model = typeof p.meta?.model === 'string' && p.meta.model.trim() ? p.meta.model.trim() : null
  const otherDay = takenOk && takenDay != null && takenDay !== day
  const showMeta = otherDay || !!model
  const takenPart = takenOk
    ? t(otherDay ? 'js_photo_taken_on' : 'js_photo_taken_at').replace('{d}', takenDay ? shortDay(takenDay) : '').replace('{hm}', time(takenIso as string))
    : null
  const metaText = [takenPart, model].filter(Boolean).join(' · ')
  return (
    <article data-testid={`js-photo-${p.id}`} data-test-stamp={stamp ? '1' : undefined} data-private={p.private ? '1' : undefined} style={{ ...cardStyle, opacity: p.hidden ? 0.55 : 1, ...(p.private ? PRIVATE_CARD_STYLE : {}), ...reviewCardStyle(p.review), ...(stamp ? TEST_CARD_STYLE : {}) }}>
      <div style={metaStyle}>
        <span>{time(p.created_at)}</span>
        {stamp ? <TestBadge testId={`js-photo-test-${p.id}`} /> : null}
        <ReviewMark review={p.review} testId={`js-photo-review-${p.id}`} />
        <span style={{ color: 'var(--ac)' }}>{t('js_kind_photo')}</span>
        {p.private ? <span data-testid={`js-photo-private-${p.id}`} style={{ color: '#7a5cd6', fontWeight: 600 }}>· {t('sp_private')}</span> : null}
        {addedOn && addedOn !== day ? <span data-testid={`js-photo-added-${p.id}`}>· {t('jd_added_on').replace('{day}', shortDay(addedOn))}</span> : null}
        {p.conceptTitle && !p.concepts?.length ? <span>· ✦ {p.conceptTitle}</span> : null}
        {p.author !== '—' ? <span>· {p.author}</span> : null}
        {showMeta ? <span data-testid={`js-photo-meta-${p.id}`}>· {metaText}</span> : null}
      </div>
      {p.hidden ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, margin: '6px 0' }}>
          <span style={{ fontSize: 13, color: 'var(--tx3)' }}>{t('js_photo_removed_line')}</span>
          {p.entryId != null ? (
            <button type="button" className="btn sm" disabled={pending} data-testid={`js-photo-restore-${p.id}`} onClick={() => run(() => setJournalEntryHidden(p.entryId as number, false), t('js_photo_restored'))} style={{ minHeight: 44 }}>
              {t('js_photo_restore')}
            </button>
          ) : null}
        </div>
      ) : null}
      {/* Hold = the picture large (same piece as the day page); a tap opens it in a tab. */}
      <ImageLoupe file={p.image_key} alt={p.caption ?? ''} caption={p.caption?.trim() || undefined} style={{ display: 'block', maxWidth: '100%', margin: '6px 0' }}>
        <a href={src ?? undefined} target="_blank" rel="noreferrer" style={{ display: 'block' }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- R2 AVIF thumb, like the day page */}
          <img src={thumbUrl(p.image_key) ?? undefined} alt={p.caption ?? ''} loading="lazy" style={{ display: 'block', maxWidth: '100%', maxHeight: 320, objectFit: 'contain', borderRadius: 8, background: 'var(--bg3)' }} />
        </a>
      </ImageLoupe>
      <InspirationText id={p.id} caption={p.caption} canEdit={isAdmin && !p.hidden} startEditing={isAdmin && !p.hidden && editing} render={(text) => <LinkedText line text={text} />} onSaved={() => void refresh()} />
      <ChipRow works={p.works} concepts={p.concepts} people={p.people} lookups={p.lookups} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
        <MoreMenu items={menu} testId={`js-more-photo-${p.id}`} />
      </div>
      {asking ? (
        <ConfirmRow
          text={t(p.entryId != null ? 'js_photo_delete_ask_hide' : 'js_photo_delete_ask')}
          yes={t('je_voice_delete_yes')}
          pending={pending}
          onNo={() => setAsking(false)}
          onYes={() => {
            setAsking(false)
            // The answer says which way it went: gone for good, or hidden (an admin can bring it back).
            run(async () => {
              const r = await removeInspirationPhoto(p.id)
              if ('ok' in r) {
                const entryId = p.entryId
                // Hidden (not gone): « Remettre » right in the toast undoes a wrong tap at once (Pem 2026-11-29).
                if (r.result === 'hidden' && entryId != null) {
                  toast.success(t('js_photo_hidden'), {
                    ttlMs: 8000,
                    action: { label: t('js_photo_restore'), onClick: () => run(() => setJournalEntryHidden(entryId, false), t('js_photo_restored')) },
                  })
                } else toast.success(t(r.result === 'hidden' ? 'js_photo_hidden' : 'insp_deleted'))
              }
              return r
            })
          }}
        />
      ) : null}
    </article>
  )
}

/** One day's cards, in the order they were noted. */
function DayCards({
  d,
  isAdmin,
  run,
  refresh,
  pending,
  onSelect,
  selectedKey,
  after,
  today,
  reloadTop,
  editPhotoId,
  streamsOn,
  who = null,
  onMoved,
  seanceLink,
}: {
  d: JournalStreamDay
  /** The stream switches left on. */
  streamsOn: ReadonlySet<Stream>
  /** The person filter (Kaizen #43): only what this auth user wrote; null = « Tous ». */
  who?: string | null
  isAdmin: boolean
  run: (fn: Act, done?: string) => void
  refresh: (day: string) => Promise<void>
  pending: boolean
  onSelect?: (s: JournalSelection) => void
  selectedKey?: string | null
  /** Under the day's cards (desk: the composer on today). */
  after?: ReactNode
  today: string
  reloadTop: () => Promise<void>
  editPhotoId?: string | null
  onMoved?: (id: number, day: string) => void
  /** Desk, admin: « Séance → » on the work-session card opens the day's session tools (`?seance=`, Kaizen #64). */
  seanceLink?: boolean
}) {
  const { t, time } = useFormat()
  // « Moi » / a person (Kaizen #43): only the items they wrote — lines, voice notes, photos, remarks, creation notes.
  // What has no single author (works photographed or changed, scans, research, readings, moments, idea moves, ticks) is
  // left to « Tous ». Someone else's private line never reaches this page (read rule), so a person shows only what they share.
  const x: JournalStreamDay['extras'] = who
    ? {
        ...d.extras,
        entries: d.extras.entries.filter((e) => e.authorId === who),
        voices: d.extras.voices.filter((v) => v.authorId === who),
        inspirations: d.extras.inspirations.filter((p) => p.authorId === who),
        remarks: d.extras.remarks.filter((r) => r.authorId === who),
        creation: d.extras.creation.filter((k) => k.authorId === who),
        changes: [],
        scans: [],
        research: [],
        readings: [],
        moments: [],
        ideaChanges: [],
        todoDone: [],
      }
    : d.extras
  const [allChanges, setAllChanges] = useState(false)
  const rf = () => refresh(d.day)
  type Edge = { streams: Stream[]; guessed: boolean; waiting?: StreamMarks['waiting']; edit: StreamEdgeEdit }
  type Item = { at: string; key: string; node: ReactNode; sel?: JournalSelection; streams?: Stream[]; edge?: Edge }
  // Colours saved on this page since the day was read (a save returns the one item's colours: no re-read of the day).
  const [marksOver, setMarksOver] = useState<Map<string, StreamMarks>>(() => new Map())
  useEffect(() => setMarksOver(new Map()), [d])
  const savedMarks = useCallback((k: StreamItemKey, m: StreamMarks) => setMarksOver((cur) => new Map(cur).set(streamItemKeyId(k), m)), [])
  /** An item that carries a colour (a line, a voice note, a scan, a research note): its mark, else its kind. */
  const edgeOf = (key: StreamItemKey, byKind: Stream[], marks?: StreamMarks): Edge => {
    const m = marksOver.get(streamItemKeyId(key)) ?? marks
    const { streams, guessed } = streamsOf(byKind, m)
    return { streams, guessed, waiting: m?.waiting, edit: { itemKey: key, isAdmin, byKind, marked: !!m?.shown, onSaved: savedMarks } }
  }
  const items: Item[] = []
  const sel = (key: string, at: string, kind: JournalSelection['kind'], text: string, extra: Partial<JournalSelection> = {}): JournalSelection => ({
    key,
    day: d.day,
    at,
    kind,
    text,
    works: [],
    concepts: [],
    proposals: [],
    ...extra,
  })
  // A voice line is coloured through its voice note, a scan's line through its document (stream_mark.sql keys).
  const entryEdge = (e: JournalDayEntry) => edgeOf(e.voiceNoteId ? { voice: e.voiceNoteId } : e.scanDoc ? { document: e.scanDoc.id } : { entry: e.id }, streamsOfEntryKind(e.kind), e.marks)
  // A suite written the same day as its line shows once, under that line (Pem 30/11, « Yes, once only »): its own card is
  // left out of the day. Only under a line that is itself drawn here (shown, its colour on, not folded in turn: a suite
  // of a suite keeps its card), and only a plain suite: one hidden (« Afficher »), waiting / parked / refused or with a
  // reminder keeps its card, where those are. A suite on a later day keeps its card there and is quoted under its line.
  const folded = new Set<number>()
  {
    const drawn = new Set<number>()
    const byId = new Map(x.entries.map((p) => [p.id, p]))
    for (const e of [...x.entries].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      if (!isAdmin && e.hidden) continue
      const line = e.suiteOf?.day === d.day ? byId.get(e.suiteOf.id) : undefined
      const plain = !e.hidden && !e.review && !e.reminder
      if (line && plain && drawn.has(line.id) && (line.suites ?? []).some((s) => s.id === e.id && s.day === d.day)) folded.add(e.id)
      else if (streamShown(entryEdge(e).streams, streamsOn)) drawn.add(e.id)
    }
  }
  for (const e of x.entries)
    if ((isAdmin || !e.hidden) && !folded.has(e.id))
      items.push({
        at: e.created_at,
        key: `e${e.id}`,
        edge: entryEdge(e),
        node: <EntryCard e={e} isAdmin={isAdmin} run={run} refresh={rf} pending={pending} today={today} reloadTop={reloadTop} onMoved={onMoved} />,
        sel: sel(`e${e.id}`, e.created_at, e.voiceNoteId ? 'voice' : 'entry', isPlaceholderText(e.body) ? '' : e.body, {
          works: e.works.map((w) => ({ id: w.id, title: w.title, thumb: w.thumb ?? null })),
          concepts: e.concepts,
          proposals: isAdmin ? e.proposals : [],
        }),
      })
  for (const v of x.voices)
    if (!v.hasEntry)
      items.push({
        at: v.created_at,
        key: `v${v.id}`,
        edge: edgeOf({ voice: v.id }, [], v.marks),
        node: <VoiceCard v={v} isAdmin={isAdmin} run={run} refresh={rf} pending={pending} />,
        sel: sel(`v${v.id}`, v.created_at, 'voice', v.transcript ?? '', { works: v.oeuvre_id != null ? [{ id: v.oeuvre_id, title: null, thumb: null }] : [] }),
      })
  for (const p of x.inspirations)
    items.push({
      at: p.created_at,
      key: `p${p.id}`,
      streams: ['creation'],
      node: <PhotoCard p={p} day={d.day} isAdmin={isAdmin} run={run} refresh={rf} pending={pending} editing={editPhotoId === p.id} />,
      sel: sel(`p${p.id}`, p.created_at, 'photo', p.caption ?? '', {
        // The photo's own links (its entry, journal_step_b2.sql); before it, the two columns.
        works: p.works?.length ? p.works.map((w) => ({ id: w.id, title: w.title, thumb: w.thumb ?? null })) : p.oeuvre_id != null ? [{ id: p.oeuvre_id, title: null, thumb: null }] : [],
        concepts: p.concepts?.length ? p.concepts : p.concept_id ? [{ id: p.concept_id, title: p.conceptTitle }] : [],
      }),
    })
  for (const r of x.remarks) {
    items.push({
      at: r.created_at,
      key: `r${r.id}`,
      streams: ['operations'],
      sel: sel(`r${r.id}`, r.created_at, 'remark', r.body, {
        works: r.batchWorks ?? (r.oeuvreId != null ? [{ id: r.oeuvreId, title: r.workTitle, thumb: r.workThumb }] : []),
        concepts: r.conceptId ? [{ id: r.conceptId, title: r.conceptTitle }] : [],
      }),
      node: (
        <article data-testid={`js-remark-${r.id}`} style={cardStyle}>
          <div style={metaStyle}>
            <span>{time(r.created_at)}</span>
            <span style={{ color: 'var(--ac)' }}>{t('js_kind_remark')}</span>
            <span>{t('js_remark_on')}</span>
            {r.batchWorks && r.batchWorks.length > 1 ? (
              <span data-testid={`js-remark-batch-${r.id}`}>{t('js_remark_batch_n').replace('{n}', String(r.batchWorks.length))}</span>
            ) : r.oeuvreId != null ? <WorkRef id={r.oeuvreId} href={workHref(r.oeuvreId)} style={{ color: 'var(--ac)' }} /> : r.conceptTitle ? <span>✦ {r.conceptTitle}</span> : null}
            {r.author !== '—' ? <span>· {r.author}</span> : null}
          </div>
          <div style={textStyle}>
            <LinkedText line text={r.body} />
          </div>
          {r.batchWorks && r.batchWorks.length > 1 ? (
            <details style={{ fontSize: 13, color: 'var(--tx2)' }}>
              <summary style={{ cursor: 'pointer', minHeight: 44, display: 'flex', alignItems: 'center' }}>{t('js_remark_batch_list')}</summary>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {r.batchWorks.map((w) => <WorkRef key={w.id} id={w.id} href={workHref(w.id)} style={{ color: 'var(--ac)' }} />)}
              </div>
            </details>
          ) : null}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {r.imageKey && imageUrl(r.imageKey) ? <img src={imageUrl(r.imageKey) as string} alt="" loading="lazy" style={{ display: 'block', maxWidth: '100%', maxHeight: 260, borderRadius: 8 }} /> : null}
        </article>
      ),
    })
  }
  for (const k of x.creation) {
    items.push({
      at: k.created_at,
      key: `k${k.id}`,
      streams: ['creation'],
      sel: sel(`k${k.id}`, k.created_at, 'creation', [k.title, k.body].filter(Boolean).join(' — '), { works: k.works.map((id) => ({ id, title: null, thumb: null })) }),
      node: (
        <article data-testid={`js-creation-${k.id}`} style={cardStyle}>
          <div style={metaStyle}>
            <span>{time(k.created_at)}</span>
            <span style={{ color: 'var(--ac)' }}>{t('js_kind_creation')}</span>
            {k.author !== '—' ? <span>· {k.author}</span> : null}
          </div>
          {k.title ? <div style={{ ...textStyle, fontWeight: 600, marginBottom: 0 }}>{k.title}</div> : null}
          {k.body ? (
            <div style={textStyle}>
              <LinkedText line text={k.body} />
            </div>
          ) : null}
          {k.works.length ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {k.works.map((w) => (
                <WorkRef key={w} id={w} href={workHref(w)} style={chipStyle} />
              ))}
            </div>
          ) : null}
        </article>
      ),
    })
  }
  // Ideas planted, moved, reworked or grafted that day: one « Idées » card per session, at its first change
  // (Pem 2026-11-29, JournalIdeaLines.mockup.html).
  for (const sess of ideaSessions(x.ideaChanges ?? [])) {
    items.push({ at: sess.first, key: sess.key, streams: ['creation'], node: <IdeaSessionCard s={sess} time={time} /> })
  }
  // « ✓ Fait » — an « À faire » reminder ticked that day (Pem 2026-11-30); the line it came from keeps its own day.
  for (const dn of x.todoDone ?? []) {
    items.push({
      at: dn.at, key: dn.key, streams: ['operations'],
      node: (
        <article data-testid={`js-${dn.key}`} style={{ ...cardStyle, padding: '8px 12px' }}>
          <div style={metaStyle}>{time(dn.at)} · {t('todo_done_line')}</div>
          <div style={{ ...textStyle, margin: '4px 0 0', color: 'var(--tx2)' }}><LinkedText line text={dn.text} /></div>
        </article>
      ),
    })
  }
  items.sort((a, b) => a.at.localeCompare(b.at))

  // Works photographed in field sessions, and works changed (admin): one card each, after the notes.
  const photographed = who ? [] : d.sessionWorks
  // Streams by kind (StreamColours.md §3). « Œuvres ajoutées » is creation; a moment with a person is business.
  const CREATION: Stream[] = ['creation']
  const momentsAdded = (x.moments ?? []).filter((m) => m.kind === 'work_added')
  const momentsPeople = (x.moments ?? []).filter((m) => m.kind !== 'work_added')
  // One edge per scan and per research note (each carries its own colour; a research note is « Opérations » by kind).
  const scanEdges = (x.scans ?? []).map((s) => ({ id: s.id, edge: edgeOf({ document: s.id }, [], s.marks) }))
  const researchEdges = (x.research ?? []).map((n) => ({ id: n.id, edge: edgeOf({ document: n.id }, ['operations'], n.marks) }))
  const edgeById = new Map([...scanEdges, ...researchEdges].map((r) => [r.id, r.edge]))
  const wrapDoc = (id: string, node: ReactNode) => {
    const e = edgeById.get(id)
    return e ? (
      <StreamEdge streams={e.streams} guessed={e.guessed} waiting={e.waiting} edit={e.edit} on={streamsOn}>
        {node}
      </StreamEdge>
    ) : (
      node
    )
  }
  const parts: boolean[] = [
    ...(photographed.length ? [streamShown(CREATION, streamsOn)] : []),
    ...items.map((i) => streamShown(i.edge?.streams ?? i.streams ?? [], streamsOn)),
    ...(x.changes.length ? [streamShown(CREATION, streamsOn)] : []),
    ...researchEdges.map((r) => streamShown(r.edge.streams, streamsOn)),
    ...scanEdges.map((r) => streamShown(r.edge.streams, streamsOn)),
    ...(x.readings?.length ? [streamShown(CREATION, streamsOn)] : []),
    ...(momentsAdded.length ? [streamShown(CREATION, streamsOn)] : []),
    ...(momentsPeople.length ? [streamShown(['business'], streamsOn)] : []),
  ]
  const allFiltered = parts.length > 0 && !parts.some(Boolean)
  return (
    <div style={{ display: 'grid', gap: 10, padding: '10px 0 22px' }}>
      {who && parts.length === 0 ? (
        <p data-testid={`js-day-who-none-${d.day}`} style={{ margin: 0, fontSize: 12, color: 'var(--tx3)' }}>{t('sp_who_none')}</p>
      ) : null}
      {allFiltered ? (
        <p data-testid={`js-day-filtered-${d.day}`} style={{ margin: 0, fontSize: 12, color: 'var(--tx3)' }}>{t('js_streams_none')}</p>
      ) : null}
      {photographed.length ? (
        <StreamEdge streams={CREATION} on={streamsOn}>
        <article
          data-testid={`js-session-${d.day}`}
          onClickCapture={
            onSelect
              ? () =>
                  onSelect(
                    sel(`s${d.day}`, `${d.day}T00:00:00Z`, 'session', '', {
                      works: photographed.filter((w) => w.id != null).map((w) => ({ id: w.id as number, title: w.title, thumb: w.thumb })),
                    }),
                  )
              : undefined
          }
          style={{ ...cardStyle, ...(selectedKey === `s${d.day}` ? { boxShadow: '0 0 0 2px var(--ac)' } : {}) }}
        >
          <div style={metaStyle}>
            <span style={{ color: 'var(--ac)' }}>{t('js_kind_works')}</span>
            <span>{photographed.length === 1 ? t('js_photographed_one') : t('js_photographed_n').replace('{n}', String(photographed.length))}</span>
            {/* The day's session tools live on the old day screen (delete a photo or a line, before / after, details,
                « + séance »): an explicit address, a full load, never remembered (Pem « Link from the stream »). */}
            {seanceLink ? (
              <a href={`/atelier/journal?seance=${d.day}`} data-testid={`js-session-open-${d.day}`} title={t('jd_seance_open_sub')} style={{ marginLeft: 'auto', color: 'var(--ac)', textDecoration: 'none', whiteSpace: 'nowrap' }}>
                {t('jd_seance_open')}
              </a>
            ) : null}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
            {photographed.map((w) =>
              w.id != null ? (
                <WorkRef key={w.key} id={w.id} href={workHref(w.id)} style={chipStyle} />
              ) : (
                <span key={w.key} style={{ ...chipStyle, padding: '2px 9px' }}>{w.title ?? '…'}</span>
              ),
            )}
          </div>
        </article>
        </StreamEdge>
      ) : null}
      {items.map((i) => (
        <StreamEdge key={i.key} streams={i.edge?.streams ?? i.streams ?? []} guessed={i.edge?.guessed} waiting={i.edge?.waiting} edit={i.edge?.edit} on={streamsOn}>
        <div
          onClickCapture={onSelect && i.sel ? () => onSelect(i.sel as JournalSelection) : undefined}
          style={selectedKey === i.key ? { borderRadius: 11, boxShadow: '0 0 0 2px var(--ac)' } : undefined}
        >
          {i.node}
        </div>
        </StreamEdge>
      ))}
      {x.changes.length ? (
        <StreamEdge streams={CREATION} on={streamsOn}>
        <article data-testid={`js-changes-${d.day}`} style={cardStyle}>
          <div style={metaStyle}>
            <span style={{ color: 'var(--ac)' }}>{t('js_kind_changes')}</span>
          </div>
          <ul style={{ listStyle: 'none', margin: '6px 0 0', padding: 0, display: 'grid', gap: 4, fontSize: 13 }}>
            {(allChanges ? x.changes : x.changes.slice(0, 8)).map((c) => (
              <li key={c.oeuvre_id} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <AuthorBadges authors={c.by} />
                <WorkRef id={c.oeuvre_id} href={workHref(c.oeuvre_id)} style={{ color: 'var(--ac)' }} />
                <span style={{ color: 'var(--tx3)' }}>{c.fields.map((f) => versionFieldLabel(f, t as never)).join(', ')}</span>
              </li>
            ))}
          </ul>
          {x.changes.length > 8 ? (
            <button type="button" className="btn ghost sm" onClick={() => setAllChanges((v) => !v)} style={{ minHeight: 44, marginTop: 6 }}>
              {allChanges ? t('js_changes_less') : t('js_changes_more').replace('{n}', String((x.changedWorks ?? x.changes.length) - 8))}
            </button>
          ) : null}
          {(allChanges || x.changes.length <= 8) && (x.changedWorks ?? 0) > x.changes.length ? (
            <p style={{ margin: '6px 0 0', fontSize: 12, color: 'var(--tx3)' }}>{t('js_changes_rest').replace('{n}', String((x.changedWorks ?? 0) - x.changes.length))}</p>
          ) : null}
        </article>
        </StreamEdge>
      ) : null}
      {researchEdges.some((r) => streamShown(r.edge.streams, streamsOn)) ? (
        <JournalDayResearch notes={x.research?.filter((n) => streamShown(edgeById.get(n.id)?.streams ?? [], streamsOn))} wrap={(n, line) => wrapDoc(n.id, line)} isAdmin={x.isAdmin} onChanged={() => void rf()} />
      ) : null}
      {scanEdges.some((r) => streamShown(r.edge.streams, streamsOn)) ? (
        <JournalDayScans scans={x.scans?.filter((sc) => streamShown(edgeById.get(sc.id)?.streams ?? [], streamsOn))} isAdmin={x.isAdmin} wrap={(sc, card) => wrapDoc(sc.id, card)} />
      ) : null}
      {x.readings?.length ? (
        <StreamEdge streams={CREATION} on={streamsOn}>
          <JournalDayReadings readings={x.readings} />
        </StreamEdge>
      ) : null}
      {momentsAdded.length ? (
        <StreamEdge streams={CREATION} on={streamsOn}>
          <JournalDayMoments moments={momentsAdded} />
        </StreamEdge>
      ) : null}
      {momentsPeople.length ? (
        <StreamEdge streams={['business']} on={streamsOn}>
          <JournalDayMoments moments={momentsPeople} />
        </StreamEdge>
      ) : null}
      {after}
    </div>
  )
}

/* ───────────────────────────── the stream ───────────────────────────── */

const dividerStyle = (narrow: boolean): CSSProperties => ({
  position: 'sticky',
  // Below JournalPhone's pinned header when there is one (it sets --js-sticky-top); 0 on the desk.
  top: 'var(--js-sticky-top, 0px)',
  zIndex: 3,
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  width: '100%',
  padding: narrow ? '10px 12px 8px' : '10px 0 8px',
  border: 0,
  borderBottom: '1px solid var(--bd)',
  background: 'color-mix(in srgb, var(--bg0) 94%, transparent)',
  backdropFilter: 'blur(6px)',
  color: 'var(--tx)',
  cursor: 'pointer',
  textAlign: 'left',
  font: 'inherit',
  minHeight: 44,
})

const lineStyle = (narrow: boolean): CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  width: '100%',
  padding: narrow ? '10px 12px' : '9px 0',
  border: 0,
  borderBottom: '1px solid var(--bd)',
  background: 'none',
  color: 'var(--tx)',
  cursor: 'pointer',
  textAlign: 'left',
  font: 'inherit',
  minHeight: 44,
})

function shiftDay(day: string, n: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
}

/** The element that scrolls the stream: the window on the phone, a pane on the desk. */
function scrollerOf(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY
    if ((y === 'auto' || y === 'scroll') && p.scrollHeight > p.clientHeight) return p
  }
  return null
}

/** Fresh copies of days replace the shown ones; days not shown yet are added; newest first. */
function mergeDays(cur: JournalStreamDay[], fresh: JournalStreamDay[]): JournalStreamDay[] {
  const byDay = new Map(fresh.map((d) => [d.day, d]))
  const merged = cur.map((d) => byDay.get(d.day) ?? d)
  for (const d of fresh) if (!cur.some((c) => c.day === d.day)) merged.push(d)
  return merged.sort((a, b) => b.day.localeCompare(a.day))
}

export function JournalStream({
  initial,
  narrow,
  scale: scaleProp,
  onScaleChange,
  onSelect,
  selectedKey,
  jumpTo,
  todayExtra,
  refreshSignal,
  refreshDaySignal,
  editPhotoId,
  dayTop,
  barTools,
  barBox,
}: {
  initial: JournalStreamPage
  narrow: boolean
  /** Desk: a card clicked → the rail. */
  onSelect?: (s: JournalSelection) => void
  selectedKey?: string | null
  /** Desk « aller au » date: open the stream at that day (changes of the value trigger it). */
  jumpTo?: string | null
  /** Desk: under today's cards (the composer). */
  todayExtra?: ReactNode
  /** Bump to read today again (after the composer wrote). */
  refreshSignal?: number
  /** Desk: read one day again (an image pasted or dropped onto it); a new object each time. */
  refreshDaySignal?: { day: string } | null
  /** Desk: the photo just added — its text box opens. */
  editPhotoId?: string | null
  /** Desk: under a day's divider (the « Sur ce PC » chip and strip). */
  dayTop?: (day: string) => ReactNode
  /** Desk (Kaizen #44): beside the switches in the bar pinned at the top of the stream (the Test switch and « + »),
   *  and under it when opened (today's writing box). */
  barTools?: ReactNode
  barBox?: ReactNode
  /** Desk: the scale switch lives in the toolbar and drives this. Phone: pinch drives it. */
  scale?: Scale
  onScaleChange?: (s: Scale) => void
}) {
  const { t, dayLong, month } = useFormat()
  const [days, setDays] = useState<JournalStreamDay[]>(initial.days)
  const [next, setNext] = useState<string | null>(initial.next)
  // After a jump to a past day the stream no longer starts at today: `newerFrom` is the newest day read, and scrolling up
  // reads the days after it again (Pem 2026-11-29: from 29/10 he could not scroll forward into November). null = at today.
  const [newerFrom, setNewerFrom] = useState<string | null>(null)
  const newerFromRef = useRef<string | null>(null)
  newerFromRef.current = newerFrom
  // The bar pinned at the top of the stream (Kaizen #44, StreamColours2.mockup.html §2–3): its height moves the day
  // dividers' sticky top under it; « ↑ » shows once the stream is scrolled (or starts at a past day).
  const [barH, setBarH] = useState(0)
  const [scrolled, setScrolled] = useState(false)
  const [loadingNewer, setLoadingNewer] = useState(false)
  const [newerFailed, setNewerFailed] = useState(false)
  // Bumped by each jump: a newer-days read started before it is dropped when it lands.
  const stretch = useRef(0)
  const topSentinel = useRef<HTMLDivElement>(null)
  // Days added above the reader keep what is on screen in place. Where the browser anchors by itself (Chrome) the day
  // has not moved once measured and nothing is done; Safari does not, and this does it.
  const anchor = useRef<{ id: string; top: number } | null>(null)
  const keepAnchor = (day: string | undefined) => {
    const el = day ? document.getElementById(`js-day-${day}`) : null
    anchor.current = el ? { id: el.id, top: el.getBoundingClientRect().top } : null
  }
  useLayoutEffect(() => {
    const a = anchor.current
    if (!a) return
    anchor.current = null
    const el = document.getElementById(a.id)
    if (!el) return
    const delta = el.getBoundingClientRect().top - a.top
    if (!delta) return
    const box = scrollerOf(el)
    if (box) box.scrollTop += delta
    else window.scrollBy(0, delta)
  }, [days])
  // The page's fresh copy (a write or a voice note saved on the phone re-reads the page): merged in, never ignored.
  const shownInitial = useRef(initial)
  useEffect(() => {
    if (shownInitial.current === initial) return
    shownInitial.current = initial
    // Reading a past stretch: only the days shown are replaced (the newest come back as Pem scrolls up, without a gap).
    setDays((cur) => mergeDays(cur, newerFromRef.current ? initial.days.filter((d) => cur.some((c) => c.day === d.day)) : initial.days))
  }, [initial])
  // A note just written lands at the bottom of its day (oldest first): once its card shows, bring it into view and
  // mark it a moment. Given up after 15 s (a day folded, a stream switched off).
  const [savedId, setSavedId] = useState<{ id: number; at: number } | null>(null)
  useEffect(() => {
    const on = (ev: Event) => {
      const id = Number((ev as CustomEvent<number>).detail)
      if (Number.isFinite(id)) setSavedId({ id, at: Date.now() })
    }
    window.addEventListener(JOURNAL_ENTRY_SAVED_EVENT, on)
    return () => window.removeEventListener(JOURNAL_ENTRY_SAVED_EVENT, on)
  }, [])
  useEffect(() => {
    if (!savedId) return
    if (Date.now() - savedId.at > 15000) {
      setSavedId(null)
      return
    }
    const el = document.querySelector<HTMLElement>(`[data-testid="js-entry-${savedId.id}"]`)
    if (!el) return
    setSavedId(null)
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.animate?.([{ boxShadow: '0 0 0 3px var(--ac)' }, { boxShadow: '0 0 0 3px var(--ac)', offset: 0.7 }, { boxShadow: '0 0 0 0 transparent' }], { duration: 2200 })
  }, [savedId, days])
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [folded, setFolded] = useState<Set<string>>(() => new Set())
  // The three stream switches (StreamColours.md): all on at first paint, then what this device kept.
  const [streamsOn, setStreamsOn] = useState<Set<Stream>>(() => new Set(STREAMS))
  useEffect(() => setStreamsOn(readStreamsOn()), [])
  // « Tous · Moi · <person> » (Kaizen #43): kept on this device like the colours. A person no longer in the team falls
  // back to « Tous ».
  const me = initial.me ?? null
  const team = useMemo(() => initial.team ?? [], [initial.team])
  const [who, setWho] = useState<string | null>(null)
  useEffect(() => {
    const kept = readStreamWho()
    setWho(kept && (kept === me || team.some((p) => p.id === kept)) ? kept : null)
  }, [me, team])
  const pickWho = (id: string | null) => {
    setWho(id)
    keepStreamWho(id)
  }
  const toggleStream = (s: Stream) =>
    setStreamsOn((cur) => {
      const n = new Set(cur)
      if (n.has(s)) n.delete(s)
      else n.add(s)
      keepStreamsOn(n)
      return n
    })
  const [ownScale, setOwnScale] = useState<Scale>(0)
  const scale = scaleProp ?? ownScale
  const setScale = useCallback(
    (s: Scale) => {
      const v = Math.max(0, Math.min(2, s)) as Scale
      if (onScaleChange) onScaleChange(v)
      else setOwnScale(v)
    },
    [onScaleChange],
  )
  const [lines, setLines] = useState<{ grain: 'day' | 'month'; rows: JournalScaleRow[] } | null>(null)
  const [pending, startTransition] = useTransition()
  const sentinel = useRef<HTMLDivElement>(null)
  const isAdmin = initial.isAdmin
  const today = initial.today

  const loadMore = useCallback(async () => {
    if (!next || loading) return
    setLoading(true)
    setFailed(false)
    try {
      const res = await fetch(`/api/journal/stream?before=${next}&days=5`, { cache: 'no-store' })
      if (!res.ok) throw new Error(String(res.status))
      const page = (await res.json()) as JournalStreamPage
      setDays((cur) => [...cur, ...page.days.filter((d) => !cur.some((c) => c.day === d.day))])
      setNext(page.next)
      // eslint-disable-next-line pem-i18n/no-silent-catch -- shown: the footer turns into « réessayer »
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [next, loading])

  useEffect(() => {
    if (scale !== 0) return
    const el = sentinel.current
    if (!el) return
    const io = new IntersectionObserver((ents) => {
      if (ents.some((e) => e.isIntersecting)) void loadMore()
    }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [loadMore, scale])

  // After an action: read that one day again and put it in place (a save returns the one thing that changed).
  const refreshDay = useCallback(async (day: string) => {
    try {
      const res = await fetch(`/api/journal/stream?day=${day}`, { cache: 'no-store' })
      if (!res.ok) return
      const page = (await res.json()) as JournalStreamPage
      const fresh = page.days.find((d) => d.day === day)
      setDays((cur) => (fresh ? cur.map((d) => (d.day === day ? fresh : d)) : cur))
      // eslint-disable-next-line pem-i18n/no-silent-catch -- the action itself succeeded; the next scroll shows the day
    } catch {
      /* the next scroll or reload shows it */
    }
  }, [])

  // After captures waiting on the phone were sent: read the newest days again, and each day a photo landed on
  // (dropped on an older day: it shows there, not only after a reload). A day older than the oldest one shown is
  // left to the scroll, so no gap opens in the stream.
  const reloadTop = useCallback(async (sentDays: string[] = []) => {
    try {
      const res = await fetch('/api/journal/stream?days=5', { cache: 'no-store' })
      if (!res.ok) return
      const page = (await res.json()) as JournalStreamPage
      const extra: JournalStreamDay[] = []
      for (const day of sentDays) {
        if (page.days.some((d) => d.day === day)) continue
        const r = await fetch(`/api/journal/stream?day=${day}`, { cache: 'no-store' })
        if (!r.ok) continue
        const one = ((await r.json()) as JournalStreamPage).days.find((d) => d.day === day)
        if (one) extra.push(one)
      }
      setDays((cur) => {
        const oldest = cur.length ? cur[cur.length - 1].day : ''
        const fresh = [...page.days, ...extra.filter((d) => d.day >= oldest)]
        // Reading a past stretch: replace the days shown, add none (the newer ones come back as Pem scrolls up, without a gap).
        return mergeDays(cur, newerFromRef.current ? fresh.filter((d) => cur.some((c) => c.day === d.day)) : fresh)
      })
      // eslint-disable-next-line pem-i18n/no-silent-catch -- the captures were sent; the next scroll shows them
    } catch {
      /* shown on the next read */
    }
  }, [])

  const run = useCallback(
    (fn: Act, done?: string, day?: string) => {
      startTransition(async () => {
        const res = await fn()
        if ('error' in res) {
          toast.error(res.error === 'admin_only' ? t('je_voice_delete_admin') : t('je_err_fmt').replace('{msg}', res.error))
          return
        }
        if (done) toast.success(done)
        if (day) await refreshDay(day)
      })
    },
    [refreshDay, t],
  )

  // « Mois » / « Années »: counts asked of the database.
  useEffect(() => {
    if (scale === 0) return
    const grain = scale === 1 ? 'day' : 'month'
    if (lines?.grain === grain) return
    let alive = true
    void fetch(`/api/journal/stream?grain=${grain}&limit=${grain === 'day' ? 120 : 60}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: { rows: JournalScaleRow[] }) => {
        if (alive) setLines({ grain, rows: j.rows })
      })
      .catch(() => {
        if (alive) toast.error(t('js_load_error'))
      })
    return () => {
      alive = false
    }
  }, [scale, lines, t])

  // Phone: two-finger pinch in → wider scale (days → months → years); out → back.
  const pinch = useRef<number | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // The bar's height (StickyBar takes no ref): found by its test id; on the phone in Month / Year it shows once scrolled.
    const el = rootRef.current?.querySelector<HTMLElement>('[data-testid="js-stream-bar"]')
    if (!el) {
      setBarH(0)
      return
    }
    const ro = new ResizeObserver(() => setBarH(el.offsetHeight))
    ro.observe(el)
    setBarH(el.offsetHeight)
    return () => ro.disconnect()
  }, [scale, narrow, scrolled])
  useEffect(() => {
    // The element that scrolls: the desk's pane, or the window on the phone (found by its style, whatever its height).
    let box: HTMLElement | null = null
    for (let p = rootRef.current?.parentElement ?? null; p; p = p.parentElement) {
      const y = getComputedStyle(p).overflowY
      if (y === 'auto' || y === 'scroll') {
        box = p
        break
      }
    }
    const read = () => setScrolled((box ? box.scrollTop : window.scrollY) > 300)
    const target: HTMLElement | Window = box ?? window
    target.addEventListener('scroll', read, { passive: true })
    read()
    return () => target.removeEventListener('scroll', read)
  }, [])
  useEffect(() => {
    if (!narrow) return
    const el = rootRef.current
    if (!el) return
    const dist = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY)
    const start = (e: TouchEvent) => {
      if (e.touches.length === 2) pinch.current = dist(e)
    }
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 2 || pinch.current == null) return
      const d = dist(e)
      if (d < pinch.current * 0.7) {
        setScale((scale + 1) as Scale)
        pinch.current = null
      } else if (d > pinch.current * 1.4) {
        setScale((scale - 1) as Scale)
        pinch.current = null
      }
    }
    const end = () => {
      pinch.current = null
    }
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: true })
    el.addEventListener('touchend', end)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
    }
  }, [narrow, scale, setScale])

  // Opening a day from « Mois »: back to the cards, starting at that day.
  const openDay = useCallback(
    async (day: string) => {
      setScale(0)
      if (days.some((d) => d.day === day)) {
        requestAnimationFrame(() => document.getElementById(`js-day-${day}`)?.scrollIntoView({ block: 'start' }))
        return
      }
      const after = new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
      const res = await fetch(`/api/journal/stream?before=${after}&days=5`, { cache: 'no-store' }).catch(() => null)
      if (!res?.ok) return
      const page = (await res.json()) as JournalStreamPage
      // The PC tray offers photos for days that hold nothing yet (Kaizen #87: « nothing on the day »): that day gets
      // its (empty) section so the tray strip has a place to sit.
      const pageDays =
        dayTop && day <= today && page.days[0]?.day !== day
          ? [{ day, counts: { bucket: day, entries: 0, voices: 0, photos: 0, remarks: 0, creation: 0, proposals: 0, sessionWorks: 0 }, extras: { isAdmin: page.isAdmin, entries: [], changes: [], voices: [], creation: [], conceptOptions: [], inspirations: [], remarks: [] }, sessionWorks: [] } as JournalStreamDay, ...page.days]
          : page.days
      stretch.current += 1
      setDays(pageDays)
      setNext(page.next)
      const top = pageDays[0]?.day ?? day
      setNewerFrom(top < today ? top : null)
      setNewerFailed(false)
      // The desk scrolls its own pane, the phone the window.
      const box = scrollerOf(rootRef.current)
      if (box) box.scrollTop = 0
      else window.scrollTo({ top: 0 })
    },
    [days, setScale, today, dayTop],
  )

  // Scrolling up from a past stretch: the next 13 days after the newest one read (a window of 13 days holds at most 13
  // days, so one page of 14 leaves no gap); an empty window moves the mark on and the observer asks again.
  const loadNewer = useCallback(async () => {
    const from = newerFrom
    if (!from || loadingNewer) return
    setLoadingNewer(true)
    setNewerFailed(false)
    const mine = stretch.current
    try {
      const upper = shiftDay(from, 14)
      const atTop = upper > today
      const res = await fetch(atTop ? '/api/journal/stream?days=14' : `/api/journal/stream?before=${upper}&days=14`, { cache: 'no-store' })
      if (!res.ok) throw new Error(String(res.status))
      const page = (await res.json()) as JournalStreamPage
      if (mine !== stretch.current) return
      const fresh = page.days.filter((d) => d.day > from)
      if (fresh.length) {
        setDays((cur) => {
          keepAnchor(cur[0]?.day)
          return mergeDays(cur, fresh)
        })
      }
      setNewerFrom(atTop ? null : shiftDay(from, 13))
      // eslint-disable-next-line pem-i18n/no-silent-catch -- shown: the top button says so and asks again
    } catch {
      setNewerFailed(true)
    } finally {
      setLoadingNewer(false)
    }
  }, [newerFrom, loadingNewer, today])

  // « ↑ » and the bar's date: back to today. After a jump the stream starts at a past day: today's first page is read
  // again (as the stream opens), then the top.
  const goTop = useCallback(async () => {
    if (newerFromRef.current) {
      const res = await fetch('/api/journal/stream?days=5', { cache: 'no-store' }).catch(() => null)
      if (res?.ok) {
        const page = (await res.json()) as JournalStreamPage
        stretch.current += 1
        setDays(page.days)
        setNext(page.next)
        setNewerFrom(null)
        setNewerFailed(false)
      }
    }
    const box = scrollerOf(rootRef.current)
    if (box) box.scrollTo({ top: 0, behavior: 'smooth' })
    else window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  useEffect(() => {
    // Not while a ring waits (a move just landed): the newer days come once the entry is in view.
    if (scale !== 0 || !newerFrom || savedId || newerFailed) return
    const el = topSentinel.current
    if (!el) return
    const io = new IntersectionObserver((ents) => {
      if (ents.some((e) => e.isIntersecting)) void loadNewer()
    }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [loadNewer, scale, newerFrom, savedId, newerFailed])

  // After « Placer sur un autre jour »: the stream goes to that day and rings the entry (the same scroll and ring as a
  // note just written). A day not shown is opened like a jump; a folded one is unfolded.
  const goToEntry = useCallback(
    async (id: number, day: string) => {
      setFolded((cur) => {
        if (!cur.has(day)) return cur
        const n = new Set(cur)
        n.delete(day)
        return n
      })
      if (days.some((d) => d.day === day)) await refreshDay(day)
      else await openDay(day)
      setSavedId({ id, at: Date.now() })
    },
    [days, refreshDay, openDay],
  )

  useEffect(() => {
    if (jumpTo && /^\d{4}-\d{2}-\d{2}$/.test(jumpTo)) void openDay(jumpTo)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTo])
  useEffect(() => {
    if (refreshSignal) void refreshDay(today)
  }, [refreshSignal, refreshDay, today])
  useEffect(() => {
    if (refreshDaySignal) void refreshDay(refreshDaySignal.day)
  }, [refreshDaySignal, refreshDay])

  // Back on the page after 20 s or more away (another app, another tab — Pem 2026-11-29: a deletion made elsewhere only
  // showed after a forced reload): read the days on screen again in one page of 14, put each in place, and drop the
  // shown days of that stretch that came back empty. Days below the stretch are left to the next scroll; today stays.
  const daysRef = useRef(days)
  daysRef.current = days
  const hiddenAt = useRef<number | null>(null)
  useEffect(() => {
    const reread = async () => {
      const cur = daysRef.current
      if (!cur.length) return
      const from = newerFromRef.current
      const mine = stretch.current
      try {
        const res = await fetch(from ? `/api/journal/stream?before=${shiftDay(cur[0].day, 1)}&days=14` : '/api/journal/stream?days=14', { cache: 'no-store' })
        if (!res.ok) return
        const page = (await res.json()) as JournalStreamPage
        if (mine !== stretch.current) return
        // Fewer than 14 days back = the read went to the very first day; else it covers down to its oldest day.
        const floor = page.days.length < 14 ? '' : page.days[page.days.length - 1].day
        const oldestShown = daysRef.current[daysRef.current.length - 1]?.day ?? ''
        const freshByDay = new Map(page.days.map((d) => [d.day, d]))
        setDays((now) => {
          const kept = now.filter((d) => d.day < floor || freshByDay.has(d.day) || d.day === today)
          // New days only inside what is shown: none below the oldest one (the scroll cursor stays right), none above a past stretch.
          const fresh = page.days.filter((d) => d.day >= oldestShown && (!from || d.day <= now[0]?.day))
          return mergeDays(kept, fresh)
        })
        // eslint-disable-next-line pem-i18n/no-silent-catch -- nothing was asked: the page keeps what it shows, the next action re-reads
      } catch {
        /* the page keeps what it shows */
      }
    }
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt.current = Date.now()
        return
      }
      const since = hiddenAt.current
      hiddenAt.current = null
      if (since != null && Date.now() - since >= 20_000) void reread()
    }
    // iOS can restore the page from its back-forward cache without a visibility change.
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) void reread()
    }
    // Entries left several days at once (the Test purge, TestStamp.md step 4): the same read of the days shown.
    const onChanged = () => void reread()
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pageshow', onShow)
    window.addEventListener(JOURNAL_DAYS_CHANGED_EVENT, onChanged)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pageshow', onShow)
      window.removeEventListener(JOURNAL_DAYS_CHANGED_EVENT, onChanged)
    }
  }, [today])

  const thumbsCount = narrow ? 3 : 4
  const toggleFold = (day: string) =>
    setFolded((cur) => {
      const n = new Set(cur)
      if (n.has(day)) n.delete(day)
      else n.add(day)
      return n
    })

  const dayView = useMemo(
    () =>
      days.map((d) => {
        const works = dayWorks(d)
        const isToday = d.day === today
        const empty = !d.extras.entries.length && !d.extras.voices.length && !d.extras.inspirations.length && !d.extras.remarks.length && !d.extras.creation.length && !d.sessionWorks.length && !d.extras.changes.length && !(d.extras.ideaChanges ?? []).length && !(d.extras.moments?.length ?? 0) && !(d.extras.scans?.length ?? 0) && !(d.extras.readings?.length ?? 0) && !(d.extras.research?.length ?? 0) && !(d.extras.todoDone?.length ?? 0)
        return (
          <section key={d.day} id={`js-day-${d.day}`} data-testid={`js-day-${d.day}`} style={{ scrollMarginTop: 'var(--js-sticky-top, 0px)' }}>
            <button type="button" aria-expanded={!folded.has(d.day)} aria-label={t('js_fold')} onClick={() => toggleFold(d.day)} style={dividerStyle(narrow)} data-testid={`js-divider-${d.day}`}>
              <span style={{ fontWeight: 600, whiteSpace: 'nowrap', color: isToday ? 'var(--ac)' : 'var(--tx)' }}>
                {/* Phone: the date in numbers, short enough for the heading (Pem 2026-11-29: « so that I know today is the 29th »). */}
                {isToday ? `${t('js_today')} · ${narrow ? `${d.day.slice(8, 10)}/${d.day.slice(5, 7)}` : dayLong(d.day, today)}` : dayLong(d.day, today)}
              </span>
              <span style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                {works.slice(0, thumbsCount).map((w) => (
                  <Thumb key={w.id} file={w.thumb} />
                ))}
                {works.length > thumbsCount ? <span style={{ fontSize: 11, color: 'var(--tx3)' }}>+{works.length - thumbsCount}</span> : null}
              </span>
              <span style={{ marginLeft: 'auto', color: 'var(--tx3)', fontSize: 12, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{countsLine(d.counts, d.extras.changedWorks ?? d.extras.changes.length, (d.extras.ideaChanges ?? []).length, d.extras.todoDone?.length ?? 0)}</span>
            </button>
            {isToday && !folded.has(d.day) ? (
              <div style={{ padding: narrow ? '0 12px' : 0 }}>
                <OutboxBar onSent={(days) => void reloadTop(days)} />
                <QueuedCaptureCards onSent={(days) => void reloadTop(days)} />
              </div>
            ) : null}
            {dayTop && !folded.has(d.day) ? dayTop(d.day) : null}
            {folded.has(d.day) ? null : empty && isToday ? (
              <div style={{ padding: narrow ? '14px 12px 22px' : '14px 0 22px' }}>
                <p style={{ margin: 0, color: 'var(--tx3)', fontSize: 14 }}>{narrow || !todayExtra ? t('js_empty_today') : null}</p>
                {todayExtra}
              </div>
            ) : (
              <div style={{ padding: narrow ? '0 12px' : 0 }}>
                <DayCards
                  d={d}
                  isAdmin={isAdmin}
                  pending={pending}
                  refresh={refreshDay}
                  run={(fn, done) => run(fn, done, d.day)}
                  onSelect={onSelect}
                  selectedKey={selectedKey}
                  after={isToday ? todayExtra : null}
                  today={today}
                  reloadTop={reloadTop}
                  editPhotoId={editPhotoId}
                  streamsOn={streamsOn}
                  who={who}
                  onMoved={(id, day) => void goToEntry(id, day)}
                  seanceLink={isAdmin && !narrow}
                />
              </div>
            )}
          </section>
        )
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [days, folded, narrow, pending, isAdmin, today, selectedKey, todayExtra, onSelect, reloadTop, editPhotoId, dayTop, streamsOn, who, goToEntry],
  )

  return (
    <div
      ref={rootRef}
      data-testid="journal-stream"
      data-scale={scale}
      // Day dividers stick under the bar; the bar under the phone's pinned header (--js-head, set by JournalPhone).
      style={{ minWidth: 0, ['--js-sticky-top' as string]: `calc(var(--js-head, 0px) + ${barH}px)` }}
    >
      <CaptureQueueFlusher onSent={(days) => void reloadTop(days)} />
      {scale === 0 || !narrow || scrolled ? (
        // The shared pinned bar (Kaizen #44); here it sits under the phone's pinned header (--js-head, set by JournalPhone).
        <StickyBar testId="js-stream-bar" style={{ top: 'var(--js-head, 0px)', padding: narrow ? '4px 12px 8px' : '8px 0', display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            {!narrow ? (
              <button type="button" data-testid="js-bar-today" onClick={() => void goTop()} style={{ background: 'none', border: 0, padding: 0, font: 'inherit', fontWeight: 700, color: 'var(--tx)', cursor: 'pointer', whiteSpace: 'nowrap', minHeight: 36 }}>
                {dayLong(today, today)}
              </button>
            ) : null}
            {scale === 0 ? (
          <div role="group" aria-label={t('js_streams')} data-testid="js-streams" style={{ display: 'flex', gap: 6, flex: narrow ? 1 : '0 1 auto', minWidth: 0 }}>
            {STREAMS.map((s) => {
              const lit = streamsOn.has(s)
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={lit}
                  data-testid={`js-stream-${s}`}
                  onClick={() => toggleStream(s)}
                  style={{
                    flex: narrow ? 1 : '0 1 auto',
                    minWidth: 0,
                    minHeight: narrow ? 44 : 36,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    padding: narrow ? '0 6px' : '0 12px',
                    borderRadius: 22,
                    border: `1.5px solid ${lit ? STREAM_COLOUR[s] : 'var(--bd)'}`,
                    background: lit ? `color-mix(in srgb, ${STREAM_COLOUR[s]} 16%, transparent)` : 'none',
                    color: lit ? 'var(--tx)' : 'var(--tx3)',
                    font: 'inherit',
                    fontSize: 13,
                    fontWeight: lit ? 600 : 400,
                    cursor: 'pointer',
                  }}
                >
                  <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: '50%', flexShrink: 0, background: lit ? STREAM_COLOUR[s] : 'none', border: lit ? 0 : '1.5px solid var(--tx3)' }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t(narrow && s === 'operations' ? 'js_stream_operations_short' : `js_stream_${s}`)}</span>
                </button>
              )
            })}
          </div>
            ) : (
              <span style={{ flex: 1 }} />
            )}
            {!narrow ? <span style={{ flex: 1 }} /> : null}
            {scale === 0 ? barTools : null}
            {scrolled || newerFrom ? (
              <button
                type="button"
                data-testid="js-bar-top"
                aria-label={t('js_bar_top')}
                title={t('js_bar_top')}
                onClick={() => void goTop()}
                style={{ flexShrink: 0, width: narrow ? 44 : 36, minHeight: narrow ? 44 : 36, borderRadius: 999, border: '1px solid var(--ac)', background: 'none', color: 'var(--ac)', font: 'inherit', fontSize: 16, cursor: 'pointer' }}
              >
                ↑
              </button>
            ) : null}
          </div>
          {scale === 0 && me ? (
            // One row of names that scrolls sideways on the phone (StreamPrivate.mockup.html).
            <div role="group" aria-label={t('sp_who_aria')} data-testid="js-who" style={{ display: 'flex', gap: 6, overflowX: 'auto', minWidth: 0, scrollbarWidth: 'none', paddingBottom: 2 }}>
              {[{ id: null as string | null, label: t('sp_who_all') }, { id: me as string | null, label: t('sp_who_me') }, ...team.filter((p) => p.id !== me).map((p) => ({ id: p.id as string | null, label: p.name }))].map((c) => {
                const on = who === c.id
                return (
                  <button
                    key={c.id ?? 'all'}
                    type="button"
                    aria-pressed={on}
                    data-testid={`js-who-${c.id === null ? 'all' : c.id === me ? 'me' : c.id}`}
                    onClick={() => pickWho(c.id)}
                    style={{
                      flex: 'none',
                      minHeight: narrow ? 44 : 32,
                      padding: '0 12px',
                      borderRadius: 22,
                      border: `1px solid ${on ? 'var(--tx)' : 'var(--bd)'}`,
                      background: on ? 'var(--tx)' : 'none',
                      color: on ? 'var(--bg1)' : 'var(--tx2)',
                      font: 'inherit',
                      fontSize: 13,
                      fontWeight: on ? 600 : 400,
                      whiteSpace: 'nowrap',
                      cursor: 'pointer',
                    }}
                  >
                    {c.label}
                  </button>
                )
              })}
            </div>
          ) : null}
          {/* Kept mounted in Month / Year (hidden): a text typed in it is not lost. */}
          <div hidden={scale !== 0}>{barBox}</div>
        </StickyBar>
      ) : null}
      {scale === 0 ? (
        <>
          {newerFrom ? (
            <div ref={topSentinel} data-testid="js-newer" style={{ padding: 12, textAlign: 'center', fontSize: 12, color: 'var(--tx3)' }}>
              <button type="button" className="btn ghost sm" disabled={loadingNewer} onClick={() => void loadNewer()} style={{ minHeight: 44 }}>
                {loadingNewer ? t('js_loading') : newerFailed ? t('js_load_error') : t('js_newer_days')}
              </button>
            </div>
          ) : null}
          {dayView}
          <div ref={sentinel} style={{ padding: 16, textAlign: 'center', fontSize: 12, color: 'var(--tx3)' }}>
            {failed ? (
              <button type="button" className="btn ghost sm" onClick={() => void loadMore()} style={{ minHeight: 44 }}>
                {t('js_load_error')}
              </button>
            ) : next ? (
              t('js_loading')
            ) : (
              t('js_end')
            )}
          </div>
        </>
      ) : !lines || lines.grain !== (scale === 1 ? 'day' : 'month') ? (
        <p style={{ padding: 16, color: 'var(--tx3)', fontSize: 13 }}>{t('js_loading')}</p>
      ) : (
        <div>
          {lines.rows.map((r, i) => {
            const year = r.bucket.slice(0, 4)
            const newHead = scale === 1 ? i === 0 || lines.rows[i - 1].bucket.slice(0, 7) !== r.bucket.slice(0, 7) : i === 0 || lines.rows[i - 1].bucket.slice(0, 4) !== year
            const total = r.entries + r.voices + r.photos + r.remarks + r.creation
            return (
              <div key={r.bucket}>
                {newHead ? (
                  <div style={{ fontSize: 12, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--tx3)', padding: narrow ? '14px 12px 4px' : '14px 0 4px' }}>
                    {scale === 1 ? `${month(r.bucket)} ${year}` : year}
                  </div>
                ) : null}
                {scale === 1 ? (
                  <button type="button" style={lineStyle(narrow)} aria-label={t('js_open_day')} onClick={() => void openDay(r.bucket)} data-testid={`js-line-${r.bucket}`}>
                    <span style={{ width: narrow ? 88 : 110, flex: 'none', fontWeight: 600, fontSize: 13 }}>{r.bucket === today ? t('js_today') : dayLong(r.bucket, today)}</span>
                    <span style={{ display: 'flex', gap: 3 }}>
                      {(r.works ?? []).slice(0, thumbsCount).map((w) => (
                        <Thumb key={w.key} file={w.thumb} />
                      ))}
                    </span>
                    <span style={{ marginLeft: 'auto', color: 'var(--tx3)', fontSize: 12, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{countsLine(r)}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    style={lineStyle(narrow)}
                    aria-label={t('js_open_month')}
                    data-testid={`js-month-${r.bucket.slice(0, 7)}`}
                    onClick={() => {
                      setScale(1)
                      requestAnimationFrame(() => document.querySelector(`[data-testid^="js-line-${r.bucket.slice(0, 7)}"]`)?.scrollIntoView({ block: 'start' }))
                    }}
                  >
                    <span style={{ width: 72, flex: 'none', fontWeight: 600, fontSize: 13 }}>{month(r.bucket)}</span>
                    <span aria-hidden="true" style={{ height: 8, borderRadius: 4, background: 'var(--ac2)', width: Math.min(160, Math.max(2, total * 3)) }} />
                    <span style={{ marginLeft: 'auto', color: 'var(--tx3)', fontSize: 12, whiteSpace: 'nowrap' }}>{t('js_notes').replace('{n}', String(total))}</span>
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

/** Desk: the three-way scale switch for the toolbar. */
export function JournalScaleSwitch({ scale, onChange }: { scale: Scale; onChange: (s: Scale) => void }) {
  const { t } = useI18n()
  const labels = [t('js_scale_days'), t('js_scale_months'), t('js_scale_years')]
  return (
    <div role="group" aria-label={t('js_scale_aria')} style={{ display: 'inline-flex', border: '1px solid var(--bd2)', borderRadius: 8, overflow: 'hidden' }}>
      {labels.map((l, i) => (
        <button
          key={l}
          type="button"
          aria-pressed={scale === i}
          onClick={() => onChange(i as Scale)}
          style={{ background: scale === i ? 'var(--bg3)' : 'none', border: 0, padding: '6px 12px', minHeight: 36, cursor: 'pointer', color: scale === i ? 'var(--tx)' : 'var(--tx2)' }}
        >
          {l}
        </button>
      ))}
    </div>
  )
}
