/** Absolute URL encoded on place QR labels (QrLabels.md §3): the place id, not its code, so a code can change
 *  without killing labels already stuck. Same origin rule as work labels: never the page's own (localhost) address. */
const DEFAULT_ORIGIN = 'https://www.thepemworkshop.com'

function publicOrigin(): string {
  const raw = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || process.env.NEXT_PUBLIC_APP_URL?.trim() || '').replace(/\/$/, '')
  return raw || DEFAULT_ORIGIN
}

export function placeLabelPath(placeId: number): string {
  return `/atelier/p/${placeId}`
}

export function placeLabelUrl(placeId: number): string {
  return `${publicOrigin()}${placeLabelPath(placeId)}`
}
