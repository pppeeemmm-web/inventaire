'use client'

// One picker for `#` (a work or an idea) and `@` (a person), wherever text is typed (principle 13).
//
//   const picker = useLinkPicker(text, setText)
//   <textarea onChange={(e) => { setText(e.target.value); picker.onChange(e) }}
//             onKeyDown={(e) => { if (picker.onKeyDown(e)) return; … }}
//             onClick={picker.onChange} onKeyUp={picker.onCaret} />
//   {picker.popover}{picker.chips}
//   save → send `picker.links`, then `picker.clear()`.
//
// Choosing a row replaces the typed word with `#Titre` / `@Nom` and keeps the target in `links`; the door writes the
// real link row. `+ Personne « … »` creates the contact through the contact door (as the sale buyer picker does).
// An `@word` left with no match at all (Pem 2026-11-28, docs/archive/design/2026-11-28/NameLookup.md: « the @ is the trigger »)
// stays as typed and joins `links` as `{ kind: 'name' }` — a dotted chip « recherche en attente »; the record's door
// queues one lookup for the studio PC (lib/journal/picked-links.ts → queue_name_lookup). « + Personne » stays offered.
// A record that cannot carry a lookup (a moment, a post) passes `{ lookups: false }`.

import { Fragment, useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode, type SyntheticEvent } from 'react'
import { searchLinkTargets, type LinkTarget } from '@/app/atelier/(portal)/journal/link-targets'
import { leftoverAtWords, lookupWord } from '@/lib/journal/at-words'
import { saveContact } from '@/app/atelier/(portal)/contacts/save-contact'
import { queueCardLookup, setContactSpheres } from '@/app/atelier/(portal)/contacts/people-actions'
import { saveContactRefusalText } from '@/lib/contacts/save-contact-message'
import { confirmIfSimilarContact } from '@/lib/contacts/similar-contact-warning'
import { contactListLabel } from '@/lib/contacts/contact-display'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'

export type { LinkTarget }

/** An `@word` that matched nothing: kept as text, looked up by the studio PC once its record is saved. */
export type NameLookup = { kind: 'name'; id: string; label: string }
export type PickerLink = LinkTarget | NameLookup

type Field = HTMLTextAreaElement | HTMLInputElement
type Token = { trigger: '#' | '@'; word: string; start: number; end: number }

/** The `#…` / `@…` word that ends at the caret (no spaces inside), else null. */
function tokenAt(value: string, caret: number): Token | null {
  let start = caret
  while (start > 0 && !/\s/.test(value[start - 1])) start -= 1
  const word = value.slice(start, caret)
  const m = /^([#@])([^\s#@]*)$/.exec(word)
  if (!m) return null
  // « #équipe » is a word of its own (a voice note for the whole team, app/atelier/team-voice-actions.ts): never a pick.
  if (m[1] === '#' && /^[ée]quipe$/i.test(m[2])) return null
  return { trigger: m[1] as '#' | '@', word: m[2], start, end: caret }
}

function sameTarget(a: PickerLink, b: PickerLink): boolean {
  return a.kind === b.kind && String(a.id).toLowerCase() === String(b.id).toLowerCase()
}


/** The word ends at `i` (end of text, a space or a closing sign): never a lookup for « Thy » inside « @Thyssen ». */
function wordEndsAt(value: string, i: number): boolean {
  const next = value[i]
  return next === undefined || /[\s.,;:!?)\]»"'’]/.test(next)
}

/** `@word` still written in the text as a whole word (case-insensitive). */
function hasAtWord(value: string, word: string): boolean {
  const low = value.toLowerCase()
  const at = `@${word.toLowerCase()}`
  for (let i = low.indexOf(at); i > -1; i = low.indexOf(at, i + 1)) {
    const next = low[i + at.length]
    if (next === undefined || /[\s.,;:!?)\]»"'’]/.test(next)) return true
  }
  return false
}

/** `books: true` adds the « Livres » group to `#` — pass it only where the field saves a Journal link (a note, a correction, a day write, a voice note); the Todo, Moment, provenance and idea fields leave it off. */
export function useLinkPicker(value: string, setValue: (v: string) => void, opts: { lookups?: boolean; books?: boolean } = {}) {
  const { t } = useI18n()
  const lookups = opts.lookups !== false
  const books = opts.books === true
  const [allLinks, setLinks] = useState<PickerLink[]>([])
  const [token, setToken] = useState<Token | null>(null)
  const [results, setResults] = useState<LinkTarget[]>([])
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)
  const field = useRef<Field | null>(null)
  const seq = useRef(0)
  const tokenRef = useRef<Token | null>(null)
  /** The last answer of the search, for the word it was asked for. */
  const lastAnswer = useRef<{ word: string; count: number } | null>(null)
  // A lookup whose `@word` was erased from the text no longer rides with the save…
  const kept = allLinks.filter((l) => l.kind !== 'name' || hasAtWord(value, String(l.id)))
  // …and an `@word` still under the caret that the search found nothing for rides with it too: « chez @Thyssen » then
  // Save straight away (flow review 2026-11-30 — the word is never « left », so leftWord would not run).
  const open = token?.trigger === '@' && lookups && wordEndsAt(value, token.end) && lookupWord(token.word).length >= 2 ? lookupWord(token.word) : ''
  const pending =
    open && lastAnswer.current && lookupWord(lastAnswer.current.word) === open && lastAnswer.current.count === 0 && !kept.some((l) => l.kind === 'name' && l.id.toLowerCase() === open.toLowerCase())
      ? [{ kind: 'name' as const, id: open, label: open }]
      : []
  const links: PickerLink[] = [...kept, ...pending]

  // Debounced search for the word under the caret.
  useEffect(() => {
    if (!token) {
      setResults([])
      return
    }
    const mine = ++seq.current
    const kind = token.trigger === '#' ? 'hash' : 'at'
    const id = window.setTimeout(() => {
      void searchLinkTargets(kind, token.word, { books }).then((r) => {
        if (mine !== seq.current) return
        lastAnswer.current = { word: token.word, count: r.length }
        setResults(r)
        setActive(0)
      })
    }, 200)
    return () => window.clearTimeout(id)
  }, [token, books])

  /** An `@word` the writer moved away from without choosing: kept as a lookup when the search found nothing at all. */
  const leftWord = useCallback(
    (word: string) => {
      const w = lookupWord(word)
      if (!lookups || w.length < 2 || w.length > 80) return
      const keep = () => setLinks((cur) => (cur.some((l) => l.kind === 'name' && l.id.toLowerCase() === w.toLowerCase()) ? cur : [...cur, { kind: 'name', id: w, label: w }]))
      const known = lastAnswer.current
      if (known && lookupWord(known.word) === w) {
        if (known.count === 0) keep()
        return
      }
      // Typed faster than the search: ask once more for that exact word.
      void searchLinkTargets('at', w).then((r) => {
        if (r.length === 0) keep()
      })
    },
    [lookups],
  )

  const detect = useCallback(
    (el: Field) => {
      field.current = el
      const caret = el.selectionStart ?? el.value.length
      const tk = tokenAt(el.value, caret)
      const prev = tokenRef.current
      // The `@word` under the caret is finished (a space, a click elsewhere) and its `@` is still in the text.
      const prevEnd = prev ? prev.start + 1 + prev.word.length : 0
      if (prev && prev.trigger === '@' && (!tk || tk.start !== prev.start) && el.value.slice(prev.start, prevEnd) === `@${prev.word}` && wordEndsAt(el.value, prevEnd)) {
        leftWord(prev.word)
      }
      tokenRef.current = tk
      setToken((cur) => (cur && tk && cur.word === tk.word && cur.start === tk.start && cur.trigger === tk.trigger ? cur : tk))
    },
    [leftWord],
  )

  const close = useCallback(() => {
    seq.current += 1
    tokenRef.current = null
    setToken(null)
    setResults([])
  }, [])

  const choose = useCallback(
    (target: LinkTarget) => {
      const tk = token
      const el = field.current
      if (!tk) return
      const text =
        target.kind === 'contact'
          ? `@${target.label}`
          : target.label && target.label !== `#${target.id}` ? `#${target.label}` : `#${target.id}`
      const next = `${value.slice(0, tk.start)}${text} ${value.slice(tk.end)}`
      setValue(next)
      // The word was chosen after all (a contact found on a second try): its lookup goes.
      const typedWord = lookupWord(tk.word).toLowerCase()
      setLinks((cur) => {
        const rest = cur.filter((l) => !(l.kind === 'name' && l.id.toLowerCase() === typedWord))
        return rest.some((l) => sameTarget(l, target)) ? rest : [...rest, target]
      })
      close()
      const pos = tk.start + text.length + 1
      window.requestAnimationFrame(() => {
        if (!el) return
        el.focus({ preventScroll: true })
        el.setSelectionRange(pos, pos)
      })
    },
    [token, value, setValue, close],
  )

  /** « + Personne », or « + Référence » (an artist Pem does not know personally, Kaizen #69: the card made only when
   *  used, sphere « Référence »). Either way the new card is then looked up by the studio PC (Kaizen #92 a). */
  async function createPerson(typed: string, reference = false) {
    const words = typed.trim().split(/\s+/).filter(Boolean)
    if (!words.length || busy) return
    const prenom = words.length > 1 ? words[0] : null
    const nom = words.length > 1 ? words.slice(1).join(' ') : words[0]
    setBusy(true)
    try {
      const go = await confirmIfSimilarContact({ nom, prenom, institution: null, email: null }, t)
      if (!go) return
      const res = await saveContact({ id: null, fields: { Prénom: prenom, Nom: nom, NomInstitution: null }, lists: { emails: [], phones: [] } })
      const refusal = saveContactRefusalText(res, t)
      if (refusal || !('card' in res) || !res.card) {
        toast.error(refusal ?? t('lp_person_failed'))
        return
      }
      const c = res.card.contact
      choose({ kind: 'contact', id: c.ContactID, label: contactListLabel({ Prénom: c.Prénom, Nom: c.Nom, NomInstitution: c.NomInstitution }) })
      if (reference) {
        const sphere = await setContactSpheres(c.ContactID, ['reference'])
        if (!('ok' in sphere) && !('unchanged' in sphere)) toast.error(t('lp_reference_failed'))
      }
      // The card is made; its lookup is the PC's (a refusal leaves the card as it is, said only when it is a failure).
      const look = await queueCardLookup(c.ContactID, value)
      if ('refused' in look && (look.refused === 'error' || look.refused === 'too_many')) toast.error(t('lp_card_lookup_failed'))
    } finally {
      setBusy(false)
    }
  }

  // « + Personne » is offered for `@` unless a result already carries exactly what was typed.
  const typed = token?.word.trim() ?? ''
  const canCreate =
    token?.trigger === '@' && typed.length > 0 && !results.some((r) => r.label.trim().toLowerCase() === typed.toLowerCase())
  const rowCount = results.length + (canCreate ? 2 : 0)

  function pickRow(i: number) {
    if (i < results.length) choose(results[i])
    else if (canCreate) void createPerson(typed, i === results.length + 1)
  }

  /** Returns true when the key was used by the picker (the caller then skips its own handling, e.g. Enter = send). */
  function onKeyDown(e: KeyboardEvent<Field>): boolean {
    if (!token || rowCount === 0) return false
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (a + 1) % rowCount)
      return true
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (a - 1 + rowCount) % rowCount)
      return true
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      pickRow(Math.min(active, rowCount - 1))
      return true
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close()
      return true
    }
    return false
  }

  const kindLabel = (k: LinkTarget['kind']) => t(k === 'oeuvre' ? 'lp_kind_oeuvre' : k === 'concept' ? 'lp_kind_concept' : k === 'document' ? 'lp_kind_document' : 'lp_kind_contact')

  // Kaizen #92 b — at save, the left-over `@words` are asked about (« choisir ou chercher »), never looked up by themselves.
  const [asking, setAsking] = useState<string[]>([])
  const left = leftoverAtWords(value, links)
  const stillAsking = asking.filter((w) => left.some((x) => x.toLowerCase() === w.toLowerCase()))
  /** Call first in the field's save: false = the save waits; the field shows `ask` under it. */
  const guardSave = (): boolean => {
    setAsking(left)
    return left.length === 0
  }
  const chooseFor = (w: string) => {
    const el = field.current
    if (!el) return
    const at = value.toLowerCase().indexOf(`@${w.toLowerCase()}`)
    if (at < 0) return
    const pos = at + 1 + w.length
    el.focus({ preventScroll: true })
    el.setSelectionRange(pos, pos)
    detect(el)
  }
  const searchFor = (w: string) =>
    setLinks((cur) => (cur.some((l) => l.kind === 'name' && l.id.toLowerCase() === w.toLowerCase()) ? cur : [...cur, { kind: 'name', id: w, label: w }]))
  const ask: ReactNode = stillAsking.length ? (
    <div role="group" aria-label={t('lp_left_title')} data-testid="link-picker-left" style={{ display: 'grid', gap: 6, margin: '6px 0', padding: 8, border: '1px solid var(--bd)', borderRadius: 8 }}>
      {stillAsking.map((w) => (
        <div key={w} data-testid={`link-picker-left-${w}`} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          <span style={{ flex: '1 1 160px', minWidth: 0, fontSize: 13, overflowWrap: 'anywhere' }}>{t('lp_left_ask').replace('{name}', `@${w}`)}</span>
          <button type="button" className="btn ghost sm" data-testid="link-picker-left-choose" onMouseDown={(e) => e.preventDefault()} onClick={() => chooseFor(w)} style={{ minHeight: 44 }}>
            {t('lp_left_choose')}
          </button>
          {lookups ? (
            <button type="button" className="btn ghost sm" data-testid="link-picker-left-search" onClick={() => searchFor(w)} style={{ minHeight: 44 }}>
              {t('lp_left_search')}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  ) : null

  const popover: ReactNode =
    token && rowCount > 0 ? (
      <div
        role="listbox"
        aria-label={t('lp_list')}
        data-testid="link-picker"
        style={{ width: '100%', boxSizing: 'border-box', maxHeight: 8 * 44, overflowY: 'auto', border: '1px solid var(--bd2, var(--bd))', background: 'var(--bg0)' }}
      >
        {results.map((r, i) => (
          <Fragment key={`${r.kind}-${r.id}`}>
            {r.kind === 'document' && results[i - 1]?.kind !== 'document' ? (
              <div data-testid="link-picker-group-books" style={{ padding: '4px 10px', fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--tx3)', background: 'var(--bg1)', borderBottom: '1px solid var(--bd)' }}>
                {t('bk_picker_group')}
              </div>
            ) : null}
            <button
              type="button"
              role="option"
              aria-selected={i === active}
              data-testid="link-picker-row"
              // Keep the caret in the field: a tap must not blur it before the choice lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pickRow(i)}
              style={rowStyle(i === active)}
            >
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {r.label}
                {(r.kind === 'document' || r.kind === 'concept') && r.sub ? <span data-testid={r.kind === 'concept' ? 'link-picker-idea-glimpse' : undefined} style={{ color: 'var(--tx3)' }}>{` · ${r.sub}`}</span> : null}
              </span>
              <span style={{ flex: 'none', fontSize: 12, color: 'var(--tx3)' }}>{r.kind === 'oeuvre' ? `#${r.id} · ` : ''}{kindLabel(r.kind)}</span>
            </button>
          </Fragment>
        ))}
        {canCreate ? (
          <button
            type="button"
            role="option"
            aria-selected={active === results.length}
            data-testid="link-picker-new-person"
            disabled={busy}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pickRow(results.length)}
            style={{ ...rowStyle(active === results.length), color: 'var(--ac)', fontWeight: 600 }}
          >
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('lp_new_person').replace('{name}', typed)}</span>
          </button>
        ) : null}
        {canCreate ? (
          <button
            type="button"
            role="option"
            aria-selected={active === results.length + 1}
            data-testid="link-picker-new-reference"
            disabled={busy}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pickRow(results.length + 1)}
            style={{ ...rowStyle(active === results.length + 1), color: 'var(--ac)' }}
          >
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('lp_new_reference').replace('{name}', typed)}</span>
          </button>
        ) : null}
      </div>
    ) : null

  const chips: ReactNode = links.length ? (
    <div role="list" aria-label={t('lp_chips')} data-testid="link-picker-chips" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
      {links.map((l) => {
        const label = `${l.kind === 'contact' || l.kind === 'name' ? '@' : '#'}${l.label}`
        const lookup = l.kind === 'name'
        return (
          <span
            role="listitem"
            key={`${l.kind}-${l.id}`}
            data-testid={lookup ? 'link-picker-lookup' : undefined}
            title={lookup ? t('lp_lookup_title') : undefined}
            style={{ display: 'inline-flex', alignItems: 'center', maxWidth: '100%', minHeight: 36, border: `1px ${lookup ? 'dotted' : 'solid'} var(--bd2, var(--bd))`, borderRadius: 18, paddingLeft: 12, fontSize: 13, color: 'var(--tx2)' }}
          >
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {label}
              {lookup ? <span style={{ color: 'var(--tx3)' }}>{` · ${t('lp_lookup_waiting')}`}</span> : null}
            </span>
            <button
              type="button"
              aria-label={t(lookup ? 'lp_lookup_remove' : 'lp_remove').replace('{label}', label)}
              onClick={() => setLinks((cur) => cur.filter((x) => !sameTarget(x, l)))}
              style={{ flex: 'none', minWidth: 44, minHeight: 44, margin: '-4px 0', background: 'none', border: 'none', color: 'var(--tx3)', fontSize: 16, cursor: 'pointer' }}
            >
              ×
            </button>
          </span>
        )
      })}
    </div>
  ) : null

  return {
    links,
    setLinks,
    clear: () => {
      setLinks([])
      setAsking([])
      lastAnswer.current = null
      close()
    },
    guardSave,
    ask,
    popover,
    chips,
    onKeyDown,
    /** Call from the field's onChange (and onClick): looks at the word under the caret. */
    onChange: (e: ChangeEvent<Field> | SyntheticEvent<Field>) => detect(e.currentTarget),
    /** Call from onKeyUp (arrows move the caret). */
    onCaret: (e: KeyboardEvent<Field>) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === 'Escape') return
      detect(e.currentTarget)
    },
  }
}

function rowStyle(on: boolean): React.CSSProperties {
  return {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    minHeight: 44,
    padding: '6px 10px',
    background: on ? 'color-mix(in srgb, var(--ac) 10%, var(--bg0))' : 'none',
    border: 'none',
    borderBottom: '1px solid var(--bd)',
    color: 'var(--tx)',
    textAlign: 'left',
    font: 'inherit',
    fontSize: 15,
    cursor: 'pointer',
    boxSizing: 'border-box',
  }
}
