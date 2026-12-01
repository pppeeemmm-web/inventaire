import { defineMessages } from '../message-core'

/** Private lines on the stream and the « Tous · Moi · <person> » filter (Kaizen #43, StreamPrivate.md §6). */
export const streamPrivateMessages = defineMessages({
  sp_private: { fr: '🔒 privé', en: '🔒 private' },
  sp_make_private: { fr: '🔒 Rendre privé', en: '🔒 Make private' },
  sp_make_shared: { fr: 'Rendre visible à l’équipe', en: 'Show to the team' },
  sp_made_private: { fr: 'Ligne privée : vous seul la voyez.', en: 'Private line: only you see it.' },
  sp_made_shared: { fr: 'Ligne visible par l’équipe.', en: 'Line shown to the team.' },
  sp_refused_decided: { fr: 'Pem a déjà vu cette ligne : elle reste partagée.', en: 'Pem has already seen this line: it stays shared.' },
  sp_refused_reminder: { fr: 'Un rappel de quelqu’un d’autre, ou pour quelqu’un d’autre, est sur cette ligne : elle reste partagée.', en: 'A reminder by or for someone else is on this line: it stays shared.' },
  sp_refused_media_shared: { fr: 'Ce document est partagé ailleurs (certificat, moment, autre ligne) : il reste visible.', en: 'This paper is shared elsewhere (certificate, moment, another line): it stays visible.' },
  sp_refused_media_not_yours: { fr: 'Cette note vocale, photo ou ce scan n’est pas le vôtre : il reste partagé.', en: 'This voice note, photo or scan is not yours: it stays shared.' },
  sp_file_kept: { fr: 'Privé, mais le fichier n’a pas pu changer de nom : réessayez « Rendre privé ».', en: 'Private, but the file could not be renamed: try « Make private » again.' },
  sp_locked_by: { fr: '🔒 Privé · {name}', en: '🔒 Private · {name}' },
  sp_upload_key_not_issued: { fr: 'Ce fichier n’a pas été envoyé par vous : l’envoi est refusé. Recommencez depuis « Importer ».', en: 'This file was not sent by you: the upload is refused. Start again from « Import ».' },
  sp_upload_key_taken: { fr: 'Un autre document utilise déjà ce fichier : rien n’a été changé. Recommencez l’envoi.', en: 'Another paper already uses this file: nothing was changed. Send it again.' },
  sp_upload_ledger: { fr: 'L’envoi n’a pas pu être préparé : réessayez dans un instant.', en: 'The upload could not be prepared: try again in a moment.' },
  sp_locked_title: { fr: 'Rendu privé par son auteur : ni contenu, ni fichier.', en: 'Made private by its author: no content, no file.' },
  sp_refused_hidden: { fr: 'Cette ligne est masquée.', en: 'This line is hidden.' },
  sp_refused_other: { fr: 'Seul son auteur peut rendre cette ligne privée.', en: 'Only its author can make this line private.' },
  sp_who_aria: { fr: 'Qui', en: 'Who' },
  sp_who_all: { fr: 'Tous', en: 'All' },
  sp_who_me: { fr: 'Moi', en: 'Me' },
  sp_who_none: { fr: 'Rien de cette personne ce jour-là.', en: 'Nothing from this person that day.' },
})
