// An idea's glimpse (Kaizen #68, Pem 30/11: « show me what this idea is about, because sometimes the title is obscure…
// roughly the same as the works »): the first line of its description, else of its notes, as plain text — light
// Markdown marks dropped, at most IDEA_GLIMPSE_MAX characters, cut at a word. Shown under the idea's title on the ✦ guess,
// on the idea chip's hover / hold card, in the Journal's side panel and in the `#` picker. Pure (a node test beside it).
//
// Kaizen #76: a line that only says where the text came from (« Copy of … imported … », « Venue d'un rappel du … »,
// « Venue de Kaizen Création #… », a bare link) is not what the idea is about: it is skipped, the next real line is taken.

export const IDEA_GLIMPSE_MAX = 120

/** One line of Markdown as plain text: headings, quotes, list marks, emphasis, code ticks and links reduced to words. */
function plain(line: string): string {
  return line
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+[.)]\s+)/, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|\*|_|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const URL_RE = /https?:\/\/[^\s)\]]+/gi

/**
 * A line that tells where a text came from, not what it says: an import note, a « Venue de … » origin line, or a line
 * that is mostly a link with no sentence of its own. Strict on the link rule: a real note that merely cites a link
 * (a sentence around it) is never hidden.
 */
export function isProvenanceLine(raw: string): boolean {
  const line = String(raw ?? '').replace(/\s+/g, ' ').trim()
  if (!line) return false
  if (/^copy of\b.*\bimported\b/i.test(line)) return true
  if (/^venue d['’]un rappel\b/i.test(line)) return true
  if (/^venue de kaizen\b/i.test(line)) return true
  const urls = line.match(URL_RE)
  if (urls) {
    const urlChars = urls.reduce((n, u) => n + u.length, 0)
    if (urlChars / line.length >= 0.5) {
      // « Living version: https://… » is a label and a link; a sentence (4+ words around the link) is real text.
      const rest = line.replace(URL_RE, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').trim()
      return (rest ? rest.split(/\s+/).length : 0) < 4
    }
  }
  return false
}

function firstLine(text: string | null | undefined): string {
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = plain(raw)
    // A rule or a table line says nothing about the idea.
    // Judged on the raw line too: `plain` turns « [https://x](https://x) » into a bare link text, but also hides how much of the line was link.
    if (line && !/^[-=_*|:\s]+$/.test(line) && !isProvenanceLine(raw) && !isProvenanceLine(line)) return line
  }
  return ''
}

/** The idea's glimpse, or null when its description and notes say nothing (provenance lines do not count). */
export function ideaGlimpse(description: string | null | undefined, notes: string | null | undefined): string | null {
  const line = firstLine(description) || firstLine(notes)
  if (!line) return null
  if (line.length <= IDEA_GLIMPSE_MAX) return line
  const cut = line.slice(0, IDEA_GLIMPSE_MAX - 1)
  const atWord = cut.lastIndexOf(' ')
  return `${(atWord > IDEA_GLIMPSE_MAX * 0.6 ? cut.slice(0, atWord) : cut).replace(/[\s,;:.–—-]+$/, '')}…`
}

/**
 * A stored excerpt (a research note's `document.notes`) without its provenance lines, or '' when only provenance was
 * there. The excerpt is a paragraph: it is judged per line, and a one-line import note is judged whole (Kaizen #76).
 */
export function cleanExcerpt(text: string | null | undefined): string {
  return String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !isProvenanceLine(l))
    .join(' ')
}
