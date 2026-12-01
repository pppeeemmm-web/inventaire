export const EMBEDDING_MODEL = process.env.EMBEDDING_MODEL?.trim() || 'nomic-embed-text'
export const EMBEDDING_VECTOR_SIZE = 768
export const BATCH_SIZE = 32
export const STUCK_EMBEDDING_MINUTES = 10
export const MAX_EMBEDDING_ATTEMPTS = 5

/**
 * Journal ✦ link suggestions (`journal_propose_links`, supabase/sql/journal_link_hubs.sql).
 * One closest work and one closest idea per entry, at least 0.60 cosine (K 1, MIN 0.60).
 * IDEAS: also 0.05 above that idea's average closeness to all entries (MARGIN) — unchanged since R1 step 7.
 * WORKS (Kaizen #95, 2026-12-01, docs/archive/design/2026-12-01/WorkGuessHubs.scope.md): « a work close to every Journal line
 * kept coming up » — the old margin never bit (a work's average closeness spans 0.47–0.55). Now the line must be unusually
 * close to the work: z = (cos − the work's mean over all Journal lines) / its spread ≥ Z (1.0), best z of the 60 closest
 * works, and a work already proposed CAP (2) times for lines of the last CAP_DAYS (14) days is skipped. Replayed on Pem's
 * decisions: 15 of 16 accepted kept, 26 of 27 refused, distinct works 31 → 40, most repeated one ×4 → ×2.
 * With fewer than 20 embedded lines the SQL falls back to the MARGIN rule for works too.
 * MARGIN is therefore « ideas (and the < 20 lines fallback) » only.
 * Override per PC with JOURNAL_LINK_K / _MIN / _MARGIN / _Z / _CAP / _CAP_DAYS.
 * DEPLOY ORDER: supabase/sql/journal_link_hubs.sql must be LIVE before the worker passes Z / CAP / CAP_DAYS — the former
 * function does not know those arguments (the call fails, index.mjs logs it and the pass goes on, no line is proposed).
 */
function numEnv(name, fallback) {
  const n = Number(process.env[name])
  return process.env[name]?.trim() && Number.isFinite(n) ? n : fallback
}
export const JOURNAL_LINK_K = numEnv('JOURNAL_LINK_K', 1)
export const JOURNAL_LINK_MIN = numEnv('JOURNAL_LINK_MIN', 0.6)
export const JOURNAL_LINK_MARGIN = numEnv('JOURNAL_LINK_MARGIN', 0.05)
export const JOURNAL_LINK_Z = numEnv('JOURNAL_LINK_Z', 1.0)
export const JOURNAL_LINK_CAP = numEnv('JOURNAL_LINK_CAP', 2)
export const JOURNAL_LINK_CAP_DAYS = numEnv('JOURNAL_LINK_CAP_DAYS', 14)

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
