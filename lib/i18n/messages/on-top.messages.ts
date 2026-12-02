import { defineMessages } from '../message-core'

/** F6 « open on top, never away » (Pem 2026-12-02): the one card frame for a work or a person (`OnTopCard`). */
export const onTopMessages = defineMessages({
  ontop_kind_work: { fr: 'Œuvre', en: 'Work' },
  ontop_kind_person: { fr: 'Personne', en: 'Person' },
  ontop_close: { fr: 'Fermer (Échap)', en: 'Close (Esc)' },
  ontop_fold: { fr: 'Replier sur le côté (Alt + ↓)', en: 'Fold to the side (Alt + ↓)' },
  ontop_fold_phone: { fr: 'Abaisser', en: 'Lower' },
  ontop_restore: { fr: 'Déplier la carte (Alt + ↑)', en: 'Bring the card back (Alt + ↑)' },
  ontop_open_tab: { fr: 'Ouvrir dans un onglet', en: 'Open in a tab' },
  ontop_drag: { fr: 'Glisser pour déplacer la carte', en: 'Drag to move the card' },
  ontop_close_area: { fr: 'Fermer la carte', en: 'Close the card' },
  ontop_load_failed: { fr: 'La carte n’a pas pu être chargée.', en: 'The card could not be loaded.' },
})
