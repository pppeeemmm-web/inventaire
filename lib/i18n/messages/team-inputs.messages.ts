import { defineMessages } from '../message-core'

/** Team inputs: a team member's input waits for Pem — accept / later / refuse (design 2026-11-29 TeamInputs.md). */
export const teamInputsMessages = defineMessages({
  // Marks on a card in the stream (seen by its author; « Plus tard » also by Pem).
  ti_mark_pending: { fr: 'En attente de Pem', en: 'Waiting for Pem' },
  ti_mark_parked: { fr: 'Plus tard', en: 'Later' },
  ti_mark_refused: { fr: 'Refusé', en: 'Refused' },
  ti_sent_to_pem: { fr: 'Envoyé à Pem : il apparaîtra pour l’équipe quand il l’aura accepté.', en: 'Sent to Pem: the team will see it once he accepts it.' },
  // The count (phone Journal header) and the Fil's « À décider ».
  ti_badge: { fr: '{n} à décider', en: '{n} to decide' },
  ti_badge_aria: { fr: '{n} apports de l’équipe à décider', en: '{n} team inputs to decide' },
  // The « À décider » list.
  ti_title: { fr: 'À décider', en: 'To decide' },
  ti_intro: { fr: 'Ce que l’équipe a ajouté, le plus ancien d’abord. Rien n’apparaît pour l’équipe avant votre « Accepter ».', en: 'What the team added, oldest first. Nothing shows to the team before your « Accept ».' },
  ti_empty: { fr: 'Rien n’attend.', en: 'Nothing is waiting.' },
  ti_accept: { fr: 'Accepter', en: 'Accept' },
  ti_park: { fr: 'Plus tard', en: 'Later' },
  ti_refuse: { fr: 'Refuser', en: 'Refuse' },
  ti_accepted: { fr: 'Accepté : il est dans le Journal pour toute l’équipe.', en: 'Accepted: it is in the Journal for the whole team.' },
  ti_parked: { fr: 'Gardé pour plus tard.', en: 'Kept for later.' },
  ti_refused: { fr: 'Refusé (gardé dans « Refusés »).', en: 'Refused (kept under « Refused »).' },
  ti_unchanged: { fr: 'Déjà fait : rien n’a changé.', en: 'Already done: nothing changed.' },
  ti_link_not_followed: { fr: 'Un lien de l’auteur n’a pas suivi : il reste à confirmer dans « Liens proposés ».', en: 'One of the author’s links did not follow: it is still to confirm under « Suggested links ».' },
  ti_err: { fr: 'Pas enregistré : {why}', en: 'Not saved: {why}' },
  ti_by_on: { fr: '{name} · {day}', en: '{name} · {day}' },
  ti_medium_note: { fr: 'note', en: 'note' },
  ti_medium_voice: { fr: 'voix', en: 'voice' },
  ti_medium_photo: { fr: 'photo', en: 'photo' },
  ti_medium_scan: { fr: 'scan', en: 'scan' },
  ti_open_scan: { fr: 'Ouvrir le scan', en: 'Open the scan' },
  ti_links_with: { fr: 'Vient avec « Accepter »', en: 'Comes with « Accept »' },
  ti_new_idea: { fr: 'Nouvelle idée : {title}', en: 'New idea: {title}' },
  ti_links_after: { fr: 'Liens proposés — à confirmer après « Accepter »', en: 'Suggested links — confirmed after « Accept »' },
  ti_link_ok_aria: { fr: 'Accepter le lien vers {title}', en: 'Accept the link to {title}' },
  ti_link_no_aria: { fr: 'Refuser le lien vers {title}', en: 'Refuse the link to {title}' },
  ti_link_untitled: { fr: 'sans titre', en: 'untitled' },
  ti_fold_parked: { fr: 'Plus tard ({n})', en: 'Later ({n})' },
  ti_fold_refused: { fr: 'Refusés ({n})', en: 'Refused ({n})' },
  ti_fold_links: { fr: 'Liens proposés sur des entrées déjà acceptées ({n})', en: 'Links suggested on accepted entries ({n})' },
})
