'use client'

// Plain text where `#1234` becomes a work link with its preview (WorkRef: thumbnail, loupe on hover / hold), and web
// addresses, e-mails and phone numbers become links (`autoLinks`, Pem 2026-11-29, same rule as EntryText).
// For one-line previews (Aujourd'hui, a card's voice notes); full entries use EntryText (light Markdown too).
// Same mention rule as EntryText: `#` + 1–5 digits, not inside a word, not `##`.

import { Fragment } from 'react'
import { WorkRef } from '@/components/atelier/WorkRef'
import { autoLinks } from '@/components/atelier/journal/autoLinks'
import { withKaizenRefs } from '@/components/atelier/journal/KaizenRef'

const MENTION = /(?<![\w#])#(\d{1,5})\b/g

function mentions(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = []
  let last = 0
  let i = 0
  for (const m of text.matchAll(MENTION)) {
    const at = m.index ?? 0
    if (at > last) out.push(<Fragment key={`${key}t${i}`}>{text.slice(last, at)}</Fragment>)
    out.push(
      <WorkRef key={`${key}w${i}`} id={Number(m[1])} style={{ color: 'var(--ac)', textDecoration: 'underline', textUnderlineOffset: 2 }} />,
    )
    last = at + m[0].length
    i++
  }
  if (last < text.length) out.push(<Fragment key={`${key}end`}>{text.slice(last)}</Fragment>)
  return out
}

export function WorkRefText({ text }: { text: string }) {
  // Addresses first, so a `#12` inside one stays part of it.
  // « Kaizen #32 » → the Kaizen item, never a work (Kaizen #100).
  return <>{autoLinks(text, 'a').flatMap((p, j) => (typeof p === 'string' ? withKaizenRefs(p, `p${j}`, mentions) : [p]))}</>
}
