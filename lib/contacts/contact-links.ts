/**
 * A contact's links as one clickable row (TODO §1 social links, option A, 2026-11-19): the website is one of
 * the links (Pem). Stores: `contact_websites` (url) and `contact_socials` (platform + handle). The old
 * `Contact.Website / Instagram / LinkedIn / Facebook / Twitter` columns are no longer read
 * (copied by supabase/sql/contact_links_from_columns.sql).
 */

export type ContactLink = { kind: 'site' | string; label: string; href: string }

const PROFILE_BASE: Record<string, string> = {
  Instagram: 'https://www.instagram.com/',
  LinkedIn: 'https://www.linkedin.com/in/',
  Facebook: 'https://www.facebook.com/',
  X: 'https://x.com/',
  Behance: 'https://www.behance.net/',
  Vimeo: 'https://vimeo.com/',
  Pinterest: 'https://www.pinterest.com/',
}

/** Short glyph shown in the round button; the full name is the button's accessible label. */
export const LINK_GLYPH: Record<string, string> = {
  site: '🌐',
  Instagram: 'IG',
  LinkedIn: 'in',
  Facebook: 'f',
  X: 'X',
  Behance: 'Bē',
  Vimeo: 'V',
  Pinterest: 'P',
}

/** `https://…` kept; a bare domain gets `https://`; anything else (spaces, no dot) → null. */
export function webHref(raw: string | null | undefined): string | null {
  const v = (raw ?? '').trim()
  if (!v) return null
  if (/^https?:\/\//i.test(v)) return v
  if (/\s/.test(v) || !/\.[a-z]{2,}/i.test(v)) return null
  return `https://${v.replace(/^\/+/, '')}`
}

/** A handle (`@name`, `name`) or a full URL → the profile URL; null when it cannot be opened. */
export function socialHref(platform: string, handle: string | null | undefined): string | null {
  const v = (handle ?? '').trim()
  if (!v) return null
  if (/^https?:\/\//i.test(v)) return v
  if (/^(www\.)?[a-z0-9-]+\.[a-z]{2,}\//i.test(v)) return `https://${v}`
  const base = PROFILE_BASE[platform]
  if (!base) return webHref(v)
  const name = v.replace(/^@/, '')
  return /^[\w.\-]+$/.test(name) ? base + name : null
}

const NAME_AFTER = new Set(['in', 'company', 'people', 'pages'])
const NOT_A_NAME = new Set(['p', 'reel', 'reels', 'tv', 'stories', 'groups', 'pub', 'watch', 'share', 'posts', 'status'])

/**
 * What a reader sees for a social account (Kaizen #56, Pem 2026-11-30: not « Instagram · https://www.instagram.com/x »):
 * `@name`. A stored URL gives its profile name (LinkedIn `/in/name` → `@name`); a URL with no name keeps its host.
 */
export function socialDisplay(handle: string): string {
  const v = handle.trim()
  const url = /^https?:\/\//i.test(v) ? v : /^(www\.)?[a-z0-9-]+\.[a-z]{2,}\//i.test(v) ? `https://${v}` : null
  if (!url) return /^@?[\w.\-]+$/.test(v) ? `@${v.replace(/^@/, '')}` : v
  try {
    const u = new URL(url)
    const parts = u.pathname.split('/').filter(Boolean)
    // `/in/x`, `/company/x`, `/people/x/123`, `/pages/x/123`: the name is the next segment.
    const name = NAME_AFTER.has((parts[0] ?? '').toLowerCase()) ? parts[1] : parts[0]
    // `profile.php?id=…` is a page and `/p/…`, `/reel/…`, `/groups/…` a post or a group, not a name: the site's name.
    const page = !name || /\.(php|html?|aspx?)$/i.test(name) || NOT_A_NAME.has(name.toLowerCase())
    return page ? u.host.replace(/^www\./, '') : `@${decodeURIComponent(name).replace(/^@/, '')}`
    // eslint-disable-next-line pem-i18n/no-silent-catch -- an unparsable URL is shown as typed; nothing to report.
  } catch {
    return v
  }
}

export function contactLinks(
  websites: { url: string; label?: string | null }[],
  socials: { platform: string; handle: string }[],
): ContactLink[] {
  const out: ContactLink[] = []
  for (const w of websites) {
    const href = webHref(w.url)
    if (href) out.push({ kind: 'site', label: w.label?.trim() || href.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''), href })
  }
  for (const s of socials) {
    const href = socialHref(s.platform, s.handle)
    // A known platform is shown by its glyph (LINK_GLYPH) and the text is `@name`; any other keeps its name in the
    // text (« TikTok · @name »), since its glyph (↗) does not say which site it is.
    const shown = socialDisplay(s.handle)
    if (href) out.push({ kind: s.platform, label: LINK_GLYPH[s.platform] ? shown : `${s.platform} · ${shown}`, href })
  }
  return out
}
