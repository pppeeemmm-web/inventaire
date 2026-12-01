import type { DictKey } from '@/lib/i18n/dictionary'

/**
 * THE words for a door's `linkError` (the record is saved; a link or an `@name` lookup was not) — one helper for every
 * screen that saves typed text (lead's flow review 2026-11-30: no raw code shown, a failed lookup never reads as a
 * failed save). `lookup:<why>:<name>` comes from lib/journal/picked-links.ts (queueNameLookups); anything else is a link
 * row that could not be written.
 */
export function linkErrorText(code: string, t: (key: DictKey) => string): string {
  // A team member's pick of a link the PC already proposed (or Pem refused): Pem decides it (Kaizen #69).
  if (code === 'proposed') return t('lp_link_already_proposed')
  const m = /^lookup:([a-z_]+):(.*)$/.exec(code)
  if (!m) return t('lp_link_error').replace('{msg}', t('lp_link_error_row'))
  const why =
    m[1] === 'too_many'
      ? t('lp_lookup_why_too_many')
      : m[1] === 'forbidden' || m[1] === 'not_found'
        ? t('lp_lookup_why_author')
        : m[1] === 'bad_name'
          ? t('lp_lookup_why_name')
          : t('lp_lookup_why_failed')
  return t('lp_lookup_not_asked').replace('{name}', m[2]).replace('{why}', why)
}
