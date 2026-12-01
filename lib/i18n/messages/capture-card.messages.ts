import { defineMessages } from '../message-core'

/**
 * Business-card capture (`components/atelier/capture/CaptureCardClient.tsx`), Pem 2026-11-18:
 * Live Text is read at once by fixed rules (works outdoors, no AI); the AI is a separate, optional
 * step with a time limit; the card photo is shrunk on the phone and kept with the new contact
 * (Vault « Business »). Older labels stay in the legacy dict (`capture_card_*`).
 */
export const captureCardMessages = defineMessages({
  capture_doc_empty_hint: { fr: 'Aucune page pour l’instant : touchez « Ajouter une page », ou, sur le PC, collez (Ctrl+V) ou glissez des images ici.', en: 'No page yet: tap « Add a page », or, on the PC, paste (Ctrl+V) or drop images here.' },
  // Document scan (CaptureDocClient): a tap on a page turns it a quarter turn.
  capture_doc_turn_hint: { fr: 'Touchez une page pour la tourner : elle part comme vous la voyez.', en: 'Tap a page to turn it: it is sent as you see it.' },
  capture_doc_turn_aria: { fr: 'Tourner la page {n} d’un quart de tour', en: 'Turn page {n} a quarter turn' },
  // The desk's way back (the phone's stays « Retour au hub »).
  capture_doc_back_journal: { fr: 'Retour au Journal', en: 'Back to the Journal' },
  capture_doc_ok_queued: {
    fr: 'Scan enregistré. Son texte arrive sur le Bureau IA dès que le PC l’a lu.',
    en: 'Scan saved. Its text comes to the AI desk as soon as the PC has read it.',
  },
  capture_doc_ok_not_queued: {
    fr: 'Scan enregistré dans le coffre, mais sa lecture par le PC n’a pas pu être demandée.',
    en: 'Scan saved in the Vault, but its reading by the PC could not be requested.',
  },
  capture_doc_err_turn: { fr: 'Ce téléphone n’a pas pu tourner la page : remettez-la droite, ou reprenez la photo.', en: 'This phone could not turn the page: set it straight again, or retake the photo.' },
  capture_doc_err_too_big: {
    fr: 'Trop de pages pour un seul envoi : enlevez-en quelques-unes et envoyez le reste en un second scan.',
    en: 'Too many pages for one send: remove a few and send the rest as a second scan.',
  },
  cc_intro: {
    fr: 'Live Text : touchez la case de texte, touchez-la encore, choisissez « Scanner le texte », visez la carte, « Insérer ». Puis « Analyser » : le contact se remplit tout de suite, sans IA.',
    en: 'Live Text: tap the text box, tap it again, choose « Scan Text », aim at the card, « Insert ». Then « Analyse »: the contact fills at once, no AI.',
  },
  cc_photo_kept: {
    fr: 'La photo est gardée avec le contact (Coffre › Business), pour une relecture plus tard.',
    en: 'The photo is kept with the contact (Vault › Business), to reread later.',
  },
  cc_need_text: {
    fr: 'Ajoutez le texte de la carte (Live Text) — ou essayez l’IA sur la photo.',
    en: 'Add the card’s text (Live Text) — or try the AI on the photo.',
  },
  cc_ai: { fr: 'Améliorer avec l’IA', en: 'Improve with AI' },
  cc_ai_busy: { fr: 'IA… (30 s max)', en: 'AI… (30 s max)' },
  cc_ai_note: {
    fr: 'Facultatif. Besoin du réseau et de l’IA de l’atelier ; sinon le contact reste tel quel.',
    en: 'Optional. Needs the network and the studio AI; otherwise the contact stays as it is.',
  },
  cc_ai_failed: {
    fr: 'IA indisponible — le contact reste tel quel.',
    en: 'AI unavailable — the contact stays as it is.',
  },
  cc_ai_done: { fr: 'Contact complété par l’IA.', en: 'Contact completed by the AI.' },
  cc_photo_not_saved: {
    fr: 'Contact créé, mais la photo n’a pas pu être gardée.',
    en: 'Contact created, but the photo could not be kept.',
  },
  cc_shrinking: { fr: 'Préparation de la photo…', en: 'Preparing the photo…' },
  // Pem 2026-11-18: « I captured a photo … nothing happened » — the photo alone is never read here.
  cc_photo_not_read: {
    fr: 'La photo seule n’est pas lue : ajoutez le texte avec Live Text ci-dessous, puis « Analyser ».',
    en: 'The photo alone is not read: add the text with Live Text below, then « Analyse ».',
  },
})
