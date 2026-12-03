import { contactDetails } from '@/lib/contacts/contact-details'

/**
 * What the Contacts list shows and searches for one card (T-188 slice 5): the primary e-mail and phone, the
 * cities, the « active » flag, the notes, and the text the search box looks in. Built on the server for every
 * card the caller may browse (`readContactListIndex`, served with the tab's one GET read), and again in the
 * browser for a card whose full rows are loaded (opened, saved): the same function both sides, so the list
 * reads the same before and after an edit. Pure: no read, no client.
 */

export type ListEntryInline = {
  Email?: string | null
  IndicatifPays1?: string | null
  Téléphone1?: string | null
  IndicatifPays2?: string | null
  Téléphone2?: string | null
  Ville?: string | null
  Pays?: string | null
  Notes?: string | null
  PersonneResponsable?: string | null
  RoleResponsable?: string | null
  Actif?: boolean | null
}

export type ListEntryRows = {
  emails: readonly { email: string; is_primary?: boolean | null }[]
  phones: readonly { country_code?: string | null; phone: string; is_primary?: boolean | null }[]
  websites: readonly { url: string; label?: string | null }[]
  socials: readonly { platform: string; handle: string }[]
  places: readonly { ville?: string | null; pays?: string | null; adresse?: string | null; label?: string | null; position?: number | null }[]
}

export type ContactListEntry = {
  /** Primary e-mail as the list shows it ('' = none). */
  email: string
  /** Primary phone with its code ('' = none). */
  phone: string
  /** Cities of the card's places, « A / B »; else the card's own city; '' = none. */
  cities: string
  actif: boolean | null
  /** Exact notes (the batch « append » carries them so a change made meanwhile is refused, not lost). */
  notes: string | null
  /** Search text by field (the name fields come from the list row itself). */
  find: { all: string; city: string; email: string }
  /** Every phone as [code, number], for a number typed any way (lib/contacts/phone-search.ts). */
  phoneList: [string | null | undefined, string | null | undefined][]
}

export type ContactWorkCounts = { owner: Record<number, number>; loc: Record<number, number>; buyer: Record<number, number> }

export type ContactListIndex = {
  entries: Record<number, ContactListEntry>
  /** Works per card as owner / custodian / buyer, for the readable cards only. */
  works: ContactWorkCounts
  roles: string[]
}

export function fmtPhone(ind: string | null | undefined, num: string | null | undefined): string | null {
  if (!num) return null
  return ind ? `${ind} ${num}` : num
}

/** Imported rows sometimes hold pasted HTML (`<a href=…>`): show the text, never the markup. */
export function plainEmail(raw: string): string {
  if (!raw.includes('<')) return raw
  const mailto = /mailto:([^"'>\s]+)/i.exec(raw)
  if (mailto) return mailto[1]
  return raw.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim()
}

export function buildContactListEntry(inline: ListEntryInline | null | undefined, rows: ListEntryRows): ContactListEntry {
  const ex = inline ?? {}
  const details = contactDetails(ex, { emails: [...rows.emails], phones: [...rows.phones] })
  const places = [...rows.places].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
  const cities = places.map((a) => a.ville).filter((v): v is string => !!v)
  const addrStr = places.map((a) => [a.ville, a.pays, a.adresse, a.label].filter(Boolean).join(' ')).join(' ')
  const emailStr = rows.emails.map((e) => e.email).join(' ')
  const phoneStr = rows.phones.map((p) => fmtPhone(p.country_code, p.phone) ?? p.phone).join(' ')
  const webStr = rows.websites.map((w) => `${w.url} ${w.label ?? ''}`).join(' ')
  const socialStr = rows.socials.map((s) => `${s.platform} ${s.handle}`).join(' ')
  const all = [
    emailStr, ex.Email,
    phoneStr, ex.Téléphone1, ex.Téléphone2,
    webStr,
    ex.Notes,
    socialStr,
    ex.PersonneResponsable, ex.RoleResponsable,
    addrStr,
  ].filter(Boolean).join(' ')
  return {
    email: plainEmail(details.email ?? ''),
    phone: details.phoneFull ?? '',
    cities: cities.length > 0 ? cities.join(' / ') : (ex.Ville ?? ''),
    actif: ex.Actif ?? null,
    notes: ex.Notes ?? null,
    find: {
      all: all.toLowerCase(),
      city: (addrStr || [ex.Ville, ex.Pays].filter(Boolean).join(' ')).toLowerCase(),
      email: [emailStr, ex.Email].filter(Boolean).join(' ').toLowerCase(),
    },
    phoneList: [
      ...rows.phones.map((p) => [p.country_code, p.phone] as [string | null | undefined, string]),
      [ex.IndicatifPays1, ex.Téléphone1],
      [ex.IndicatifPays2, ex.Téléphone2],
    ],
  }
}

export const EMPTY_WORK_COUNTS: ContactWorkCounts = { owner: {}, loc: {}, buyer: {} }
