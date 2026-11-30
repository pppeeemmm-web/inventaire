/** Session draft for WorkForm crash recovery (narrow / all viewports). */

// v2: v1 drafts written by the pre-fix false-dirty autosave carry a phantom
// prodStage mutation — bumping the prefix orphans them all at once.
export const WORK_FORM_DRAFT_PREFIX = 'pem-workform-draft-v2:'

export type WorkFormDraftPayload = {
  titre: string
  annee: string
  /** '' (year) | 'decade' — « années 1990 » (lib/dated.ts). Optional in old drafts. */
  anneePrecision?: string
  /** « c. » on the year. Optional in old drafts. */
  anneeCirca?: boolean
  techniqueId: string
  supportId: string
  formatId: string
  hauteur: string
  largeur: string
  profondeur: string
  prodStage: string
  needsPhoto: boolean
  ownStage: string
  /** Custodian — who holds the work (`LocalisationID`). */
  contactId: string
  /** Which of the custodian's addresses holds the work ('' = unspecified). */
  placeId: string
  /** Owner (`ContactID`) and buyer (`AcheteurID`) — docs/WORK_CUSTODY_MODEL.md. Optional in old drafts. */
  ownerId?: string
  buyerId?: string
  anonymityLevel: number
  prix: string
  tvaRate: string
  discount: string
  paymentDone: boolean
  exposable: boolean
  broadcastReady: boolean
  commentaires: string
  historique: string
  selThemes: number[]
  selGroups: string[]
  savedAt: number
}

/** Payload shape without timestamp — used for equality + session writes. */
export type WorkFormDraftContent = Omit<WorkFormDraftPayload, 'savedAt'>

function sortedNums(a: number[]): number[] {
  return [...a].sort((x, y) => x - y)
}

function sortedStrs(a: string[]): string[] {
  return [...a].sort()
}

/** Normalize parsed JSON so loose storage payloads compare to UI snapshots. */
export function normalizeWorkFormDraftContent(
  p: Partial<WorkFormDraftContent> | WorkFormDraftPayload,
): WorkFormDraftContent {
  return {
    titre: String(p.titre ?? ''),
    annee: String(p.annee ?? ''),
    anneePrecision: p.anneePrecision === 'decade' ? 'decade' : '',
    anneeCirca: !!p.anneeCirca,
    techniqueId: String(p.techniqueId ?? ''),
    supportId: String(p.supportId ?? ''),
    formatId: String(p.formatId ?? ''),
    hauteur: String(p.hauteur ?? ''),
    largeur: String(p.largeur ?? ''),
    profondeur: String(p.profondeur ?? ''),
    prodStage: String(p.prodStage ?? ''),
    needsPhoto: !!p.needsPhoto,
    ownStage: String(p.ownStage ?? ''),
    contactId: String(p.contactId ?? ''),
    placeId: String(p.placeId ?? ''),
    ownerId: String(p.ownerId ?? ''),
    buyerId: String(p.buyerId ?? ''),
    anonymityLevel: typeof p.anonymityLevel === 'number' ? p.anonymityLevel : 0,
    prix: String(p.prix ?? '0'),
    tvaRate: String(p.tvaRate ?? '0'),
    discount: String(p.discount ?? '0'),
    paymentDone: !!p.paymentDone,
    exposable: !!p.exposable,
    broadcastReady: !!p.broadcastReady,
    commentaires: String(p.commentaires ?? ''),
    historique: String(p.historique ?? ''),
    selThemes: Array.isArray(p.selThemes) ? p.selThemes.map(Number) : [],
    selGroups: Array.isArray(p.selGroups) ? p.selGroups.map(String) : [],
  }
}

export function workFormDraftContentEquals(a: WorkFormDraftContent, b: WorkFormDraftContent): boolean {
  const na = normalizeWorkFormDraftContent(a)
  const nb = normalizeWorkFormDraftContent(b)
  if (na.titre !== nb.titre) return false
  if (na.annee !== nb.annee) return false
  if (na.anneePrecision !== nb.anneePrecision) return false
  if (na.anneeCirca !== nb.anneeCirca) return false
  if (na.techniqueId !== nb.techniqueId) return false
  if (na.supportId !== nb.supportId) return false
  if (na.formatId !== nb.formatId) return false
  if (na.hauteur !== nb.hauteur) return false
  if (na.largeur !== nb.largeur) return false
  if (na.profondeur !== nb.profondeur) return false
  if (na.prodStage !== nb.prodStage) return false
  if (na.needsPhoto !== nb.needsPhoto) return false
  if (na.ownStage !== nb.ownStage) return false
  if (na.contactId !== nb.contactId) return false
  if (na.placeId !== nb.placeId) return false
  if (na.ownerId !== nb.ownerId) return false
  if (na.buyerId !== nb.buyerId) return false
  if (na.anonymityLevel !== nb.anonymityLevel) return false
  if (na.prix !== nb.prix) return false
  if (na.tvaRate !== nb.tvaRate) return false
  if (na.discount !== nb.discount) return false
  if (na.paymentDone !== nb.paymentDone) return false
  if (na.exposable !== nb.exposable) return false
  if (na.broadcastReady !== nb.broadcastReady) return false
  if (na.commentaires !== nb.commentaires) return false
  if (na.historique !== nb.historique) return false
  const ta = sortedNums(na.selThemes)
  const tb = sortedNums(nb.selThemes)
  if (ta.length !== tb.length) return false
  for (let i = 0; i < ta.length; i++) if (ta[i] !== tb[i]) return false
  const ga = sortedStrs(na.selGroups)
  const gb = sortedStrs(nb.selGroups)
  if (ga.length !== gb.length) return false
  for (let i = 0; i < ga.length; i++) if (ga[i] !== gb[i]) return false
  return true
}

export function draftStorageKey(oeuvreId: number | null): string {
  return `${WORK_FORM_DRAFT_PREFIX}${oeuvreId ?? 'new'}`
}
