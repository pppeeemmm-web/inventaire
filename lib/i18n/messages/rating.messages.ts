import { defineMessages } from '../message-core'

// The five dots (PLAN step 4, PRINCIPLES G3): Pem's rating of a proposal, 0–5, one tap.
export const ratingMessages = defineMessages({
  rating_group: {
    fr: 'Noter de 0 à 5',
    en: 'Rate 0 to 5',
  },
  rating_zero: {
    fr: '0 — non, ne plus proposer',
    en: '0 — no, never propose again',
  },
  rating_n: {
    fr: '{n} sur 5',
    en: '{n} out of 5',
  },
  rating_err_admin_only: {
    fr: 'Seul l’administrateur note une proposition.',
    en: 'Only the admin rates a proposal.',
  },
  rating_err_not_owner: {
    fr: 'Seul l’auteur de l’idée décide de ce thème.',
    en: 'Only the idea’s author decides on this theme.',
  },
  rating_err_entry_waiting: {
    fr: 'Cette note attend encore votre décision : acceptez-la d’abord.',
    en: 'This note is still waiting for your decision: accept it first.',
  },
  rating_err_unchanged: {
    fr: 'Déjà noté ainsi.',
    en: 'Already rated so.',
  },
  rating_err_gone: {
    fr: 'Cette proposition n’existe plus.',
    en: 'This proposal no longer exists.',
  },
  rating_err_other: {
    fr: 'Note non enregistrée : {msg}',
    en: 'Rating not saved: {msg}',
  },
})
