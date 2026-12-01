import { defineMessages } from '../message-core'

/** « Dans le Journal » on a contact card: Journal entries that name the person with @. */
export const contactJournalMessages = defineMessages({
  cj_title: { fr: 'Dans le Journal', en: 'In the Journal' },
  cj_loading: { fr: 'Chargement…', en: 'Loading…' },
  cj_empty: { fr: 'Nommé(e) nulle part dans le Journal', en: 'Not named in the Journal yet' },
  cj_proposed: { fr: 'proposé', en: 'proposed' },
  cj_proposed_count: { fr: '· {n} proposé(s)', en: '· {n} proposed' },
  cj_error: { fr: 'Lecture du Journal impossible', en: 'Could not read the Journal' },
})
