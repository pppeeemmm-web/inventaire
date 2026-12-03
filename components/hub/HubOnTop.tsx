'use client'

// F6 « open on top » on the phone /hub (scope sheet C1, spike decision A, Pem 02/12). The provider for /hub: a work
// link opens the REAL work card on top, loaded on the tap — /hub's first load fetches nothing new (the drawer's
// code is a `dynamic()` import, the data one GET, `/api/open/hubwork`, the Server Action `loadHubWorkCard` as fallback). The first tap also brings the card's small
// lookups, kept for the visit, so a later tap reads only the work. A person opens through the shared provider.

import dynamic from 'next/dynamic'
import { useCallback, useMemo, useRef, useState, useEffect, type ReactNode } from 'react'
import type { WorkDrawerGuardHandle } from '@/components/atelier/WorkDrawer'
import { OpenOnTopProvider } from '@/components/atelier/on-top/OpenOnTopProvider'
import type { HubWorkCardLookups } from '@/app/hub/work-card-actions'
import { fetchHubWorkCardOpen } from '@/lib/atelier/open-reads'
import { StudioPlacesProvider } from '@/lib/places/studio-places-context'
import { contactListLabel } from '@/lib/contacts/contact-display'
import { useI18n } from '@/lib/i18n/context'
import { toast } from '@/lib/ui/toast'
import type { Oeuvre } from '@/lib/types/database'

const loadDrawer = () => import('@/components/atelier/WorkDrawer').then((m) => m.WorkDrawer)
const WorkDrawer = dynamic(loadDrawer, { ssr: false })

type Card = { work: Oeuvre; themeIds: number[]; groupIds: string[] }

/** Tap → card painted, kept for the last tap (read by the field check, `window.__pemOnTopTiming`). */
type Timing = { id: number; tapAt: number; dataMs?: number; visibleMs?: number; withLookups: boolean }

export function HubOnTop({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [card, setCard] = useState<Card | null>(null)
  const [lookups, setLookups] = useState<HubWorkCardLookups | null>(null)
  const lookupsRef = useRef<HubWorkCardLookups | null>(null)
  const [selection, setSelection] = useState<Set<number>>(() => new Set())
  const busy = useRef<number | null>(null)
  const timing = useRef<Timing | null>(null)
  const openRef = useRef<number | null>(null)
  /** The open card's unsaved guard: a work link inside a dirty card asks Save / Discard / Cancel first (D1). */
  const guardRef = useRef<WorkDrawerGuardHandle | null>(null)
  openRef.current = card?.work.OeuvreID ?? null

  const openWork = useCallback(
    (id: number) => {
      if (openRef.current === id || busy.current === id) return
      busy.current = id
      const withLookups = lookupsRef.current == null
      timing.current = { id, tapAt: performance.now(), withLookups }
      // Code and data both started by the tap, in parallel.
      const code = loadDrawer()
      void fetchHubWorkCardOpen(id, withLookups)
        .then(async (res) => {
          await code
          if (busy.current !== id) return
          if (!res.ok) {
            console.warn('[hub work card]', id, res.error)
            toast.error(t('work_link_not_found'))
            return
          }
          if (timing.current?.id === id) timing.current.dataMs = Math.round(performance.now() - timing.current.tapAt)
          const show = () => {
            if (res.lookups) {
              lookupsRef.current = res.lookups
              setLookups(res.lookups)
            }
            setCard({ work: res.work, themeIds: res.themeIds, groupIds: res.groupIds })
          }
          // A card already open is replaced only through its own Save / Discard / Cancel (Cancel: nothing opens).
          const g = openRef.current != null ? guardRef.current : null
          if (g) g.runGuarded(show)
          else show()
        })
        .catch((e: unknown) => {
          console.warn('[hub work card]', e)
          toast.error(t('ontop_load_failed'))
        })
        .finally(() => {
          if (busy.current === id) busy.current = null
        })
    },
    [t],
  )

  // Card painted: the tap → card time for this tap.
  useEffect(() => {
    if (!card) return
    const tm = timing.current
    if (!tm || tm.id !== card.work.OeuvreID || tm.visibleMs != null) return
    const id = window.setTimeout(() => {
      tm.visibleMs = Math.round(performance.now() - tm.tapAt)
      ;(window as unknown as { __pemOnTopTiming?: Timing }).__pemOnTopTiming = { ...tm }
    }, 0)
    return () => window.clearTimeout(id)
  }, [card])

  const maps = useMemo(() => {
    if (!lookups || !card) return null
    const rec = <T,>(rows: T[], k: (r: T) => [number | string, string]) => Object.fromEntries(rows.map(k))
    return {
      tM: rec(lookups.techniques, (x) => [x.TechniqueID, x.Technique ?? '']) as Record<number, string>,
      sM: rec(lookups.supports, (x) => [x.SupportID, x.Support ?? '']) as Record<number, string>,
      fM: rec(lookups.formats, (x) => [x.FormatID, x.Format ?? '']) as Record<number, string>,
      cM: rec(lookups.contacts, (c) => [c.ContactID, contactListLabel(c, { institution: 'prefer', fallback: String(c.ContactID) })]) as Record<number, string>,
      pM: rec(lookups.presentations, (p) => [p.PresentationID, p.Nom ?? '']) as Record<number, string>,
      thM: rec(lookups.themes, (x) => [x.id, x.name]) as Record<number, string>,
      statusLabelMap: rec(lookups.statuses, (s) => [s.id, s.label]) as Record<number, string>,
      groupNameMap: rec(lookups.groups, (g) => [g.id, g.name]) as Record<string, string>,
      oeuvreThemeMap: new Map([[card.work.OeuvreID, card.themeIds]]),
      oeuvreGroupMap: new Map([[card.work.OeuvreID, card.groupIds]]),
    }
  }, [lookups, card])

  return (
    <OpenOnTopProvider openWork={openWork}>
      {children}
      {card && lookups && maps ? (
        <StudioPlacesProvider places={lookups.studioPlaces}>
          <WorkDrawer
            ref={guardRef}
            o={card.work}
            tM={maps.tM}
            sM={maps.sM}
            cM={maps.cM}
            pM={maps.pM}
            fM={maps.fM}
            thM={maps.thM}
            statusLabelMap={maps.statusLabelMap}
            groupNameMap={maps.groupNameMap}
            oeuvreThemeMap={maps.oeuvreThemeMap}
            oeuvreGroupMap={maps.oeuvreGroupMap}
            selection={selection}
            setSelection={setSelection}
            onClose={() => setCard(null)}
            onWorkSaved={(oid, patch) => setCard((c) => (c && c.work.OeuvreID === oid ? { ...c, work: { ...c.work, ...patch } } : c))}
            onJunctionSaved={(oid, themeIds, groupIds) => setCard((c) => (c && c.work.OeuvreID === oid ? { ...c, themeIds, groupIds } : c))}
            onOeuvreRemoved={(ids) => setCard((c) => (c && ids.includes(c.work.OeuvreID) ? null : c))}
            isAdmin={lookups.isAdmin}
            techniques={lookups.techniques}
            supports={lookups.supports}
            formats={lookups.formats}
            themes={lookups.themes}
            contacts={lookups.contacts}
            lazyAddresses
            groups={lookups.groups}
            presentations={lookups.presentations}
          />
        </StudioPlacesProvider>
      ) : null}
    </OpenOnTopProvider>
  )
}
