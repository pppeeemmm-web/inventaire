import { defineMessages } from '../message-core'

/** Fiscal → « Livre des recettes » (micro-BNC receipts book, FreezeSteps.md step 8). */
export const fiscalReceiptsMessages = defineMessages({
  rb_tab: { fr: 'Livre des recettes', en: 'Receipts book' },
  rb_heading: { fr: 'Livre des recettes {year}', en: 'Receipts book {year}' },
  rb_hint: {
    fr: 'Une ligne par paiement reçu, à sa date d’encaissement ; un remboursement est une ligne négative à sa date. Le tableau de bord compte l’argent l’année où il devient définitif : les deux totaux peuvent différer.',
    en: 'One line per payment received, on the day it was cashed; a refund is a negative line on its own day. The dashboard counts money in the year it becomes definitive: the two totals can differ.',
  },
  rb_none: { fr: '0 paiement en {year}.', en: '0 payments in {year}.' },
  rb_col_date: { fr: 'Date', en: 'Date' },
  rb_col_payer: { fr: 'Payeur', en: 'Payer' },
  rb_col_what: { fr: 'Objet', en: 'For' },
  rb_col_amount: { fr: 'Montant', en: 'Amount' },
  rb_col_method: { fr: 'Moyen', en: 'Means' },
  rb_col_ref: { fr: 'Référence', en: 'Reference' },
  rb_refund: { fr: 'Remboursement', en: 'Refund' },
  rb_months: { fr: 'Par mois', en: 'By month' },
  rb_month_total: { fr: 'Total {month}', en: 'Total {month}' },
  rb_year_total: { fr: 'Total {year}', en: 'Total {year}' },
  rb_lines: { fr: '{n} ligne(s)', en: '{n} line(s)' },
  rb_page: { fr: 'Lignes {from}–{to} sur {n}', en: 'Lines {from}–{to} of {n}' },
  rb_prev: { fr: 'Précédentes', en: 'Previous' },
  rb_next: { fr: 'Suivantes', en: 'Next' },
  rb_csv: { fr: 'CSV', en: 'CSV' },
  rb_pdf: { fr: 'PDF', en: 'PDF' },
  rb_loading: { fr: 'Chargement…', en: 'Loading…' },
  rb_err: { fr: 'Lecture impossible : {err}', en: 'Could not read: {err}' },
  rb_err_auth: { fr: 'Réservé à l’équipe.', en: 'Team only.' },
  rb_err_too_many: { fr: 'Trop de paiements pour une année (plus de 5 000).', en: 'Too many payments for one year (over 5,000).' },
  rb_pdf_too_many: { fr: 'Trop de lignes pour un PDF (plus de 1 200) : prenez le CSV.', en: 'Too many lines for a PDF (over 1,200): use the CSV.' },
  rb_pdf_fail: { fr: 'Le PDF n’a pas pu être créé.', en: 'The PDF could not be made.' },
})
