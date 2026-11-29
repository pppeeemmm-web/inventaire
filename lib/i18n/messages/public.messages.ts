import { defineMessages } from '../message-core'

export const publicMessages = defineMessages({
  // The enquiry form when the message is not sent (TODO §1): one line under the button, the form stays filled.
  pub_enquiry_err_email: { fr: 'Cette adresse e-mail ne semble pas valide.', en: 'This e-mail address does not look valid.' },
  pub_enquiry_err_too_long: { fr: 'Le message est trop long : raccourcissez-le un peu.', en: 'The message is too long: please shorten it a little.' },
  pub_enquiry_err_empty: { fr: 'Nom, e-mail et message sont nécessaires.', en: 'Name, e-mail and message are needed.' },
  pub_enquiry_err_failed: { fr: 'Le message n’est pas parti. Réessayez dans un instant.', en: 'The message was not sent. Please try again in a moment.' },
  pub_works_zoom_close_aria: {
    fr: 'Fermer le zoom',
    en: 'Close zoom',
  },
  pub_works_placeholder_generic: {
    fr: 'Cette présentation n’est pas encore disponible.',
    en: 'This presentation is not available yet.',
  },
  pub_works_placeholder_map: {
    fr: 'La présentation cartographique nécessite des coordonnées géographiques pour chaque œuvre (lieu d’atelier ou d’exposition). Ces données ne sont pas encore renseignées.',
    en: 'The map presentation needs geographic coordinates for each work (studio or exhibition location). That data is not yet recorded.',
  },
  pub_works_placeholder_constellation: {
    fr: 'La constellation thématique nécessite des poids de thèmes et une logique de curation à mettre en place.',
    en: 'The thematic constellation needs theme weights and curation logic to be built.',
  },
  pub_works_placeholder_diptych: {
    fr: 'Le diptyque nécessite une relation d’appariement entre œuvres (table dédiée à créer).',
    en: 'The diptych needs a pairing relation between works (a dedicated table to be created).',
  },
  pub_works_zoom_hint_enter_desktop: {
    fr: 'Cliquer pour zoomer',
    en: 'Click to zoom',
  },
  pub_works_zoom_hint_enter_mobile: {
    fr: 'Pincer ou toucher pour zoomer',
    en: 'Pinch or tap to zoom',
  },
  pub_works_zoom_hint_adjust_desktop: {
    fr: 'Molette pour zoomer · Échap ou clic dehors pour fermer',
    en: 'Scroll wheel to zoom · Esc or click outside to close',
  },
  pub_works_nav_hint: {
    fr: '← → ou glisser · clic sur l’œuvre pour zoomer',
    en: '← → or drag · click artwork to zoom',
  },
  pub_works_grid_lightbox_hint: {
    fr: '← → précédent/suivant · Échap pour fermer',
    en: '← → previous/next · Esc to close',
  },
  pub_works_zoom_hint_adjust_mobile: {
    fr: 'Pincer pour zoomer · glisser pour déplacer · toucher pour fermer',
    en: 'Pinch to zoom · drag to pan · tap to close',
  },
  pub_landing_hero_works_link_aria: {
    fr: 'Voir les œuvres',
    en: 'View works',
  },
  pub_landing_footer_nav_aria: {
    fr: 'Navigation du site',
    en: 'Site navigation',
  },
  pub_works_text_card_aria: {
    fr: 'Texte de la séquence',
    en: 'Section text',
  },
  pub_works_text_expand: {
    fr: 'Lire le texte',
    en: 'Read full text',
  },
  pub_works_text_collapse: {
    fr: 'Réduire',
    en: 'Show less',
  },
  pub_practice_statement_aria: {
    fr: 'Déclaration d’approche',
    en: 'Approach statement',
  },
  pub_salon_count_works: {
    fr: 'œuvres',
    en: 'works',
  },
  pub_salon_hang_label: {
    fr: 'accrochage salon',
    en: 'salon hang',
  },
})
