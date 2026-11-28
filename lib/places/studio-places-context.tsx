'use client'

/**
 * The studio tree (studio › zone › furniture › box) for the whole Atelier shell — loaded once with the post-paint bundle
 * (`fetchAtelierShellPostPaint`), read by every screen that says where a work is (`whereOf`, WorksInBoxes.md §2).
 * Empty until the bundle arrives: a work in a box then reads like a work with no address, as before.
 */
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { buildWhereIndex, type StudioPlace, type WhereIndex, type WhereLine } from './work-where'

const EMPTY: StudioPlace[] = []
const StudioPlacesContext = createContext<StudioPlace[]>(EMPTY)

export function StudioPlacesProvider({ places, children }: { places: StudioPlace[]; children: ReactNode }) {
  return <StudioPlacesContext.Provider value={places}>{children}</StudioPlacesContext.Provider>
}

export function useStudioPlaces(): StudioPlace[] {
  return useContext(StudioPlacesContext)
}

/** The lookup `whereOf` reads: the holder lines + the studio tree. */
export function useWhereIndex(addresses: readonly WhereLine[]): WhereIndex {
  const places = useStudioPlaces()
  return useMemo(() => buildWhereIndex(addresses, places), [addresses, places])
}
