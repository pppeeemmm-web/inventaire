// A process's papers follow it in the Vault (Kaizen, Pem 2026-11-30: « that needs to be filed as such »; « Of course, as
// much as possible »; a dossier closed by mistake and put back → its papers come back). One helper, called by the
// doors that attach a paper or change a status (pipeline/actions.ts, vault/actions.ts). Not a door itself
// (principle 4): it is given the caller's own client. Rules: docs/archive/design/2026-11-30/ProcessPapers.scope.md.
import { resolveVaultFolder } from '@/lib/vault/folder-routing'

/** The application types: their papers are filed into Applications/*. Other processes keep theirs where they are. */
const APPLICATION_TYPES = new Set(['prix', 'residence', 'salon', 'correspondance', 'autre'])
/** Closed for papers (won included: Pem « closed by mistake (moved to gagné / refusé, or similar) »). */
const CLOSED = new Set(['gagne', 'perdu', 'annule', 'termine'])
export const APPLICATIONS_PENDING = 'Applications/Pending'
export const APPLICATIONS_PAST = 'Applications/Past'
/** Folders this rule may move a paper out of: the Vault root and the three Applications folders. Anything else was
 *  filed by hand and stays put (a sub-folder such as « Applications/Past/2024 » too). */
const MOVABLE = new Set(['', 'Applications', APPLICATIONS_PENDING, APPLICATIONS_PAST])

/** Whether this kind of dossier files its papers (an application). Exhibitions, collaborations, editions, events and
 *  the business kinds take papers too (Pem 2026-11-30 GO: « you would need that kind of function as well »), never moved. */
export function filesPapers(type: string | null | undefined): boolean {
  return !!type && APPLICATION_TYPES.has(type)
}

/** Still open (listed first in the picker): anything not closed — applications' `en_cours`, events' `a_confirmer` /
 *  `prevue` / `en_cours`. */
export function processOpen(statut: string | null | undefined): boolean {
  return !statut || !CLOSED.has(statut)
}

/** The folder a process's papers belong in now, or null (not an application, or a status that says nothing). */
export function processPaperFolder(type: string | null | undefined, statut: string | null | undefined): string | null {
  if (!type || !APPLICATION_TYPES.has(type)) return null
  if (statut === 'en_cours') return APPLICATIONS_PENDING
  if (statut && CLOSED.has(statut)) return APPLICATIONS_PAST
  return null
}

type Loose = { from: (t: string) => any }

/**
 * Files the papers attached to one process into the folder its status asks for. Only a paper at the Vault root or in an
 * Applications folder moves, and never one the Vault files by itself (an invoice, a COA, an order paper:
 * `reconcileVaultFolders` would put it back). Returns how many moved, or the error.
 */
export async function fileProcessPapers(client: unknown, processId: string): Promise<{ moved: number } | { error: string }> {
  const db = client as Loose
  const { data: p, error: pErr } = await db.from('suivi_process').select('id, type, statut').eq('id', processId).maybeSingle()
  if (pErr) return { error: pErr.message }
  if (!p) return { error: 'gone' }
  const target = processPaperFolder((p as { type: string | null }).type, (p as { statut: string | null }).statut)
  if (!target) return { moved: 0 }
  const { data: docs, error: dErr } = await db
    .from('document')
    .select('id, name, kind, folder, storage_path, notes')
    .eq('process_id', processId)
  if (dErr) return { error: dErr.message }
  type Doc = { id: string; name: string | null; kind: string | null; folder: string | null; storage_path: string | null; notes: string | null }
  const ids = ((docs ?? []) as Doc[])
    .filter((d) => MOVABLE.has((d.folder ?? '').trim()) && (d.folder ?? '') !== target && resolveVaultFolder(d) == null)
    .map((d) => d.id)
  if (!ids.length) return { moved: 0 }
  const { data: up, error: uErr } = await db.from('document').update({ folder: target }).in('id', ids).select('id')
  if (uErr) return { error: uErr.message }
  return { moved: (up as unknown[] | null)?.length ?? 0 }
}
