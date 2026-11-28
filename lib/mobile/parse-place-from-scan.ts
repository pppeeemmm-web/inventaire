/**
 * A place label read by the scanner or typed (QrLabels.md §3): `…/atelier/p/<id>` (printed QR) → the id;
 * `…/atelier/p/<CODE>` or a typed code (`MRS-1-3`, any case) → the code. A code always starts with a letter
 * (database check place_code_shape), so digits alone stay a work number (`parseWorkIdFromScanText`).
 */
const PATH_RE = /\/atelier\/p\/([A-Za-z0-9-]{1,16})(?:[/?#]|$)/
const CODE_RE = /^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*$/

export type PlaceRef = { id: number } | { code: string }

export function parsePlaceFromScanText(raw: string): PlaceRef | null {
  const s = raw.trim()
  if (!s) return null
  const m = s.match(PATH_RE)
  const v = m?.[1] ?? s
  if (/^\d{1,12}$/.test(v)) return m ? { id: Number(v) } : null
  const code = v.toUpperCase().replace(/\s+/g, '-')
  return CODE_RE.test(code) && code.length <= 16 ? { code } : null
}
