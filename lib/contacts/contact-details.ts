import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * One rule for a card's e-mail / phone / address line (PrivateCards.scope.md): the child rows are the home
 * (`contact_emails`, `contact_phones`, `contact_place_lines`); the inline `Contact` columns are only a fallback.
 * A « Privé » card has its inline columns empty (details are admin / own login only), so a reader that
 * looks only at the inline columns shows nothing for it. Every reader of these values goes through here.
 * Pure functions + one loader; the loader asks the caller's own client, so RLS decides what comes back
 * (a team login gets no child row of a private card — name and role only).
 */

export type InlineContactDetails = {
  Email?: string | null
  IndicatifPays1?: string | null
  Téléphone1?: string | null
  Adresse?: string | null
  CodePostal?: string | null
  Ville?: string | null
  Pays?: string | null
}

export type ChildEmailRow = { contact_id?: number; email: string; is_primary?: boolean | null }
export type ChildPhoneRow = { contact_id?: number; country_code?: string | null; phone: string; is_primary?: boolean | null }
export type ChildPlaceRow = {
  contact_id?: number
  adresse?: string | null
  code_postal?: string | null
  ville?: string | null
  pays?: string | null
  position?: number | null
  is_primary?: boolean | null
}

export type ChildRows = {
  emails: ChildEmailRow[]
  phones: ChildPhoneRow[]
  places: ChildPlaceRow[]
}

export const EMPTY_CHILD_ROWS: ChildRows = { emails: [], phones: [], places: [] }

export type ContactDetails = {
  email: string | null
  /** « +33 », null when none. */
  phoneCode: string | null
  /** The number without its code. */
  phone: string | null
  /** « +33 6 74 89 02 54 » (code + number), null when no phone. */
  phoneFull: string | null
  address: string | null
  postcode: string | null
  city: string | null
  country: string | null
}

const clean = (v: string | null | undefined): string | null => {
  const s = v?.trim()
  return s ? s : null
}

/** « +33 6 74… » from the two stored fields; null when there is no number. */
export function formatPhone(code: string | null | undefined, num: string | null | undefined): string | null {
  const n = clean(num)
  if (!n) return null
  const c = clean(code)
  return c ? `${c} ${n}` : n
}

/** The details of a card: child rows first (primary, else first), the inline columns as fallback. */
export function contactDetails(inline: InlineContactDetails | null | undefined, rows?: Partial<ChildRows> | null): ContactDetails {
  const emails = rows?.emails ?? []
  const phones = rows?.phones ?? []
  const places = [...(rows?.places ?? [])].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))

  const email = clean(emails.find((e) => e.is_primary && clean(e.email))?.email) ?? clean(emails.find((e) => clean(e.email))?.email) ?? clean(inline?.Email)

  const phoneRow = phones.find((p) => p.is_primary && clean(p.phone)) ?? phones.find((p) => clean(p.phone))
  const phoneCode = phoneRow ? clean(phoneRow.country_code) : clean(inline?.IndicatifPays1)
  const phone = phoneRow ? clean(phoneRow.phone) : clean(inline?.Téléphone1)

  const place =
    places.find((p) => p.is_primary && (clean(p.adresse) || clean(p.ville) || clean(p.pays))) ??
    places.find((p) => clean(p.adresse) || clean(p.ville) || clean(p.pays))
  // Per field: a place line without a city keeps the card's own city.
  const address = clean(place?.adresse) ?? clean(inline?.Adresse)
  const postcode = clean(place?.code_postal) ?? clean(inline?.CodePostal)
  const city = clean(place?.ville) ?? clean(inline?.Ville)
  const country = clean(place?.pays) ?? clean(inline?.Pays)

  return { email, phoneCode, phone, phoneFull: formatPhone(phoneCode, phone), address, postcode, city, country }
}

/**
 * An inline-shaped copy of a card with the details filled from its child rows — for readers (and their
 * existing helpers) that take the old inline columns. Other fields pass through unchanged.
 */
export function withContactDetails<T extends InlineContactDetails>(inline: T, rows?: Partial<ChildRows> | null): T {
  const d = contactDetails(inline, rows)
  return {
    ...inline,
    Email: d.email,
    IndicatifPays1: d.phoneCode,
    Téléphone1: d.phone,
    Adresse: d.address,
    CodePostal: d.postcode,
    Ville: d.city,
    Pays: d.country,
  }
}

const CHUNK = 200

/**
 * Child rows of many cards, by card id, through the caller's client. A team login gets nothing for a private
 * card (RLS), the admin and the card's own login get everything. A failed read gives an empty map: the readers
 * then fall back to the inline columns, never crash.
 */
export async function loadChildRows(sb: SupabaseClient, ids: number[]): Promise<Map<number, ChildRows>> {
  const out = new Map<number, ChildRows>()
  const uniq = [...new Set(ids.filter((n) => Number.isFinite(n)))]
  const slot = (id: number): ChildRows => {
    let r = out.get(id)
    if (!r) {
      r = { emails: [], phones: [], places: [] }
      out.set(id, r)
    }
    return r
  }
  for (let i = 0; i < uniq.length; i += CHUNK) {
    const part = uniq.slice(i, i + CHUNK)
    const [e, p, a] = await Promise.all([
      sb.from('contact_emails').select('contact_id, email, is_primary').in('contact_id', part),
      sb.from('contact_phones').select('contact_id, country_code, phone, is_primary').in('contact_id', part),
      sb.from('contact_place_lines').select('contact_id, adresse, code_postal, ville, pays, position, is_primary').in('contact_id', part).order('position'),
    ])
    for (const r of (e.data ?? []) as (ChildEmailRow & { contact_id: number })[]) slot(r.contact_id).emails.push(r)
    for (const r of (p.data ?? []) as (ChildPhoneRow & { contact_id: number })[]) slot(r.contact_id).phones.push(r)
    for (const r of (a.data ?? []) as (ChildPlaceRow & { contact_id: number })[]) slot(r.contact_id).places.push(r)
  }
  return out
}

/**
 * Rows of cards whose inline `Email` is empty (a « Privé » card) get their primary e-mail from `contact_emails`.
 * One extra read, only for those rows; a caller that may not read the child rows (RLS) keeps the empty value.
 */
export async function fillPrimaryEmails<T extends { ContactID: number; Email?: string | null }>(sb: SupabaseClient, rows: T[]): Promise<T[]> {
  const empty = rows.filter((r) => !r.Email?.trim()).map((r) => r.ContactID)
  if (!empty.length) return rows
  const kids = await loadChildRows(sb, empty)
  return rows.map((r) => (r.Email?.trim() ? r : { ...r, Email: contactDetails(r, kids.get(r.ContactID)).email }))
}
