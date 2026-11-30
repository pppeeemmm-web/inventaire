'use server'

// Rows for report sources the Atelier shell does not already hold (Contacts).
// Kaizen and Ventes reuse their own loaders (`listKaizen`, `fetchOrders`).

import { createClient } from '@/lib/supabase/server'
import { nonBusinessOnlyContactIds } from '@/lib/contacts/non-business-read'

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
  return {
    rows: ((data ?? []) as ReportContactRow[]).filter((c) => !authorsOnly.has(c.ContactID)).map((c) => ({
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
    })),
  }
}
