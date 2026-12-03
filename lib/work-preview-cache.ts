// Work previews for `WorkRef` / `WorkChip`, cached for the session. Numbers asked for in the same moment
// (one render of a list) go to the server in one call (R4, Pem 2026-11-17).

import type { WorkPreview } from '@/app/atelier/works/preview-actions'
import { fetchWorkPreviewsOpen } from '@/lib/atelier/open-reads'
import { formatAnnee } from '@/lib/dated'

const cache = new Map<number, Promise<WorkPreview | null>>()
let pending: { id: number; resolve: (p: WorkPreview | null) => void }[] = []
let scheduled = false

function flush() {
  scheduled = false
  const batch = pending
  pending = []
  const ids = batch.map((b) => b.id)
  fetchWorkPreviewsOpen(ids).then(
    (rows) => {
      const byId = new Map(rows.map((r) => [r.id, r]))
      for (const b of batch) b.resolve(byId.get(b.id) ?? null)
    },
    () => {
      for (const b of batch) {
        cache.delete(b.id)
        b.resolve(null)
      }
    },
  )
}

export function loadWorkPreview(id: number): Promise<WorkPreview | null> {
  let p = cache.get(id)
  if (!p) {
    p = new Promise<WorkPreview | null>((resolve) => {
      pending.push({ id, resolve })
      if (!scheduled) {
        scheduled = true
        setTimeout(flush, 0)
      }
    })
    cache.set(id, p)
  }
  return p
}

/** Seed the cache from data a screen already has (no request). */
export function primeWorkPreview(p: WorkPreview) {
  if (!cache.has(p.id)) cache.set(p.id, Promise.resolve(p))
}

/** A preview's year as the shared formatter prints it (« 2024 », « c. 2024 », « années 1990 »); null when none. */
export function previewYear(p: Pick<WorkPreview, 'annee' | 'anneePrecision' | 'anneeCirca'> | null | undefined, lang: string): string | null {
  return p ? formatAnnee(p.annee, p.anneePrecision, p.anneeCirca, lang === 'en' ? 'en-GB' : 'fr-FR') || null : null
}

/** « Sans titre · 2024 · huile » — never the number alone (912 works have no title). `year` = text already printed
 * through the shared formatter (`previewYear`, `formatAnnee`). */
export function untitledLine(p: { year?: string | null; technique?: string | null } | null | undefined, untitled: string): string {
  return [untitled, p?.year, p?.technique?.toLowerCase()].filter(Boolean).join(' · ')
}
