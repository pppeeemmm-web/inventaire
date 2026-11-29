/**
 * Sent on `window` once the Écrire sheet saved an entry (`detail` = its id). Within a day the stream runs oldest first,
 * so the new card lands at the bottom of « Aujourd'hui », out of sight; the stream scrolls to it when it shows
 * (Pem 2026-11-29: « the note doesn't show » — it did, below the fold).
 */
export const JOURNAL_ENTRY_SAVED_EVENT = 'pem:journal-entry-saved'
