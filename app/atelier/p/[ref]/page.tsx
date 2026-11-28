import { redirect } from 'next/navigation'
import { resolvePlaceRef } from '@/app/atelier/(portal)/stock/place-actions'

/**
 * What a place QR label opens (QrLabels.md §3): `/atelier/p/<id>` (printed) or `/atelier/p/<CODE>` (typed) →
 * Stock › Équipement at that place. An archived place lands on its parent with a line saying it is gone.
 * The middleware already sends a signed-out visitor to /login and back here.
 */
export default async function PlaceLabelPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params
  const r = await resolvePlaceRef(decodeURIComponent(ref))
  if ('error' in r) redirect(`/atelier/stock?view=equipment&place_missing=${encodeURIComponent(ref)}`)
  const q = new URLSearchParams({ view: 'equipment', place: String(r.id) })
  if (r.gone) q.set('gone', r.gone)
  redirect(`/atelier/stock?${q.toString()}`)
}
