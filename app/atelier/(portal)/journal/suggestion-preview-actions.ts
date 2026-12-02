'use server'

// One read for the ✦ suggestion preview card (components/journal/SuggestionPreview.tsx): what the suggested thing is,
// read only when the card opens (PRINCIPLES 5, G5). Only reads. Admin only: the PC's suggestions go to Pem alone.

import { createClient } from '@/lib/supabase/server'
import { logError } from '@/lib/error-reporter/server'
import { fetchWorkPreview } from '@/app/atelier/works/preview-actions'
import { cleanExcerpt } from '@/lib/ideas/glimpse'

export type SuggestionKind = 'work' | 'idea' | 'person'
export type SuggestionPreviewData = {
  kind: SuggestionKind
  title: string | null
  /** The first lines of text (plain), or '' when there is none. */
  text: string
  /** A picture key (`imageUrl()` / `Thumb` file), or null. */
  image: string | null
  /** One short line under the title (technique · year, institution · city…). */
  meta: string | null
}
type Err = { error: string }

const clip = (s: string | null | undefined, max = 360) => {
  const t = cleanExcerpt(s)
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

export async function fetchSuggestionPreview(input: { workId?: number | null; conceptId?: string | null; contactId?: number | null }): Promise<SuggestionPreviewData | Err> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { error: 'auth' }
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (!isAdmin) return { error: 'not_allowed' }

  if (input.workId != null) {
    const w = await fetchWorkPreview(Number(input.workId))
    if (!w) return { error: 'not_found' }
    const year = w.annee ? w.annee.slice(0, 4) : null
    return { kind: 'work', title: w.title, text: '', image: w.image, meta: [w.technique, year, w.size].filter(Boolean).join(' · ') || null }
  }
  if (input.contactId != null) {
    const { data, error } = await supabase
      .from('Contact')
      .select('"Prénom", Nom, NomInstitution, Ville, Notes')
      .eq('ContactID', Number(input.contactId))
      .maybeSingle()
    if (error) {
      await logError('journal: suggestion preview (person)', error)
      return { error: error.message }
    }
    if (!data) return { error: 'not_found' }
    const c = data as unknown as { Prénom: string | null; Nom: string | null; NomInstitution: string | null; Ville: string | null; Notes: string | null }
    const name = [c.Prénom, c.Nom].map((v) => v?.trim()).filter(Boolean).join(' ') || c.NomInstitution?.trim() || null
    const meta = [name && c.NomInstitution?.trim() !== name ? c.NomInstitution?.trim() : null, c.Ville?.trim()].filter(Boolean).join(' · ') || null
    return { kind: 'person', title: name, text: clip(c.Notes), image: null, meta }
  }
  if (input.conceptId) {
    const { data, error } = await supabase.from('concept').select('titre, description, notes, medium, oeuvre_id').eq('id', input.conceptId).maybeSingle()
    if (error) {
      await logError('journal: suggestion preview (idea)', error)
      return { error: error.message }
    }
    if (!data) return { error: 'not_found' }
    const c = data as { titre: string | null; description: string | null; notes: string | null; medium: string | null; oeuvre_id: number | null }
    const cover = c.oeuvre_id != null ? (await fetchWorkPreview(c.oeuvre_id))?.image ?? null : null
    return { kind: 'idea', title: c.titre, text: clip(c.description) || clip(c.notes), image: cover, meta: c.medium?.trim() || null }
  }
  return { error: 'bad_input' }
}
