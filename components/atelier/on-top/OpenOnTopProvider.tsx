'use client'

// F6 « open on top, never away » (scope sheet docs/design/2026-12-02/OpenOnTopSlice1.scope.md, F-1 / A1 / C1 / C3).
// One shared opener, mounted once per shell: the atelier portal (`TeamPortalClient`, the work opens in its
// overlay / Inventory side panel) and the phone `/hub` (`HubOnTop`, the work card loaded on the tap).
// Outside any provider `useOpenOnTop()` is null and every link keeps its plain navigation (public pages, capture,
// share-triage, standalone renders: A6d).
//
// Links stay real links (`href`): Ctrl / Cmd / Shift / Alt / middle click still open the real page in a tab.

import dynamic from 'next/dynamic'
import { createContext, useCallback, useContext, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useMediaQuery } from '@/lib/useMediaQuery'

const ContactQuickModal = dynamic(() => import('@/components/atelier/work-drawer/ContactQuickModal').then((m) => m.ContactQuickModal), {
  ssr: false,
})

export type OpenOnTop = {
  /** Open work `id` on top of the current screen (a no-op when that work's card is already the open one). */
  openWork: (id: number) => void
  /** Open person `id` on top (`aiJobId`: Bureau IA's reading, pre-filled). */
  openContact: (id: number, opts?: { aiJobId?: number }) => void
}

const Ctx = createContext<OpenOnTop | null>(null)

export function useOpenOnTop(): OpenOnTop | null {
  return useContext(Ctx)
}

/** The work link every shared piece makes; only this exact form opens on top (a day, an order… keep their href). */
export const WORK_HREF_RE = /^\/atelier\/inventory\?work=(\d+)$/

/** The real page of a work / a person: the `href` every link keeps (new tab, middle click, no provider). */
export const workHref = (id: number) => `/atelier/inventory?work=${id}`
export const contactHref = (id: number) => `/atelier/contacts?contact=${id}`

/** A plain left click (no modifier, not the middle button): the only click that opens on top. */
export function isPlainClick(e: MouseEvent): boolean {
  return e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey
}

/**
 * The shared click helper: a plain click calls `open` instead of following the link; any other click (new tab,
 * middle button) falls through to the real `href`. Returns true when it opened on top.
 */
export function onTopClick(e: MouseEvent, open: (() => void) | null | undefined): boolean {
  if (!open || e.defaultPrevented || !isPlainClick(e)) return false
  e.preventDefault()
  open()
  return true
}

/**
 * For `WorkRef` / `WorkChip`: when `href` is the plain work link of `id` and a provider exists, a plain click opens
 * the card on top. Any other href (a day, an order) is left alone.
 */
export function useWorkLinkOpener(id: number, href: string): (() => void) | null {
  const ctx = useOpenOnTop()
  const m = WORK_HREF_RE.exec(href)
  if (!ctx || !m || Number(m[1]) !== id) return null
  return () => ctx.openWork(id)
}

export type OnTopLinkProps = { href: string; onClick: (e: MouseEvent) => void }

/**
 * For a plain `<Link>` / `<a>` that is not a `WorkRef` / `WorkChip` (a tile, a button-like link): spread
 * `{...links.work(id)}` / `{...links.contact(id)}` — the real `href` plus the shared click (plain click → on top;
 * a hold swallowed by an `ImageLoupe` inside, Ctrl / middle click and « no provider » keep the link). `then` runs
 * after an on-top open (e.g. close the sheet the link sits in).
 */
export function useOnTopLinks(): { work: (id: number, then?: () => void) => OnTopLinkProps; contact: (id: number, then?: () => void) => OnTopLinkProps } {
  const ctx = useOpenOnTop()
  return useMemo(() => {
    const make = (href: string, open: (() => void) | null, then?: () => void): OnTopLinkProps => ({
      href,
      onClick: (e) => {
        if (onTopClick(e, open)) then?.()
      },
    })
    return {
      work: (id, then) => make(workHref(id), ctx ? () => ctx.openWork(id) : null, then),
      contact: (id, then) => make(contactHref(id), ctx ? () => ctx.openContact(id) : null, then),
    }
  }, [ctx])
}

/**
 * Mounted once per shell. `openWork` is the shell's own opener (the portal's overlay / Inventory panel, the hub's
 * on-demand card). The person card is owned here: one at a time; opening another runs the open one's unsaved
 * guard first.
 */
export function OpenOnTopProvider({ openWork, children }: { openWork: (id: number) => void; children: ReactNode }) {
  const narrow = useMediaQuery('(max-width: 767px)')
  const [contact, setContact] = useState<{ id: number; aiJobId?: number } | null>(null)
  const contactRef = useRef(contact)
  contactRef.current = contact
  const contactGuard = useRef<((fn: () => void) => void) | null>(null)

  const openContact = useCallback((id: number, opts?: { aiJobId?: number }) => {
    const cur = contactRef.current
    if (cur && cur.id === id && cur.aiJobId === opts?.aiJobId) return
    const next = { id, aiJobId: opts?.aiJobId }
    // A person card already here: it is replaced, through its own Save / Discard / Cancel (two deep at most, G6).
    if (cur && contactGuard.current) contactGuard.current(() => setContact(next))
    else setContact(next)
  }, [])

  const value = useMemo<OpenOnTop>(() => ({ openWork, openContact }), [openWork, openContact])

  return (
    <Ctx.Provider value={value}>
      {children}
      {contact ? (
        <ContactQuickModal
          key={`${contact.id}-${contact.aiJobId ?? ''}`}
          contactId={contact.id}
          aiJobId={contact.aiJobId}
          narrow={narrow}
          guardRef={contactGuard}
          onClose={() => setContact(null)}
          // A name edited here shows in an open work card on its next load (Pem 02/12, Q6: fine).
          onSaved={() => {}}
        />
      ) : null}
    </Ctx.Provider>
  )
}
