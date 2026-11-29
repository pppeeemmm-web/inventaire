import { defineMessages } from '../message-core'

/**
 * The « Test » stamp (docs/design/2026-11-29/TestStamp.md): the switch in the writing places, the card ⋯ items, the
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
    fr: 'Ces saisies portent le tampon Test (ou corrigent une saisie qui le porte). Elles disparaissent du Journal, avec leurs liens, leur voix, leur photo et leur document ; les fichiers vont à la corbeille (90 jours).',
    en: 'These inputs carry the Test stamp (or correct one that does). They leave the Journal with their links, voice, photo and document; the files go to the recycle bin (90 days).',
  },
  ts_purge_kept: { fr: 'Gardée : Laboratoire', en: 'Kept: Laboratoire' },
  ts_purge_kept_intro: { fr: 'Gardées (un essai du Laboratoire s’y réfère) — retirez le tampon ou le lien d’abord :', en: 'Kept (a Laboratoire trial points to them) — remove the stamp or the link first:' },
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
