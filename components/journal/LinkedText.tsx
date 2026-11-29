'use client'

// THE display of text that belongs to a record (Pem 2026-11-29: one shared piece, everywhere): web addresses, e-mails
// and phone numbers are links, `#1234` is a work with its hover / hold preview.
//   <LinkedText text={…} />       full text: light Markdown too (headings, **bold**, lists, tables) — a Journal entry
//   <LinkedText line text={…} />  a line or a preview: no Markdown (a subject, a caption, an excerpt)
// `@` people show as chips under the card (the real link rows), not inside the text.
// `principles:check` (rule C) fails on EntryText / WorkRefText used anywhere else.

import { EntryText } from '@/components/atelier/journal/EntryText'
import { WorkRefText } from '@/components/atelier/journal/WorkRefText'

export function LinkedText({ text, line = false }: { text: string; line?: boolean }) {
  return line ? <WorkRefText text={text} /> : <EntryText text={text} />
}
