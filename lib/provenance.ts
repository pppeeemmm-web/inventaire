/**
 * The provenance box's kinds (docs/archive/design/2026-11-29/CircaAndProvenance.md §4): one step = a `moment` of kind
 * `provenance_<quoi>`. Same list as the CHECK in supabase/sql/provenance_step.sql. Browser- and server-safe.
 */
export const PROVENANCE_KINDS = ['don', 'vente', 'succession', 'pret', 'depot', 'perdu', 'retrouve', 'autre'] as const
export type ProvenanceKind = (typeof PROVENANCE_KINDS)[number]

/** Kinds that need an « À » (they move ownership or custody). */
export const PROVENANCE_NEEDS_TO: readonly ProvenanceKind[] = ['don', 'vente', 'succession', 'pret', 'depot']

/** `provenance_don` → `don`; anything else → null. */
export function provenanceKindOf(momentKind: string): ProvenanceKind | null {
  const s = momentKind.startsWith('provenance_') ? momentKind.slice('provenance_'.length) : ''
  return (PROVENANCE_KINDS as readonly string[]).includes(s) ? (s as ProvenanceKind) : null
}
