'use server'

// Rows for report sources the Atelier shell does not already hold (Contacts).
// Kaizen and Ventes reuse their own loaders (`listKaizen`, `fetchOrders`).

import { createClient } from '@/lib/supabase/server'
import { nonBusinessOnlyContactIds } from '@/lib/contacts/non-business-read'
import { loadChildRows, withContactDetails } from '@/lib/contacts/contact-details'

export type ReportContactRow = {
  ContactID: number
  Nom: string | null
  Prénom: string | null
  NomInstitution: string | null
  Type: string | null
  Role: string | null
  Ville: string | null
  Pays: string | null
  Email: string | null
  IndicatifPays1: string | null
  Téléphone1: string | null
  Actif: boolean | null
  is_team_member: boolean
  PropriétaireOeuvre: boolean | null
}

export async function listReportContacts(): Promise<{ rows: ReportContactRow[] } | { error: string }> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  // `select('*')`: the typed select parser rejects the accented column names.
  const { data, error } = await supabase.from('Contact').select('*').order('ContactID').limit(5000)
  if (error) return { error: error.message }
  // « Auteur »-only cards are not business contacts (lib/contacts/non-business-spheres.ts).
  const authorsOnly = await nonBusinessOnlyContactIds(supabase)
  // A « Privé » card keeps its details in the child rows only (admin / own login read them; the team gets none).
  const all = (data ?? []) as (ReportContactRow & { is_private?: boolean | null })[]
  const children = await loadChildRows(supabase, all.filter((c) => c.is_private).map((c) => c.ContactID))
  return {
    rows: all.filter((c) => !authorsOnly.has(c.ContactID)).map((raw) => {
      const c = children.has(raw.ContactID) ? withContactDetails(raw, children.get(raw.ContactID)) : raw
      return {
      ContactID: c.ContactID,
      Nom: c.Nom,
      Prénom: c.Prénom,
      NomInstitution: c.NomInstitution,
      Type: c.Type,
      Role: c.Role,
      Ville: c.Ville,
      Pays: c.Pays,
      Email: c.Email,
      IndicatifPays1: c.IndicatifPays1,
      Téléphone1: c.Téléphone1,
      Actif: c.Actif,
      is_team_member: c.is_team_member,
      PropriétaireOeuvre: c.PropriétaireOeuvre,
      }
    }),
  }
}
