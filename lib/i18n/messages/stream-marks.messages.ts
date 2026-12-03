import { defineMessages } from '../message-core'

/** Stream colours, step 2 (docs/archive/design/2026-11-30/StreamDecide.md): a guessed colour, the picker, a waiting change. */
export const streamMarksMessages = defineMessages({
  sm_guessed: { fr: 'Couleur devinée par le PC', en: 'Colour guessed by the PC' },
  sm_edge_aria: { fr: 'Changer la couleur', en: 'Change the colour' },
  sm_title: { fr: 'Couleur de cet élément', en: 'Colour of this item' },
  sm_none: { fr: 'Aucune couleur', en: 'No colour' },
  // Kaizen #72: a tap on a colour saves at once; the line says what was saved and offers « Annuler ».
  sm_close: { fr: 'Fermer', en: 'Close' },
  sm_undo: { fr: 'Annuler', en: 'Undo' },
  sm_line_saved: { fr: '✓ Enregistré : {streams}', en: '✓ Saved: {streams}' },
  sm_line_waiting: { fr: 'En attente de Pem : {streams}', en: 'Waiting for Pem: {streams}' },
  sm_last_on: { fr: 'Une couleur au moins — « Aucune couleur » pour n’en mettre aucune.', en: 'At least one colour — « No colour » for none.' },
  sm_team_note: { fr: 'Votre choix attend Pem.', en: 'Your choice waits for Pem.' },
  sm_waiting_mine: { fr: 'en attente de Pem', en: 'waiting for Pem' },
  sm_waiting_by: { fr: 'proposé par {name}', en: 'proposed by {name}' },
  sm_withdrawn: { fr: 'Proposition retirée', en: 'Change withdrawn' },
  sm_err_nothing: { fr: 'Rien à changer : c’est déjà cette couleur.', en: 'Nothing to change: it already has this colour.' },
  sm_err_not_found: { fr: 'Cet élément n’est plus là, ou pas pour vous.', en: 'This item is gone, or not yours to see.' },
  sm_err_key: { fr: 'Cet élément ne prend pas de couleur.', en: 'This item does not take a colour.' },
  sm_err_streams: { fr: 'Ces couleurs ne sont pas valides.', en: 'These colours are not valid.' },
  sm_err_forbidden: { fr: 'Réservé à l’équipe.', en: 'For the team only.' },
  sm_err_other: { fr: 'La couleur n’a pas été enregistrée.', en: 'The colour was not saved.' },
  // Bureau IA « À vérifier » — the PC's colour guesses (components/atelier/ai/StreamGuesses.tsx); `ai_kind_stream` names
  // the job kind in the desk's job list.
  ai_kind_stream: { fr: 'Couleurs du flux', en: 'Stream colours' },
  ai_stream_group: { fr: 'Couleurs devinées par le PC ({n})', en: 'Colours guessed by the PC ({n})' },
  ai_stream_intro: { fr: 'Elles comptent déjà dans le flux. Changez celles qui ne vont pas, puis « Vu » : elles quittent la liste (on peut toujours changer une couleur dans le Journal).', en: 'They already count in the stream. Change the ones that are wrong, then « Seen »: they leave the list (a colour can still be changed in the Journal).' },
  ai_stream_seen: { fr: 'Vu', en: 'Seen' },
  ai_stream_text_more: { fr: 'plus', en: 'more' },
  ai_stream_text_less: { fr: 'moins', en: 'less' },
  ai_stream_all_seen: { fr: 'Tout est vu ({n})', en: 'All seen ({n})' },
  ai_stream_seen_n: { fr: '{n} retirée(s) de la liste — les couleurs restent', en: '{n} removed from the list — the colours stay' },
  ai_stream_seen_err: { fr: 'Pas retiré de la liste (la couleur, elle, est bien enregistrée). Réessayez.', en: 'Not removed from the list (the colour itself is saved). Try again.' },
  ai_stream_guessed: { fr: 'deviné :', en: 'guessed:' },
  ai_stream_gone: { fr: 'élément supprimé', en: 'item deleted' },
  ai_stream_why: { fr: 'Pourquoi :', en: 'Why:' },
  ai_stream_more: { fr: 'Plus anciennes', en: 'Older' },
  ai_stream_kind_note: { fr: 'Note', en: 'Note' },
  ai_stream_kind_voice: { fr: 'Note vocale', en: 'Voice note' },
  ai_stream_kind_scan: { fr: 'Scan', en: 'Scan' },
  ai_stream_kind_research: { fr: 'Recherche', en: 'Research' },
})
