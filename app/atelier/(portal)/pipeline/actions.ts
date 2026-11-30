'use server'

import { createClient } from '@/lib/supabase/server'
import { logSystemEvent } from '@/lib/utils/logging'
import { fileProcessPapers } from '@/lib/pipeline/process-papers'

// ── Types ─────────────────────────────────────────────────────────────────────

export type PipelineProcessType =
  | 'prix' | 'residence' | 'expedition' | 'consignment' | 'exposition'
  | 'pr' | 'visite_atelier' | 'salon' | 'livre' | 'collaboration'
  | 'evenement' | 'correspondance' | 'autre'

const DEFAULT_ETAPES: Record<string, string[]> = {
  collaboration:   ['Premier contact', 'Proposition', 'Accord', 'Production', 'Livraison'],
  consignment:     ['Proposition', 'Contrat', 'Livraison', 'En vente', 'Retour / Vente'],
  correspondance:  ['Brouillon', 'Envoyé', 'Réponse reçue'],
  evenement:       ['Concept', 'Planning', 'Communication', 'Jour J', 'Suivi'],
  expedition:      ['Préparation', 'Emballage', 'En transit', 'Livré', 'Confirmé'],
  exposition:      ['Concept', 'Sélection', 'Production', 'Installation', 'Vernissage', 'Décrochage'],
  livre:           ['Concept', 'Éditorial', 'Textes & Images', 'Mise en page', 'Impression', 'Distribution'],
  pr:              ['Stratégie', 'Contact', 'En cours', 'Publié'],
  prix:            ['Dossier', 'Soumission', 'Présélection', 'Résultat'],
  residence:       ['Dossier', 'Soumission', 'Entretien', 'Résultat'],
  salon:           ['Candidature', 'Sélection', 'Logistique', 'Installation', 'Foire', 'Retour'],
  visite_atelier:  ['Invitation', 'Confirmation', 'Visite', 'Suivi'],
  autre:           ['Étape 1', 'Étape 2', 'Étape 3'],
}

// ── Auth guard ────────────────────────────────────────────────────────────────

async function guardTeam() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Non authentifié' as const, supabase: null }
  const { data: isTeam } = await supabase.rpc('is_team')
  if (!isTeam) return { error: 'Accès refusé' as const, supabase: null }
  return { error: null, supabase }
}

// ── Convert Concept to Process ──────────────────────────────────────────────

export async function convertConceptToProcess(conceptId: string, type: PipelineProcessType) {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  // R1 Idées: only Pem (admin) changes an idea (this flips its statut).
  const { data: isAdmin } = await supabase.rpc('is_admin')
  if (isAdmin !== true) return { error: 'admin' }

  // 1. Fetch concept
  const { data: concept, error: fetchErr } = await supabase
    .from('concept')
    .select('*')
    .eq('id', conceptId)
    .single()

  if (fetchErr || !concept) return { error: 'Concept non trouvé' }

  // 2. Create process
  const { data: process, error: procErr } = await supabase
    .from('suivi_process')
    .insert({
      nom:    concept.titre,
      type:   type,
      notes:  concept.description,
      statut: 'en_cours',
    })
    .select()
    .single()

  if (procErr || !process) return { error: procErr?.message ?? 'Erreur création process' }

  // 3. Create default steps
  const steps = DEFAULT_ETAPES[type] || DEFAULT_ETAPES.autre
  const etapeInserts = steps.map((nom, i) => ({
    process_id: process.id,
    nom,
    position: i + 1,
    statut: i === 0 ? 'en_cours' : 'a_faire'
  }))

  await supabase.from('suivi_etape').insert(etapeInserts)

  // 4. Update concept status
  await supabase
    .from('concept')
    .update({ statut: 'en_cours' }) // Or a new status like 'in_pipeline'
    .eq('id', conceptId)

  return { ok: true, processId: process.id }
}

/** Field Verb 4 — append an étape to the active process (mobile swipe-nudge). */
export async function quickAddEtape(processId: string): Promise<{ ok: true } | { error: string }> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }

  const { data: steps } = await supabase
    .from('suivi_etape')
    .select('id, position')
    .eq('process_id', processId)
    .order('position', { ascending: false })
    .limit(1)

  const nextPos = ((steps?.[0]?.position as number | undefined) ?? 0) + 1
  const { error } = await supabase.from('suivi_etape').insert({
    process_id: processId,
    nom: `Étape ${nextPos}`,
    position: nextPos,
    statut: 'a_faire',
  })
  if (error) return { error: error.message }
  await logSystemEvent({
    eventType: 'SYSTEM_CONFIG',
    tableName: 'suivi_etape',
    metadata: { action: 'quick_add_etape', processId },
  })
  return { ok: true }
}

/** Field Verb 4 — mark process terminé from swipe-right nudge. */
export async function quickMarkProcessDone(processId: string): Promise<{ ok: true } | { error: string }> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }

  const { data: done, error } = await supabase.from('suivi_process').update({ statut: 'termine' }).eq('id', processId).select('id')
  if (error) return { error: error.message }
  if (!done?.length) return { error: 'gone' }
  // Its papers follow (Applications/Past), as through `setProcessStatus` (no caller today — kept in step). The status is
  // saved either way: a failed move is logged below, never turned into « not saved ».
  const filed = await fileProcessPapers(supabase, processId)
  await logSystemEvent({
    eventType: 'SYSTEM_CONFIG',
    tableName: 'suivi_process',
    rowId: processId,
    metadata: { action: 'quick_mark_done', ...('error' in filed ? { papers_error: filed.error } : { papers_moved: filed.moved }) },
  })
  return { ok: true }
}

// ── A dossier's status and its papers (Kaizen, Pem 2026-11-30) ──────────────────────────────────────────────────

const STATUTS = new Set(['en_cours', 'gagne', 'perdu', 'annule', 'termine'])

/**
 * The status door (the Gantt's cycle, the phone's choice, their undo — before, a browser write): the status, then the
 * dossier's papers follow it in the Vault (open → Applications/Pending, closed → Applications/Past, both ways;
 * lib/pipeline/process-papers.ts). Two writes: a paper move that fails after the status is saved is said, never hidden.
 */
export async function setProcessStatus(
  processId: string,
  next: string,
): Promise<{ ok: true; moved: number; papersError?: string } | { error: string }> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  if (!STATUTS.has(next)) return { error: 'statut' }
  const { data, error } = await supabase.from('suivi_process').update({ statut: next }).eq('id', processId).select('id')
  if (error) return { error: error.message }
  if (!data?.length) return { error: 'gone' }
  const filed = await fileProcessPapers(supabase, processId)
  return 'error' in filed ? { ok: true, moved: 0, papersError: filed.error } : { ok: true, moved: filed.moved }
}

/** After the dossier form's own save (its status may have changed there): its papers follow. */
export async function fileProcessPapersNow(processId: string): Promise<{ ok: true; moved: number } | { error: string }> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  const filed = await fileProcessPapers(supabase, processId)
  return 'error' in filed ? { error: filed.error } : { ok: true, moved: filed.moved }
}

export type ProcessPaper = { id: string; name: string; kind: string | null; createdAt: string; storagePath: string | null; url: string | null; folder: string | null }

/** A dossier's papers (the Vault documents attached to it), newest first, at most 50 — read with the caller's rights. */
export async function listProcessPapers(processId: string): Promise<{ ok: true; papers: ProcessPaper[] } | { error: string }> {
  const { error: authErr, supabase } = await guardTeam()
  if (authErr || !supabase) return { error: authErr ?? 'Auth' }
  const { data, error } = await (supabase as unknown as { from: (t: string) => any })
    .from('document')
    .select('id, name, kind, created_at, storage_path, external_url, folder')
    .eq('process_id', processId)
    .order('created_at', { ascending: false })
    .limit(50)
  if (error) return { error: error.message }
  return {
    ok: true,
    papers: ((data ?? []) as Array<{ id: string; name: string | null; kind: string | null; created_at: string; storage_path: string | null; external_url: string | null; folder: string | null }>).map((d) => ({
      id: String(d.id),
      name: String(d.name ?? ''),
      kind: d.kind,
      createdAt: d.created_at,
      storagePath: d.storage_path,
      url: d.external_url,
      folder: d.folder,
    })),
  }
}
