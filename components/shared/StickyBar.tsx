'use client'

// One pinned bar for long screens (Pem 2026-11-30, Kaizen #44 / #49 / #52: « when you have long scrolls, tools need to
// be on hand straight away and all the time »). It stays at the top of the nearest scrolling area: the tools of the
// screen (tabs, + new, search, filters, the main action) live in it. One shared piece, used everywhere a list is long.

import type { CSSProperties, ReactNode } from 'react'

export default function StickyBar({
  children,
  testId,
  style,
}: {
  children: ReactNode
  testId?: string
  /** Padding / gap tweaks for one screen; position, background and the bottom line stay shared. */
  style?: CSSProperties
}) {
  return (
    <div
      data-testid={testId ?? 'sticky-bar'}
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 5,
        background: 'var(--bg0)',
        borderBottom: '1px solid var(--bd)',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 8,
        padding: '10px 0',
        ...style,
      }}
    >
      {children}
    </div>
  )
}
