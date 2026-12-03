import { defineMessages } from '../message-core'

/** The PC's first look at a person card: badge, findings over the card, ✓ / ✕ (T-175, docs/design/people/FirstLook.scope.md). */
export const cardFindingsMessages = defineMessages({
  cf_badge_fmt: { fr: 'PC · {n}', en: 'PC · {n}' },
  cf_badge_aria_fmt: { fr: '{n} propositions du PC', en: '{n} suggestions from the PC' },
  cf_title: { fr: 'Propositions du PC', en: 'Suggestions from the PC' },
  cf_close: { fr: 'Fermer les propositions', en: 'Close the suggestions' },
  cf_nothing_fmt: { fr: 'Le PC a cherché le {d} — rien trouvé', en: 'The PC looked on {d} — nothing found' },

  cf_l_name: { fr: 'Nom', en: 'Name' },
  cf_l_born: { fr: 'Né·e', en: 'Born' },
  cf_l_died: { fr: 'Mort·e', en: 'Died' },
  cf_l_summary: { fr: 'Qui', en: 'Who' },
  cf_l_website: { fr: 'Site', en: 'Website' },
  cf_l_email: { fr: 'E-mail', en: 'Email' },
  cf_l_phone: { fr: 'Téléphone', en: 'Phone' },
  cf_l_other_name: { fr: 'Autre nom', en: 'Other name' },
  cf_l_other: { fr: 'Autre', en: 'Other' },

  cf_spelled: { fr: 'orthographe proposée', en: 'suggested spelling' },
  cf_source_fmt: { fr: 'Source : {host}', en: 'Source: {host}' },
  cf_take: { fr: 'Prendre cette proposition', en: 'Take this suggestion' },
  cf_refuse: { fr: 'Refuser cette proposition', en: 'Refuse this suggestion' },
  cf_refuse_all: { fr: 'Tout refuser', en: 'Refuse all' },
  cf_refuse_all_title_fmt: { fr: 'Refuser les {n} propositions ?', en: 'Refuse the {n} suggestions?' },
  cf_refuse_all_body: {
    fr: 'Aucune ne sera ajoutée à la fiche.',
    en: 'None will be added to the card.',
  },
  cf_refuse_all_cancel: { fr: 'Annuler', en: 'Cancel' },

  cf_err_admin_only: { fr: 'Réservé à l’administrateur.', en: 'Admin only.' },
  cf_err_not_found: { fr: 'Cette recherche du PC n’existe plus.', en: 'This PC look no longer exists.' },
  cf_err_gone: { fr: 'Cette fiche est archivée ou supprimée.', en: 'This card is archived or deleted.' },
  cf_err_key: { fr: 'Cette proposition n’existe plus.', en: 'This suggestion no longer exists.' },
  cf_err_unchanged: { fr: 'Déjà répondu ainsi.', en: 'Already answered that way.' },
  cf_err_institution: { fr: 'Fiche d’institution : son nom n’est pas changé par le PC.', en: 'Institution card: the PC does not change its name.' },
  cf_err_date: { fr: 'Cette date ne va pas avec la fiche (mort avant la naissance, décennie…). Rien n’est changé.', en: 'This date does not fit the card (death before birth, decade…). Nothing changed.' },
  cf_err_value: { fr: 'Valeur illisible : rien n’est changé.', en: 'Unreadable value: nothing changed.' },
  cf_err_not_live: { fr: 'Cette fonction n’est pas encore en service.', en: 'This feature is not live yet.' },
  cf_err_error: { fr: 'Échec : rien n’est changé. Réessayez.', en: 'Failed: nothing changed. Try again.' },
})
