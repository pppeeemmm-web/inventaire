import { defineMessages } from '../message-core'

/** A paper attached to its dossier (pipeline process), and a dossier's papers (docs/archive/design/2026-11-30/ProcessPapers.scope.md). */
export const processPapersMessages = defineMessages({
  ppr_papers: { fr: 'Papiers', en: 'Papers' },
  ppr_papers_none: { fr: 'Aucun papier rattaché. Depuis le Coffre ou un scan : « → Dossier ».', en: 'No paper attached. From the Vault or a scan: « → Dossier ».' },
  ppr_papers_error: { fr: 'Impossible de lire les papiers :', en: 'Could not read the papers:' },
  ppr_open_paper: { fr: 'Ouvrir', en: 'Open' },
  ppr_attach: { fr: '→ Dossier', en: '→ Dossier' },
  ppr_attached_to: { fr: 'Dossier : {nom}', en: 'Dossier: {nom}' },
  ppr_attach_title: { fr: 'Rattacher à un dossier (candidature, exposition, édition…)', en: 'Attach to a dossier (application, exhibition, edition…)' },
  ppr_attach_search: { fr: 'Chercher un dossier…', en: 'Search a dossier…' },
  ppr_attach_open: { fr: 'Ouvert', en: 'Open' },
  ppr_attach_closed: { fr: 'Clos', en: 'Closed' },
  ppr_attach_current: { fr: 'actuel', en: 'current' },
  ppr_attach_none: { fr: 'Aucun dossier.', en: 'No dossier.' },
  ppr_attach_loading: { fr: 'Chargement des dossiers…', en: 'Loading dossiers…' },
  ppr_detach: { fr: 'Détacher', en: 'Detach' },
  ppr_attached_toast: { fr: 'Rattaché à {nom}', en: 'Attached to {nom}' },
  ppr_attached_stays_toast: {
    fr: 'Rattaché à {nom} · il reste où il est (seules les candidatures rangent leurs papiers)',
    en: 'Attached to {nom} · it stays where it is (only applications file their papers)',
  },
  ppr_attached_folder_toast: { fr: 'Rattaché à {nom} · rangé dans {folder}', en: 'Attached to {nom} · filed in {folder}' },
  ppr_detached_toast: { fr: 'Détaché du dossier', en: 'Detached from the dossier' },
  ppr_err_gone: { fr: 'Ce papier ou ce dossier n’existe plus.', en: 'This paper or dossier no longer exists.' },
  ppr_papers_not_moved: { fr: 'Statut enregistré, mais les papiers n’ont pas été rangés :', en: 'Status saved, but the papers were not filed:' },
})
