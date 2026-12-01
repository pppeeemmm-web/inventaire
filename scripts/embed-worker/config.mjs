export const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL?.trim() || 'nomic-embed-text'
export const EMBEDDING_VECTOR_SIZE = 768
export const BATCH_SIZE = 32
export const STUCK_EMBEDDING_MINUTES = 10
export const MAX_EMBEDDING_ATTEMPTS = 5

/**
 * Journal ✦ link suggestions (`journal_propose_links`, supabase/sql/journal_link_threshold.sql).
 * Quieter rule (R1 step 7, 2026-11-17): only the closest work and the closest concept per entry,
 * at least 0.60 cosine and 0.05 above that target's average closeness to all entries.
 * Measured on Pem's 35 decisions (17 yes, 18 no): keeps 8 of 16 scorable yes, 4 of 16 scorable no
 * (the 3 / 0.03 rule kept 15 and 16). Override per PC with JOURNAL_LINK_K / _MIN / _MARGIN.
 */
function numEnv(name, fallback) {
  const n = Number(process.env[name])
  return process.env[name]?.trim() && Number.isFinite(n) ? n : fallback
}
export const JOURNAL_LINK_K = numEnv('JOURNAL_LINK_K', 1)
export const JOURNAL_LINK_MIN = numEnv('JOURNAL_LINK_MIN', 0.6)
export const JOURNAL_LINK_MARGIN = numEnv('JOURNAL_LINK_MARGIN', 0.05)

/**
 * Names in a Journal line proposed as links (`journal_propose_name_links`, supabase/sql/journal_name_links.sql, Kaizen
 * #69). OFF until Pem has seen the dry count and chosen how far back (Pem 2026-12-01: « a count first, then all lines,
 * or the last 30 days + 105 »): JOURNAL_NAMES=on turns it on; JOURNAL_NAMES_SINCE=YYYY-MM-DD reads older lines without
 * proposing; JOURNAL_NAMES_ALSO=105,… are older lines proposed all the same. JOURNAL_NAMES_LIMIT lines per pass.
 */
export const JOURNAL_NAMES_ON = process.env.JOURNAL_NAMES?.trim().toLowerCase() === 'on'
export const JOURNAL_NAMES_SINCE = /^\d{4}-\d{2}-\d{2}$/.test(process.env.JOURNAL_NAMES_SINCE?.trim() ?? '') ? process.env.JOURNAL_NAMES_SINCE.trim() : null
export const JOURNAL_NAMES_ALSO = (process.env.JOURNAL_NAMES_ALSO ?? '')
  .split(',')
  .map((x) => Number(x.trim()))
  .filter((n) => Number.isInteger(n) && n > 0)
export const JOURNAL_NAMES_LIMIT = numEnv('JOURNAL_NAMES_LIMIT', 200)
