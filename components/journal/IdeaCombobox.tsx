'use client'

// Choosing an idea by typing (Kaizen #81, Pem 2026-12-01: « search with typing in the search bar, fuzzy »): the idea
// choice of « Relier » on a voice note and of the Journal entry form, in place of a long native dropdown. Same words as
// the `#` picker (principle 13): `lib/ideas/match.ts` finds every typed word anywhere in the title, accents and case
// off; a row is the title and what the idea is about (its glimpse), like a `#` row. The list is the ideas the screen
// already read — no second search, no write: the caller keeps its own « Relier » / save door.
import { useId, useMemo, useState, type KeyboardEvent } from 'react'
import { useI18n } from '@/lib/i18n/context'
import { rankIdeas } from '@/lib/ideas/match'

export type IdeaOption = { id: string; title: string; glimpse?: string | null }

/** `NEW` as `value` means the « + Nouvelle idée » row is chosen (the caller then asks for its title). */
export const IDEA_NEW = '__new__'
const LIST_MAX = 50

export function IdeaCombobox({
  ideas,
  value,
  onChange,
  allowNew = false,
  placeholder,
  ariaLabel,
  testId,
  disabled = false,
}: {
  ideas: IdeaOption[]
  value: string
  onChange: (id: string) => void
  allowNew?: boolean
  placeholder: string
  ariaLabel: string
  testId?: string
  disabled?: boolean
}) {
  const { t } = useI18n()
  const listId = useId()
  const [typing, setTyping] = useState(false)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  // `null` = the arrow keys were not used: the default row is the first real idea (a typed word + Enter picks the match, never « + Nouvelle idée »).
  const [moved, setMoved] = useState<number | null>(null)

  const chosen = value === IDEA_NEW ? null : ideas.find((i) => i.id === value) ?? null
  const chosenLabel = value === IDEA_NEW ? t('je_voice_link_idea_new') : chosen?.title ?? ''
  const shown = useMemo(() => rankIdeas(ideas.map((i) => ({ ...i, titre: i.title })), typing ? q : '').slice(0, LIST_MAX), [ideas, q, typing])
  const rows: Array<{ id: string; label: string; sub?: string | null; isNew?: boolean }> = [
    ...(allowNew ? [{ id: IDEA_NEW, label: t('je_voice_link_idea_new'), isNew: true }] : []),
    ...shown.map((i) => ({ id: i.id, label: i.title, sub: i.glimpse })),
  ]

  const active = moved ?? (allowNew && shown.length > 0 ? 1 : 0)
  const close = () => {
    setOpen(false)
    setTyping(false)
    setQ('')
    setMoved(null)
  }
  const pick = (id: string) => {
    onChange(id)
    close()
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (open) {
        e.preventDefault()
        e.stopPropagation()
        close()
      }
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return setOpen(true)
      if (!rows.length) return
      setMoved(e.key === 'ArrowDown' ? (active + 1) % rows.length : (active - 1 + rows.length) % rows.length)
      return
    }
    if (e.key === 'Enter' && open && rows.length) {
      e.preventDefault()
      pick(rows[Math.min(active, rows.length - 1)].id)
    }
  }

  return (
    <div data-testid={testId} style={{ flex: '1 1 160px', minWidth: 0, maxWidth: 360, display: 'flex', flexDirection: 'column' }}>
      <div style={{ position: 'relative' }}>
        <input
          className="input"
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={open ? listId : undefined}
          aria-activedescendant={open && rows.length > 0 ? `${listId}-o${Math.min(active, rows.length - 1)}` : undefined}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          autoComplete="off"
          disabled={disabled}
          placeholder={placeholder}
          value={typing ? q : chosenLabel}
          data-testid={testId ? `${testId}-input` : undefined}
          style={{ fontSize: 16, width: '100%', boxSizing: 'border-box', minHeight: 44, paddingRight: value ? 48 : undefined }}
          onFocus={(e) => {
            setOpen(true)
            setMoved(null)
            // A chosen idea's title is selected: the first key replaces it instead of being added to it.
            e.currentTarget.select()
          }}
          onBlur={close}
          onChange={(e) => {
            setTyping(true)
            setQ(e.target.value)
            setOpen(true)
            setMoved(null)
          }}
          onKeyDown={onKeyDown}
        />
        {value && !disabled ? (
          <button
            type="button"
            aria-label={t('je_idea_clear_fmt').replace('{label}', chosenLabel)}
            data-testid={testId ? `${testId}-clear` : undefined}
            // Keep the focus where it is: clearing must not close and reopen the list.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange('')
              setTyping(false)
              setQ('')
            }}
            style={{ position: 'absolute', top: 0, right: 0, minWidth: 44, minHeight: 44, background: 'none', border: 'none', color: 'var(--tx3)', fontSize: 16, cursor: 'pointer' }}
          >
            ×
          </button>
        ) : null}
      </div>
      {open ? (
        <div
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          data-testid={testId ? `${testId}-list` : undefined}
          // The scrollbar and the empty-list text must not blur the field and close the list.
          onMouseDown={(e) => e.preventDefault()}
          style={{ width: '100%', boxSizing: 'border-box', maxHeight: 8 * 44, overflowY: 'auto', border: '1px solid var(--bd2, var(--bd))', background: 'var(--bg0)' }}
        >
          {rows.map((r, i) => (
            <button
              key={r.id}
              id={`${listId}-o${i}`}
              type="button"
              role="option"
              aria-selected={i === active}
              data-testid={r.isNew ? (testId ? `${testId}-new` : undefined) : testId ? `${testId}-row` : undefined}
              // A tap must not blur the field before the choice lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(r.id)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                justifyContent: 'center',
                gap: 2,
                width: '100%',
                minHeight: 44,
                padding: '6px 10px',
                background: i === active ? 'color-mix(in srgb, var(--ac) 10%, var(--bg0))' : 'none',
                border: 'none',
                borderBottom: '1px solid var(--bd)',
                color: r.isNew ? 'var(--ac)' : 'var(--tx)',
                fontWeight: r.isNew ? 600 : 400,
                textAlign: 'left',
                font: 'inherit',
                fontSize: 15,
                cursor: 'pointer',
                boxSizing: 'border-box',
              }}
            >
              <span style={{ maxWidth: '100%', overflowWrap: 'anywhere', fontWeight: r.id === value ? 600 : undefined }}>{r.label}</span>
              {r.sub ? (
                <span style={{ maxWidth: '100%', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', fontSize: 12, color: 'var(--tx3)', lineHeight: 1.35, overflowWrap: 'anywhere' }}>
                  {r.sub}
                </span>
              ) : null}
            </button>
          ))}
          {shown.length === 0 ? (
            <p data-testid={testId ? `${testId}-none` : undefined} style={{ margin: 0, padding: '10px', fontSize: 13, color: 'var(--tx3)' }}>
              {t('je_idea_none')}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
