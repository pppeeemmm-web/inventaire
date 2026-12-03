'use client'

// « Kaizen #32 » in a Journal text: a link to that Kaizen item, never a work link (Kaizen #100). `KaizenLink` is used by
// EntryText; WorkRefText uses `withKaizenRefs`. The reader itself is `lib/journal/kaizen-ref.ts`.

import Link from 'next/link'
import type { ReactNode } from 'react'
import { kaizenHref, splitKaizenRefs } from '@/lib/journal/kaizen-ref'

export function KaizenLink({ n, children }: { n: number; children: ReactNode }) {
  return (
    <Link
      href={kaizenHref(n)}
      data-testid={`kaizen-ref-${n}`}
      style={{ color: 'var(--ac)', textDecoration: 'underline', textUnderlineOffset: 2 }}
    >
      {children}
    </Link>
  )
}

/** Runs `plain` on every piece that is not a Kaizen reference; a Kaizen reference becomes its link. */
export function withKaizenRefs(text: string, key: string, plain: (s: string, k: string) => ReactNode[]): ReactNode[] {
  return splitKaizenRefs(text).flatMap<ReactNode>((p, i) =>
    'kaizen' in p
      ? [<KaizenLink key={`${key}k${i}`} n={p.kaizen}>{p.text}</KaizenLink>]
      : plain(p.text, `${key}s${i}`),
  )
}
