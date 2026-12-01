import { defineMessages } from '../message-core'

/**
 * The « Test » stamp (docs/archive/design/2026-11-29/TestStamp.md): the switch in the writing places, the card ⋯ items, the
 * TEST badge, and the admin purge (Journal menu → « Supprimer les tests »).
 */
export const testStampMessages = defineMessages({
  ts_switch: { fr: 'Test', en: 'Test' },
  ts_switch_aria: { fr: 'Saisie de test (pourra être supprimée)', en: 'Test input (can be deleted later)' },
  ts_badge: { fr: 'TEST', en: 'TEST' },
  ts_badge_title: { fr: 'Saisie de test : l’admin peut la supprimer', en: 'Test input: the admin can delete it' },
  ts_mark: { fr: 'Marquer comme test', en: 'Mark as test' },
  ts_unmark: { fr: 'Ce n’est pas un test', en: 'Not a test' },
  ts_marked: { fr: 'Marquée comme test', en: 'Marked as test' },
  ts_unmarked: { fr: 'Ce n’est plus un test', en: 'No longer a test' },
  ts_stamp_failed: { fr: 'Enregistrée, mais sans le tampon Test ({msg}) — ⋯ → Marquer comme test', en: 'Saved, but without the Test stamp ({msg}) — ⋯ → Mark as test' },

  ts_purge_menu: { fr: 'Supprimer les tests ({n})', en: 'Delete tests ({n})' },
  ts_purge_title: { fr: 'Supprimer les tests', en: 'Delete tests' },
  ts_purge_loading: { fr: 'Lecture des tests…', en: 'Reading the tests…' },
  ts_purge_none: { fr: 'Aucune saisie de test.', en: 'No test input.' },
  ts_purge_intro: {
    fr: 'Ces saisies portent le tampon Test (ou corrigent une saisie qui le porte). Elles disparaissent du Journal avec leur voix, leur photo, leur document et leurs propres liens ; les fichiers vont à la corbeille. Une saisie qu’une vraie note, le Laboratoire ou un document classé retient est gardée (liste plus bas).',
    en: 'These inputs carry the Test stamp (or correct one that does). They leave the Journal with their voice, photo, document and their own links; the files go to the recycle bin. An input a real note, the Laboratoire or a filed document holds on to is kept (list below).',
  },
  ts_purge_kept: { fr: 'gardée', en: 'kept' },
  ts_purge_kept_laboratoire: { fr: 'gardée — le Laboratoire s’y réfère', en: 'kept — the Laboratoire points to it' },
  ts_purge_kept_linked: { fr: 'gardée — une vraie note y renvoie', en: 'kept — a real note links to it' },
  ts_purge_kept_document_filed: { fr: 'gardée — son document est classé', en: 'kept — its document is filed' },
  ts_purge_kept_corrected: { fr: 'gardée — une note gardée la corrige', en: 'kept — a kept note corrects it' },
  ts_purge_kept_intro: { fr: 'Gardées — elles restent dans le Journal avec leur tampon :', en: 'Kept — they stay in the Journal with their stamp:' },
  ts_purge_entry: { fr: 'Saisie n° {id}', en: 'Entry no. {id}' },
  ts_purge_correction: { fr: 'correction', en: 'correction' },
  ts_purge_voice: { fr: 'voix', en: 'voice' },
  ts_purge_photo: { fr: 'photo', en: 'photo' },
  ts_purge_document: { fr: 'document', en: 'document' },
  ts_purge_links: { fr: '{n} lien(s)', en: '{n} link(s)' },
  ts_purge_cancel: { fr: 'Annuler', en: 'Cancel' },
  ts_purge_yes: { fr: 'Oui, supprimer les {n}', en: 'Yes, delete the {n}' },
  ts_purge_done: { fr: '{n} tests supprimés', en: '{n} tests deleted' },
  ts_purge_files_failed: { fr: '{n} fichier(s) non mis à la corbeille (journal d’erreurs)', en: '{n} file(s) not moved to the recycle bin (error log)' },
  ts_purge_failed: { fr: 'Suppression refusée : {msg}', en: 'Delete refused: {msg}' },
  ts_purge_err_changed: { fr: 'La liste a changé — rouvrez la fenêtre.', en: 'The list changed — open it again.' },
  ts_purge_err_admin: { fr: 'Seul l’administrateur peut supprimer les tests.', en: 'Only the admin can delete tests.' },
  ts_purge_err_auth: { fr: 'Session expirée — reconnectez-vous.', en: 'Session expired — sign in again.' },
  ts_purge_more: { fr: 'Plus d’options', en: 'More options' },
})
