import { defineMessages } from '../message-core'

/** Overview admin card « Onglets — 30 jours » (MasterPlan §5 item 7). */
export const tabUseMessages = defineMessages({
  tu_title: { fr: 'Onglets — 30 jours', en: 'Tabs — 30 days' },
  tu_tab: { fr: 'Onglet', en: 'Tab' },
  tu_days: { fr: 'Jours', en: 'Days' },
  tu_opens: { fr: 'Fois', en: 'Opens' },
  tu_empty: { fr: 'Aucune ouverture comptée encore (le compte a commencé le 29/11/2026).', en: 'No opens counted yet (counting started on 29/11/2026).' },
  tu_error: { fr: 'Le compte des onglets n’a pas pu être lu.', en: 'The tab count could not be read.' },
  tu_loading: { fr: 'Lecture…', en: 'Reading…' },
})
