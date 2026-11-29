'use client'

// Plain text → text with tappable links (Pem 2026-11-29: « any link that can be triggered anywhere else »):
// web addresses with or without http(s):// or www. (lequipe.fr), e-mail addresses, and phone numbers read as
// French unless they carry their own country code (libphonenumber-js). The stored text is never changed: only the
// link's target is completed (https://, mailto:, tel:). A `#` typed just before an address is not a work mention
// (Pem 2026-11-23) and is dropped from the shown text. Only these schemes become links: nothing else can run.

import type { CSSProperties, ReactNode } from 'react'
import { findPhoneNumbersInText } from 'libphonenumber-js/min'

const LINK: CSSProperties = { color: 'var(--ac)', textDecoration: 'underline', textUnderlineOffset: 2, wordBreak: 'break-all' }

// Endings a bare address may have (no scheme, no www.): common and art-world ones. A file name (photo.jpg) is not one.
const TLD =
  'fr|com|org|net|eu|es|it|de|be|ch|uk|nl|pt|at|us|ca|io|co|me|info|art|arts|gallery|museum|studio|design|app|dev|tv|fm|xyz|online|site|paris'
const WEB = new RegExp(
  String.raw`#?(?:(?:https?:\/\/|www\.)[^\s<>"]+|(?:mailto:|tel:)[^\s<>"]+|[\w.+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,}|(?<![\w@.\/-])(?:[a-z0-9-]+\.)+(?:${TLD})\b(?:\/[^\s<>"]*)?)`,
  'gi',
)

type Span = { start: number; end: number; node: (key: string) => ReactNode }

function webSpans(text: string): Span[] {
  const out: Span[] = []
  for (const m of text.matchAll(WEB)) {
    const raw = m[0]
    // Closing punctuation of the sentence is not part of the address.
    const trail = /[.,;:!?)\]]+$/.exec(raw)?.[0] ?? ''
    const tok = raw.slice(0, raw.length - trail.length)
    const shown = tok.replace(/^#/, '')
    const href = /^(?:https?:\/\/|mailto:|tel:)/i.test(shown)
      ? shown
      : /^[^/]+@/.test(shown)
        ? `mailto:${shown}`
        : `https://${shown}`
    const start = m.index ?? 0
    out.push({
      start,
      end: start + tok.length,
      node: (key) => (
        <a key={key} href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" style={LINK}>
          {shown}
        </a>
      ),
    })
  }
  return out
}

function phoneSpans(text: string, taken: Span[]): Span[] {
  const out: Span[] = []
  for (const p of findPhoneNumbersInText(text, 'FR')) {
    if (taken.some((s) => p.startsAt < s.end && p.endsAt > s.start)) continue
    const shown = text.slice(p.startsAt, p.endsAt)
    out.push({
      start: p.startsAt,
      end: p.endsAt,
      node: (key) => (
        <a key={key} href={`tel:${p.number.number}`} style={{ ...LINK, wordBreak: 'normal', whiteSpace: 'nowrap' }}>
          {shown}
        </a>
      ),
    })
  }
  return out
}

/** `text` with its web addresses, e-mails and phone numbers as links; the rest is plain text. */
export function autoLinks(text: string, key: string): ReactNode[] {
  const web = webSpans(text)
  const spans = [...web, ...phoneSpans(text, web)].sort((a, b) => a.start - b.start)
  if (!spans.length) return [text]
  const out: ReactNode[] = []
  let last = 0
  spans.forEach((s, i) => {
    if (s.start > last) out.push(text.slice(last, s.start))
    out.push(s.node(`${key}-l${i}`))
    last = s.end
  })
  if (last < text.length) out.push(text.slice(last))
  return out
}
