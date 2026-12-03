'use server'

// The Contacts list's own data (T-188 slice 5): per card the primary e-mail and phone, the cities, the search
// text, the « active » flag, the notes, and how many works it owns / holds / bought — what the list shows and
// searches. Served by the tab's one GET read (`GET /api/open/contacts`, lib/atelier/contact-open-read.ts) and
// called directly only as that read's fallback or after an import / merge. Replaces the tab's browser reads of
// every e-mail / phone / website / social / address row and the whole catalogue (for three counts).
//
// Who sees what: team only (401-style refusal otherwise). A private card (`Contact.is_private`) is admin only:
// for anyone else it is left out of the card read itself, so none of its details, notes or work counts is
// read here or sent. Detail rows are asked for the listed cards only (`.in`), on the caller's RLS client.

import { createClient } from '@/lib/supabase/server'
import {
  buildContactListEntry,
  type ContactListEntry,
  type ContactListIndex,
  type ListEntryInline,
  type ListEntryRows,
} from '@/lib/contacts/contact-list-entry'

const NOT_PRIVATE = 'is_private.is.null,is_private.eq.false'
const PAGE = 1000

type Row = Record<string, unknown>
type Res = { data: unknown; error: { message: string } | null }

function byContact<T extends Row>(rows: T[]): Map<number, T[]> {
  const m = new Map<number, T[]>()
  for (const r of rows) {
    const id = Number(r.contact_id)
    const list = m.get(id)
    if (list) list.push(r)
    else m.set(id, [r])
  }
  return m
}

export async function readContactListIndex(): Promise<{ ok: true; index: ContactListIndex } | { error: string }> {
  const supabase = await createClient()
  const [{ data: isTeam }, { data: admin }] = await Promise.all([supabase.rpc('is_team'), supabase.rpc('is_admin')])
  if (!isTeam) return { error: 'auth' }
  const isAdmin = admin === true

  // Independent of which cards are listed: started now, alongside the cards read.
  const worksP = readWorkContactColumns(supabase)
  const rolesP = supabase.from('tblRole').select('Nom').order('Nom')
  const cols =
    'ContactID, Email, IndicatifPays1, "Téléphone1", IndicatifPays2, "Téléphone2", Ville, Pays, Notes, PersonneResponsable, RoleResponsable, Actif'
  const cardsRes = isAdmin
    ? await supabase.from('Contact').select(cols).order('ContactID')
    : await supabase.from('Contact').select(cols).or(NOT_PRIVATE).order('ContactID')
  if (cardsRes.error) return { error: cardsRes.error.message }
  const cards = (cardsRes.data ?? []) as unknown as (ListEntryInline & { ContactID: number })[]
  const ids = cards.map((c) => c.ContactID)
  if (ids.length === 0) return { ok: true, index: { entries: {}, works: { owner: {}, loc: {}, buyer: {} }, roles: [] } }

  // The detail tables are not in the generated types' narrow shape we need here: plain rows.
  const db = supabase as unknown as {
    from: (t: string) => { select: (c: string) => { in: (col: string, v: number[]) => PromiseLike<Res> } }
  }
  const [emailRes, phoneRes, webRes, socialRes, placeRes, rolesRes, works] = await Promise.all([
    db.from('contact_emails').select('contact_id, email, is_primary').in('contact_id', ids),
    db.from('contact_phones').select('contact_id, country_code, phone, is_primary').in('contact_id', ids),
    db.from('contact_websites').select('contact_id, url, label').in('contact_id', ids),
    db.from('contact_socials').select('contact_id, platform, handle').in('contact_id', ids),
    // Without the view's `others` column: it is a per-row count, the slow part of this view (SlowScreens §1).
    db.from('contact_place_lines').select('contact_id, ville, pays, adresse, label, position').in('contact_id', ids),
    rolesP,
    worksP,
  ])
  for (const r of [emailRes, phoneRes, webRes, socialRes, placeRes, rolesRes]) if (r.error) return { error: r.error.message }
  if ('error' in works) return { error: works.error }

  const emails = byContact((emailRes.data ?? []) as Row[])
  const phones = byContact((phoneRes.data ?? []) as Row[])
  const webs = byContact((webRes.data ?? []) as Row[])
  const socials = byContact((socialRes.data ?? []) as Row[])
  const places = byContact((placeRes.data ?? []) as Row[])

  const entries: Record<number, ContactListEntry> = {}
  for (const c of cards) {
    const id = c.ContactID
    const rows = {
      emails: emails.get(id) ?? [],
      phones: phones.get(id) ?? [],
      websites: webs.get(id) ?? [],
      socials: socials.get(id) ?? [],
      places: places.get(id) ?? [],
    } as unknown as ListEntryRows
    entries[id] = buildContactListEntry(c, rows)
  }

  // Counts for the listed cards only: a private card's count never reaches a non-admin.
  const listed = new Set(ids)
  const owner: Record<number, number> = {}
  const loc: Record<number, number> = {}
  const buyer: Record<number, number> = {}
  const bump = (m: Record<number, number>, id: number | null) => {
    if (id != null && listed.has(id)) m[id] = (m[id] ?? 0) + 1
  }
  for (const w of works.rows) {
    bump(owner, w.ContactID)
    bump(loc, w.LocalisationID)
    bump(buyer, w.AcheteurID)
  }

  const roles = ((rolesRes.data ?? []) as { Nom: string | null }[]).map((r) => r.Nom).filter((n): n is string => !!n)
  return { ok: true, index: { entries, works: { owner, loc, buyer }, roles } }
}

type WorkPeople = { ContactID: number | null; LocalisationID: number | null; AcheteurID: number | null }

/**
 * Owner / custodian / buyer of every live work tied to someone: three id columns (~30 kB), paged past the
 * API's 1 000-row cap. The counts are summed on the server; a grouped count in the database would be the
 * proper home (needs SQL — follow-up, SlowScreens slice 5).
 */
async function readWorkContactColumns(supabase: Awaited<ReturnType<typeof createClient>>): Promise<{ rows: WorkPeople[] } | { error: string }> {
  const rows: WorkPeople[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from('Oeuvres')
      .select('OeuvreID, ContactID, LocalisationID, AcheteurID')
      .is('deleted_at', null)
      .or('ContactID.not.is.null,LocalisationID.not.is.null,AcheteurID.not.is.null')
      .order('OeuvreID')
      .range(from, from + PAGE - 1)
    if (error) return { error: error.message }
    const page = (data ?? []) as unknown as WorkPeople[]
    rows.push(...page)
    if (page.length < PAGE) break
  }
  return { rows }
}
