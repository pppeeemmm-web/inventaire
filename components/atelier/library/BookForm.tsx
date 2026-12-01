'use client'

// The book form — one component for the book page (edit), « + Livre » (new) and a Journal line's « 📖 Livre » (new, linked
// to that line). It only passes the request to the door `saveBook` (`save_reading`) and says a refusal in words. The
// parent reads the dirty state (`onDirty`) to guard an unsaved close (hooks/useUnsavedCloseGuard).

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import { MAIN_ACTION_STYLE } from '@/lib/ui/main-action'
import DatedInput from '@/components/shared/DatedInput'
import { EMPTY_DATED, asPrecision, type Dated } from '@/lib/dated'
import { todayCalendarDayInParis } from '@/lib/session-calendar-day'
import { confirmIfSimilarContact } from '@/lib/contacts/similar-contact-warning'
import {
  ACQUISITIONS,
  READING_KINDS,
  READING_STATUSES,
  type Acquisition,
  type Book,
  type BookInput,
  type ReadingKind,
  type ReadingStatus,
} from '@/lib/library/books'
import { saveBook } from '@/app/atelier/(portal)/library/actions'
import { searchLinkTargets } from '@/app/atelier/(portal)/journal/link-targets'
import { coverNotes, coverTitle, type CoverReading } from '@/lib/library/cover-reading'
import { BookCoverField } from './BookCoverField'
import { AuthorField, type AuthorValue } from './AuthorField'
import { acquisitionLabel, kindLabel, libraryErrorText, statusLabel } from './library-ui'

type Draft = {
  title: string
  kind: ReadingKind
  status: ReadingStatus
  author: AuthorValue
  readOn: Dated
  acquisition: Acquisition | ''
  place: string
  url: string
  notes: string
  /** The cover photo kept on the book; a new one is held only once the PC finished reading it (the database keeps no other). */
  coverKey: string | null
}

function draftOf(b: Book | null, seed?: { title?: string }): Draft {
  return {
    title: b?.title ?? seed?.title ?? '',
    kind: b?.kind ?? 'livre',
    status: b?.status ?? 'a_lire',
    author: { contactId: b?.authorId ?? null, name: b?.authorName ?? '' },
    readOn: b?.readOn ? { on: b.readOn, precision: asPrecision(b.readOnPrecision) ?? 'day', circa: b.readOnCirca } : EMPTY_DATED,
    acquisition: b?.acquisition ?? '',
    place: b?.place ?? '',
    url: b?.url ?? '',
    notes: b?.notes ?? '',
    coverKey: b?.coverKey ?? null,
  }
}

const baselineOf = (d: Draft) => JSON.stringify([d.title.trim(), d.kind, d.status, d.author.contactId, d.author.name.trim(), d.readOn, d.acquisition, d.place.trim(), d.url.trim(), d.notes.trim(), d.coverKey])

/** « Prénom Nom » and « Nom Prénom » are the same name: compare the words, without accents or case. */
const nameWords = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).sort().join(' ')

/** The existing author card that IS this name (exactly one), else null: a cover never links a person by a near match. */
async function matchAuthorCard(name: string): Promise<{ id: number; label: string } | null> {
  const word = name.split(/\s+/).sort((a, b) => b.length - a.length)[0]
  if (!word || word.length < 2) return null
  const found = (await searchLinkTargets('at', word).catch(() => [])).filter((x) => x.kind === 'contact' && nameWords(x.label.split(' · ')[0]) === nameWords(name))
  return found.length === 1 ? { id: Number(found[0].id), label: found[0].label } : null
}

const fieldSt: CSSProperties = { width: '100%', boxSizing: 'border-box', fontSize: 15, padding: 10, minHeight: 44 }
const labelSt: CSSProperties = { display: 'grid', gap: 4, fontSize: 12, color: 'var(--tx3)' }

export function BookForm({
  book,
  entryId,
  seedTitle,
  onSaved,
  onCancel,
  onDirty,
  saveRef,
}: {
  /** The book to change; null = a new one. */
  book: Book | null
  /** Also link this Journal line to the book (a line's « 📖 Livre »). */
  entryId?: number | null
  /** A new book's title, from the line's first words. */
  seedTitle?: string
  onSaved: (book: Book, created: boolean) => void
  onCancel?: () => void
  onDirty?: (dirty: boolean) => void
  /** The parent's unsaved-close guard saves through this (it answers true when the save went through). */
  saveRef?: { current: (() => Promise<boolean>) | null }
}) {
  const { t } = useI18n()
  const [draft, setDraft] = useState<Draft>(() => draftOf(book, { title: seedTitle }))
  const [baseline, setBaseline] = useState(() => baselineOf(draft))
  const [busy, setBusy] = useState(false)
  const [dateOk, setDateOk] = useState(true)
  const [dateKey, setDateKey] = useState(0)
  // The author a cover reading typed in and no card matched: marked « nouvel auteur » until Pem changes it.
  const [coverAuthor, setCoverAuthor] = useState<string | null>(null)
  const draftRef = useRef(draft)
  draftRef.current = draft

  // A book read again (saved elsewhere, another page of it) puts the form back to what is stored.
  useEffect(() => {
    const d = draftOf(book, { title: seedTitle })
    setDraft(d)
    setBaseline(baselineOf(d))
    setDateKey((k) => k + 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when another stored book arrives
  }, [book?.id, book?.title, book?.status, book?.readOn, book?.authorId, book?.acquisition, book?.place, book?.url, book?.notes, book?.kind, book?.readOnPrecision, book?.readOnCirca, book?.coverKey])

  const dirty = useMemo(() => baselineOf(draft) !== baseline, [draft, baseline])
  useEffect(() => onDirty?.(dirty), [dirty, onDirty])

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }))

  /**
   * A cover reading came back: fill ONLY the empty fields (Titre; Auteur — an existing card when exactly one carries that name,
   * else the name typed and marked « nouvel auteur »; Notes: « Éditeur · année · ISBN », other authors after it). A typed
   * field is never overwritten. The cover itself is held (the job is done, so the database will keep it on Enregistrer).
   * Nothing is saved here. Answers true when a field was filled.
   */
  async function applyCover({ key, reading, unreadable }: { key: string; reading: CoverReading; unreadable: boolean }): Promise<boolean> {
    // A cover the PC could not read is not kept on the book (Pem 01/12: « No, if it's saved in the iPhone » — the photo
    // stays on the phone; the uploaded copy is left transient in the file ledger, an orphan like a replaced one).
    if (unreadable) return false
    const cur = draftRef.current
    const title = !cur.title.trim() ? coverTitle(reading) : ''
    const wantAuthor = !cur.author.name.trim() && cur.author.contactId == null && reading.authors.length > 0
    const card = wantAuthor ? await matchAuthorCard(reading.authors[0]) : null
    const notes = !cur.notes.trim() ? coverNotes(reading, t('bk_cover_others')) : ''
    setDraft((d) => {
      // Re-checked against the draft as it is NOW: what was typed while the PC read is never overwritten.
      const next = { ...d, coverKey: key }
      if (title && !d.title.trim()) next.title = title
      if (wantAuthor && !d.author.name.trim() && d.author.contactId == null) {
        next.author = card ? { contactId: card.id, name: card.label } : { contactId: null, name: reading.authors[0] }
      }
      if (notes && !d.notes.trim()) next.notes = notes
      return next
    })
    if (wantAuthor && !card) setCoverAuthor(reading.authors[0])
    return !!title || wantAuthor || !!notes
  }

  async function save(): Promise<boolean> {
    if (busy) return false
    if (!draft.title.trim()) {
      toast.error(libraryErrorText('title_required', t))
      return false
    }
    if (!dateOk) {
      toast.error(libraryErrorText('bad_date', t))
      return false
    }
    const typedAuthor = draft.author.name.trim()
    // A name typed and not picked is a new author: the same similar-card warning as every « + Personne ».
    if (draft.author.contactId == null && typedAuthor) {
      const words = typedAuthor.split(/\s+/)
      const go = await confirmIfSimilarContact({ nom: words.length > 1 ? words.slice(1).join(' ') : words[0], prenom: words.length > 1 ? words[0] : null, institution: null, email: null }, t)
      if (!go) return false
    }
    const input: BookInput = {
      name: draft.title.trim(),
      kind: draft.kind,
      reading_status: draft.status,
      acquisition: draft.acquisition || null,
      local_location: draft.place,
      external_url: draft.url,
      notes: draft.notes,
      read_on: draft.readOn.on,
      read_on_precision: draft.readOn.on && draft.readOn.precision && draft.readOn.precision !== 'day' ? draft.readOn.precision : null,
      read_on_circa: !!draft.readOn.on && draft.readOn.circa,
    }
    // A cover only when it is not the one the book already keeps (the database refuses a key that is not a finished reading of yours).
    if (draft.coverKey !== (book?.coverKey ?? null)) input.cover_key = draft.coverKey
    if (draft.author.contactId != null) input.contact_id = draft.author.contactId
    else if (typedAuthor) input.author_name = typedAuthor
    else input.contact_id = null
    setBusy(true)
    const res = await saveBook(book?.id ?? null, input, entryId ?? null)
    setBusy(false)
    if ('error' in res) {
      toast.error(libraryErrorText(res.error, t))
      return false
    }
    if ('unchanged' in res) {
      toast.info(t('bk_unchanged'))
      setBaseline(baselineOf(draft))
      return true
    }
    setBaseline(baselineOf(draft))
    toast.success(res.created ? t('bk_created_fmt').replace('{title}', res.book.title) : t('bk_saved'))
    onSaved(res.book, res.created)
    return true
  }
  if (saveRef) saveRef.current = save

  return (
    <div style={{ display: 'grid', gap: 12 }} data-testid="book-form">
      <BookCoverField storedUrl={book?.coverUrl ?? null} onRead={applyCover} />
      <label style={labelSt}>
        {t('bk_f_title')}
        <input className="input" value={draft.title} autoFocus={!book} maxLength={300} onChange={(e) => set('title', e.target.value)} style={fieldSt} data-testid="book-title" />
      </label>
      <div style={labelSt}>
        {t('bk_f_author')}
        <AuthorField value={draft.author} onChange={(v) => set('author', v)} />
        {coverAuthor && draft.author.contactId == null && draft.author.name === coverAuthor ? (
          <span data-testid="book-cover-new-author" style={{ fontSize: 12, color: 'var(--tx3)' }}>{t('bk_cover_new_author')}</span>
        ) : null}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        <label style={labelSt}>
          {t('bk_f_kind')}
          <select className="input" value={draft.kind} onChange={(e) => set('kind', e.target.value as ReadingKind)} style={fieldSt} data-testid="book-kind">
            {[...READING_KINDS].sort((a, b) => kindLabel(a, t).localeCompare(kindLabel(b, t))).map((k) => (
              <option key={k} value={k}>{kindLabel(k, t)}</option>
            ))}
          </select>
        </label>
        <label style={labelSt}>
          {t('bk_f_status')}
          <select
            className="input"
            value={draft.status}
            onChange={(e) => {
              const s = e.target.value as ReadingStatus
              setDraft((d) => ({ ...d, status: s, readOn: s === 'lu' && !d.readOn.on ? { on: todayCalendarDayInParis(), precision: 'day', circa: false } : d.readOn }))
              if (s === 'lu') setDateKey((k) => k + 1)
            }}
            style={fieldSt}
            data-testid="book-status"
          >
            {READING_STATUSES.map((s) => (
              <option key={s} value={s}>{statusLabel(s, t)}</option>
            ))}
          </select>
        </label>
      </div>
      {draft.status === 'lu' || draft.readOn.on ? (
        <div style={labelSt}>
          {t('bk_f_read_on')}
          <DatedInput label={t('bk_f_read_on')} value={draft.readOn} onChange={(d) => set('readOn', d)} onValidity={setDateOk} resetKey={dateKey} testId="book-read-on" />
        </div>
      ) : null}
      <label style={labelSt}>
        {t('bk_f_acq')}
        <select className="input" value={draft.acquisition} onChange={(e) => set('acquisition', e.target.value as Acquisition | '')} style={fieldSt} data-testid="book-acquisition">
          <option value="">{acquisitionLabel(null, t)}</option>
          {[...ACQUISITIONS].sort((a, b) => acquisitionLabel(a, t).localeCompare(acquisitionLabel(b, t))).map((a) => (
            <option key={a} value={a}>{acquisitionLabel(a, t)}</option>
          ))}
        </select>
      </label>
      <label style={labelSt}>
        {t('bk_f_place')}
        <input className="input" value={draft.place} maxLength={300} placeholder={t('bk_f_place_ph')} onChange={(e) => set('place', e.target.value)} style={fieldSt} data-testid="book-place" />
      </label>
      <label style={labelSt}>
        {t('bk_f_url')}
        <input className="input" value={draft.url} maxLength={500} inputMode="url" onChange={(e) => set('url', e.target.value)} style={fieldSt} data-testid="book-url" />
      </label>
      <label style={labelSt}>
        {t('bk_f_notes')}
        <textarea className="input" value={draft.notes} rows={3} maxLength={2000} onChange={(e) => set('notes', e.target.value)} style={fieldSt} data-testid="book-notes" />
      </label>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        {onCancel ? (
          <button type="button" className="btn ghost sm" onClick={onCancel} style={{ minHeight: 44 }}>
            {t('bk_cancel')}
          </button>
        ) : null}
        <button type="button" className="btn sm" disabled={busy || (!!book && !dirty)} onClick={() => void save()} data-testid="book-save" style={{ minHeight: 44, ...MAIN_ACTION_STYLE }}>
          {book ? t('bk_save') : t('bk_create')}
        </button>
      </div>
    </div>
  )
}
