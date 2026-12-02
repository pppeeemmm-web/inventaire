import { defineMessages } from '../message-core'

/** The ✦ suggestion preview card (hover on the desk, first tap on the phone). */
export const suggestionPreviewMessages = defineMessages({
  sp_kind_work: { fr: 'Œuvre', en: 'Work' },
  sp_kind_idea: { fr: 'Idée', en: 'Idea' },
  sp_kind_person: { fr: 'Personne', en: 'Person' },
  sp_loading: { fr: 'Lecture…', en: 'Reading…' },
  sp_error: { fr: 'Impossible de lire cet élément.', en: 'Could not read this.' },
  sp_no_text: { fr: 'Pas de texte pour l’instant.', en: 'No text yet.' },
  sp_reason_work: { fr: 'Le PC pense que cette ligne parle de cette œuvre.', en: 'The PC thinks this line is about this work.' },
  sp_reason_idea: { fr: 'Le PC pense que cette ligne se rapproche de cette idée.', en: 'The PC thinks this line is close to this idea.' },
  sp_reason_person: { fr: 'Ce nom apparaît dans la ligne.', en: 'This name appears in the line.' },
  sp_tap_again: { fr: 'Touchez encore pour ouvrir.', en: 'Tap again to open.' },
})
