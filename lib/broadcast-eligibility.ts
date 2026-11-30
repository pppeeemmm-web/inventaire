/** Inventory broadcast feed — eligibility + safe public payloads for middleware (Make/n8n). */

import { formatAnnee, workAnchorYear } from '@/lib/dated'
import { imageUrl, thumbUrl } from '@/lib/data'

/** Minimal Oeuvres columns needed for eligibility checks. */
export type BroadcastOeuvreRow = {
  OeuvreID: number
  deleted_at?: string | null
  is_public: boolean | null
  broadcast_ready: boolean | null
  txtImageNameLink: string | null
  broadcast_caption_seed?: string | null
}

export function isBroadcastEligible(o: BroadcastOeuvreRow): boolean {
  if (o.deleted_at) return false
  if (!o.is_public) return false
  if (!o.broadcast_ready) return false
  if (!String(o.txtImageNameLink ?? '').trim()) return false
  return true
}

/** Lowercase platform slug for dedupe key (e.g. instagram, linkedin). */
export function normalizeBroadcastPlatform(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null
  const p = raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')
  if (!p || p.length > 64) return null
  return p
}

export type BroadcastFeedItem = {
  oeuvreId: number
  titre: string | null
  /** ISO-ish Année from DB; year as integer in `anneeYear` when parsable */
  annee: string | null
  anneeYear: number | null
  /** The year as a caption prints it: « 1999 », « c. 1999 », « années 1990 » (lib/dated.ts; Pem 29/11 §6.4). */
  anneeLabel: string
  hauteur: string | null
  largeur: string | null
  profondeur: string | null
  techniqueLabel: string | null
  supportLabel: string | null
  imageUrl: string | null
  thumbUrl: string | null
  captionSeed: string | null
}

export type BroadcastFeedWorkRow = BroadcastOeuvreRow & {
  Titre: string | null
  Année: string | null
  annee_precision?: string | null
  annee_circa?: boolean | null
  Hauteur: string | null
  Largeur: string | null
  Profondeur: string | null
  Technique: number | null
  Support: number | null
}

export function buildBroadcastFeedItem(
  row: BroadcastFeedWorkRow,
  techniqueLabel: string | null,
  supportLabel: string | null,
): BroadcastFeedItem {
  const file = row.txtImageNameLink
  // The year a work is dated by (a decade → its last year; « c. 1999 » → 1999): lib/dated.ts workAnchorYear.
  const y = workAnchorYear(row)
  const seed = (row.broadcast_caption_seed ?? '').toString().trim()
  return {
    oeuvreId: row.OeuvreID,
    titre: row.Titre ?? null,
    annee: row.Année ?? null,
    anneeYear: y,
    anneeLabel: formatAnnee(row.Année, row.annee_precision, row.annee_circa, 'fr-FR'),
    hauteur: row.Hauteur ?? null,
    largeur: row.Largeur ?? null,
    profondeur: row.Profondeur ?? null,
    techniqueLabel,
    supportLabel,
    imageUrl: imageUrl(file),
    thumbUrl: thumbUrl(file),
    captionSeed: seed || null,
  }
}
