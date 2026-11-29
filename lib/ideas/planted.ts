// « Planted from this moment » (team inputs, Pem 2026-11-29): `idea_plant` writes the idea and its link to the moment in
// one transaction, so both carry the same `created_at` (the transaction's now()) and the idea's `created_by` is the
// moment's author. Only that idea comes with « Accepter » — never every idea the author ever planted.

export function plantedFromLink(
  link: { created_at: string },
  idea: { created_by: string | null; created_at: string } | undefined,
  author: string | null,
): boolean {
  return !!idea && !!author && idea.created_by === author && new Date(idea.created_at).getTime() === new Date(link.created_at).getTime()
}
