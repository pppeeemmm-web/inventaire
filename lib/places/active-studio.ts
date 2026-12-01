// Active studios (docs/archive/design/2026-11-29/ActiveStudios.md): « active » is read from a place's in-use dates
// (`place.valid_from` / `valid_to`, null = open-ended) against today — never typed, never stored.

export type InUse = { valid_from?: string | null; valid_to?: string | null }

/** Today as `YYYY-MM-DD` on this device's clock (Pem in Ireland or France sees the day he lives). */
export function localToday(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** In use on `today`: no dates = in use (open-ended); bounds included. */
export function isActiveOn(p: InUse, today: string): boolean {
  if (p.valid_from && today < p.valid_from) return false
  if (p.valid_to && today > p.valid_to) return false
  return true
}

/** Not started yet (a residency booked ahead). */
export function isUpcoming(p: InUse, today: string): boolean {
  return !!p.valid_from && today < p.valid_from
}

/** `YYYY-MM-DD` → `DD/MM/YYYY` (the dates line under a studio). */
export function dayLabel(iso: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso
}
