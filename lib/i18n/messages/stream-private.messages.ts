import { defineMessages } from '../message-core'

/** Private lines on the stream and the « Tous · Moi · <person> » filter (Kaizen #43, StreamPrivate.md §6). */
export const streamPrivateMessages = defineMessages({
  sp_private: { fr: '🔒 privé', en: '🔒 private' },
  sp_make_private: { fr: '🔒 Rendre privé', en: '🔒 Make private' },
  sp_make_shared: { fr: 'Rendre visible à l’équipe', en: 'Show to the team' },
  sp_made_private: { fr: 'Ligne privée : vous seul la voyez.', en: 'Private line: only you see it.' },
  sp_made_shared: { fr: 'Ligne visible par l’équipe.', en: 'Line shown to the team.' },
  sp_refused_decided: { fr: 'Pem a déjà vu cette ligne : elle reste partagée.', en: 'Pem has already seen this line: it stays shared.' },
  sp_refused_reminder: { fr: 'Un rappel a été posé sur cette ligne (l’équipe en lit le texte) : elle reste partagée.', en: 'A reminder was set on this line (the team reads its text): it stays shared.' },
  sp_refused_media: { fr: 'Une note vocale, une photo ou un scan ne se rend pas encore privé : bientôt.', en: 'A voice note, a photo or a scan cannot be made private yet: coming soon.' },
  sp_refused_hidden: { fr: 'Cette ligne est masquée.', en: 'This line is hidden.' },
  sp_refused_other: { fr: 'Seul son auteur peut rendre cette ligne privée.', en: 'Only its author can make this line private.' },
  sp_who_aria: { fr: 'Qui', en: 'Who' },
  sp_who_all: { fr: 'Tous', en: 'All' },
  sp_who_me: { fr: 'Moi', en: 'Me' },
  sp_who_none: { fr: 'Rien de cette personne ce jour-là.', en: 'Nothing from this person that day.' },
})
