// An idea's glimpse (Kaizen #68, Pem 30/11: « show me what this idea is about, because sometimes the title is obscure…
// roughly the same as the works »): the first line of its description, else of its notes, as plain text — light
// Markdown marks dropped, at most IDEA_GLIMPSE_MAX characters, cut at a word. Shown under the idea's title on the ✦ guess,
// on the idea chip's hover / hold card, in the Journal's side panel and in the `#` picker. Pure (a node test beside it).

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

function firstLine(text: string | null | undefined): string {
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = plain(raw)
    // A rule or a table line says nothing about the idea.
    if (line && !/^[-=_*|:\s]+$/.test(line)) return line
  }
  return ''
}

/** The idea's glimpse, or null when its description and notes say nothing. */
export function ideaGlimpse(description: string | null | undefined, notes: string | null | undefined): string | null {
  const line = firstLine(description) || firstLine(notes)
  if (!line) return null
  if (line.length <= IDEA_GLIMPSE_MAX) return line
  const cut = line.slice(0, IDEA_GLIMPSE_MAX - 1)
  const atWord = cut.lastIndexOf(' ')
  return `${(atWord > IDEA_GLIMPSE_MAX * 0.6 ? cut.slice(0, atWord) : cut).replace(/[\s,;:.–—-]+$/, '')}…`
}
