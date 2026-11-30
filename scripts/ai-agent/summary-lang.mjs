// Which language a short summary is in — French, English, or something else (Kaizen #56, Pem 2026-11-30: a card's
// one-line description came back in Spanish from the 4B model; « English or French are both fine », any other
// language is retried or dropped). Words that only one language uses are counted; words shared by several (de, en,
// la, un, que…) are not, and neither are particles found in names (El Anatsui, Haus der Kunst, Vieira da Silva,
// Al Held, van der Rohe) nor nouns found in names (Museo, Galería). No library, no network.
// Cases: scripts/ai-agent/summary-lang.test.mjs (`node --test scripts/ai-agent/summary-lang.test.mjs`).

const ONLY = {
  fr: ['et', 'le', 'les', 'des', 'du', 'est', 'au', 'aux', 'dans', 'pour', 'sur', 'une', 'qui', 'à', 'avec', 'ce', 'cette', 'ses', 'son', 'sa', 'leur', 'où', 'été', 'fondée', 'fondé', 'galerie', 'musée', 'artiste', 'résidence', 'propose', 'basée', 'située', 'peintre', 'sculpteur', 'sculptrice', 'française', 'français', 'directrice', 'directeur'],
  en: ['the', 'and', 'of', 'is', 'for', 'with', 'by', 'to', 'that', 'its', 'from', 'which', 'who', 'was', 'are', 'based', 'founded', 'gallery', 'museum', 'artist', 'residency', 'offers', 'located', 'painter', 'sculptor', 'director', 'american', 'british'],
  other: [
    // Spanish
    'los', 'las', 'para', 'por', 'con', 'es', 'una', 'fundada', 'fundado', 'ofrece', 'arte',
    // Italian
    'della', 'delle', 'degli', 'gli', 'nel', 'nella', 'è', 'fondata', 'offre',
    // German
    'die', 'das', 'und', 'ist', 'mit', 'für', 'ein', 'eine', 'gegründet',
    // Portuguese
    'dos', 'em', 'não', 'oferece',
  ],
}
const SETS = Object.fromEntries(Object.entries(ONLY).map(([k, v]) => [k, new Set(v)]))
const FOREIGN_SCRIPT = /[Ͱ-Ͽἀ-῿Ѐ-ӿ֐-ۿऀ-ॿ฀-๿぀-ヿ一-鿿가-힯]/g

/** 'fr' | 'en' | 'other' | null (too short or nothing to tell). */
export function summaryLang(text) {
  const s = String(text ?? '').trim()
  if (!s) return null
  // Web addresses are not words (galerie-x.com, instagram.com/x).
  const words = s.toLowerCase().normalize('NFC').replace(/\S+\.(com|org|net|art|fr|gr|it|es|de)\S*/g, ' ').split(/[^\p{L}']+/u).filter(Boolean)
  const score = { fr: 0, en: 0, other: 0 }
  for (const w of words) for (const k of ['fr', 'en', 'other']) if (SETS[k].has(w)) score[k]++
  const best = score.fr >= score.en ? 'fr' : 'en'
  // Mostly another script (Greek, Cyrillic, Arabic, Devanagari, Thai, CJK…) with no French or English word: other.
  // A Greek name with a French tail (« Πινακοθήκη Κέρκυρας, musée à Corfou ») is French.
  const letters = s.match(/\p{L}/gu)?.length ?? 0
  const foreign = s.match(FOREIGN_SCRIPT)?.length ?? 0
  if (score[best] === 0 && letters && foreign / letters > 0.5) return 'other'
  // Another language needs two of its own words and more than French or English has: one stray word is a name.
  if (score.other >= 2 && score.other > score[best]) return 'other'
  return score[best] > 0 ? best : null
}

/** True when the summary may be shown as is: French or English, or too short to tell (a name, two words). */
export function summaryOk(text) {
  return summaryLang(text) !== 'other'
}

// A sentence about the web page rather than its subject (Kaizen #67, Pem 2026-11-30: « That note doesn't explain what
// Evans is » — the model wrote « Contact page for Evans, providing contact information and links to other sections of
// the website. »). « page » / « pages » count only in lower case: « Page » is a name (Jimmy Page, Page Gallery).
const ABOUT_PAGE_CI = /(^|[^\p{L}])(web ?sites?|web ?pages?|home ?pages?|sites? web|sites? internet|page d['’]accueil|page de contact|contact pages?|landing pages?)([^\p{L}]|$)/iu
const ABOUT_PAGE_LC = /(^|[^\p{L}])([Tt]his|[Tt]hese|[Cc]ette|[Cc]es) (page|pages)([^\p{L}]|$)/u

/** True when the summary describes the web page itself (its links, its sections) instead of who or what it is about. */
export function summaryAboutPage(text) {
  const s = String(text ?? '').trim()
  if (!s) return false
  return ABOUT_PAGE_CI.test(s) || ABOUT_PAGE_LC.test(s)
}
