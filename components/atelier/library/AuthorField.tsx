'use client'

// The author of a book: an existing person card (found by name) or a new one, made by the book's door in the same step
// and tagged « Auteur » (docs/archive/design/2026-11-30/ReadingList.md §2). Reads through the shared `@` search.

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import Link from 'next/link'
import { searchLinkTargets } from '@/app/atelier/(portal)/journal/link-targets'
import { useI18n } from '@/lib/i18n/context'
import { useOnTopLinks } from '@/components/atelier/on-top/OpenOnTopProvider'

export type AuthorValue = { contactId: number | null; name: string }

const rowSt: CSSProperties = { display: 'flex', alignItems: 'center', width: '100%', minHeight: 44, padding: '6px 10px', background: 'none', border: 0, borderBottom: '1px solid var(--bd)', color: 'var(--tx)', textAlign: 'left', font: 'inherit', fontSize: 15, cursor: 'pointer', boxSizing: 'border-box' }

export function AuthorField({ value, onChange, disabled }: { value: AuthorValue; onChange: (v: AuthorValue) => void; disabled?: boolean }) {
  const { t } = useI18n()
  const onTop = useOnTopLinks()
  const [text, setText] = useState(value.name)
  const [results, setResults] = useState<Array<{ id: number; label: string }>>([])
  const [open, setOpen] = useState(false)
  const seq = useRef(0)

  // A value set from outside (the form reset, a saved card) replaces the text.
  useEffect(() => {
    setText(value.name)
  }, [value.contactId, value.name])

  useEffect(() => {
    const word = text.trim()
    if (!open || word.length < 2 || value.contactId != null) {
      setResults([])
      return
    }
    const mine = ++seq.current
    const timer = window.setTimeout(() => {
      void searchLinkTargets('at', word).then((r) => {
        if (mine !== seq.current) return
        setResults(r.filter((x) => x.kind === 'contact').map((x) => ({ id: Number(x.id), label: x.label })))
      })
    }, 200)
    return () => window.clearTimeout(timer)
  }, [text, open, value.contactId])

  const typed = text.trim()
  const canCreate = open && value.contactId == null && typed.length >= 2 && !results.some((r) => r.label.trim().toLowerCase() === typed.toLowerCase())

  return (
    <div style={{ position: 'relative' }} data-testid="book-author-field">
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input
          className="input"
          value={text}
          disabled={disabled}
          placeholder={t('bk_f_author_ph')}
          aria-label={t('bk_f_author')}
          maxLength={200}
          data-testid="book-author-input"
          onChange={(e) => {
            setText(e.target.value)
            setOpen(true)
            // Typing again un-picks the card: the word is a new author unless a row is chosen.
            onChange({ contactId: null, name: e.target.value })
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', fontSize: 15, padding: 10, minHeight: 44 }}
        />
        {value.contactId != null ? (
          <Link {...onTop.contact(value.contactId)} className="btn ghost sm" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
            {t('bk_f_author_card')}
          </Link>
        ) : null}
      </div>
      {open && (results.length > 0 || canCreate) ? (
        <div role="listbox" data-testid="book-author-list" style={{ position: 'absolute', zIndex: 5, left: 0, right: 0, maxHeight: 6 * 44, overflowY: 'auto', border: '1px solid var(--bd2, var(--bd))', background: 'var(--bg0)' }}>
          {results.map((r) => (
            <button
              key={r.id}
              type="button"
              role="option"
              aria-selected={false}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setText(r.label)
                onChange({ contactId: r.id, name: r.label })
                setOpen(false)
              }}
              style={rowSt}
            >
              {r.label}
            </button>
          ))}
          {canCreate ? (
            <div style={{ ...rowSt, color: 'var(--tx3)', cursor: 'default', fontSize: 13 }}>{t('bk_f_author_new_fmt').replace('{name}', typed)}</div>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
