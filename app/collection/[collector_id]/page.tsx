// Collector portal — /collection/:collector_id
import { byWorkYearDesc, type WorkYearFields } from '@/lib/dated'
import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import PortalLayout from '@/components/portals/PortalLayout'
import { contactProseLabel } from '@/lib/contacts/contact-display'

export default async function CollectionPage({
  params,
}: {
  params: Promise<{ collector_id: string }>
}) {
  const { collector_id } = await params
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return notFound()

  const { data: contact } = await supabase
    .from('Contact')
    .select('ContactID, NomInstitution, Nom, "Prénom", Role')
    .eq('ContactID', parseInt(collector_id))
    .eq('auth_user_id', user.id)
    .single()

  if (!contact) return notFound()

  const { data: works } = await supabase
    .from('Oeuvres')
    .select('OeuvreID, Titre, "Année", annee_precision, annee_circa, Hauteur, Largeur, Profondeur, txtImageNameLink')
    .is('deleted_at', null)
    .eq('AcheteurID', parseInt(collector_id))
    .order('Année', { ascending: false })
  // The year a work is dated by (a decade on its last year, « c. » on its year): lib/dated.ts, Pem 2026-11-30.
  if (Array.isArray(works)) (works as WorkYearFields[]).sort(byWorkYearDesc)

  return (
    <PortalLayout 
      title="Collection Privée"
      subtitle={contactProseLabel(contact, { institution: 'none', fallback: '' })}
      userName={user.email || 'Collectionneur'}
      works={works || []}
    />
  )
}
