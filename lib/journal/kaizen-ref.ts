// « Kaizen #32 » (optionally « Kaizen n° #32 ») names a Kaizen item, never work 32 (Kaizen #100, Pem 02/12).
// One shared reader: every place that turns `#<number>` into a work (Journal EntryText, WorkRefText, the server-side
// mention writers `worksMentioned`) takes the Kaizen references out first through this file.

/** Regex source of one reference (no flags, no group): for readers that fold it into a bigger pattern (EntryText). */
export const KAIZEN_REF_SOURCE = String.raw`\bkaizen\s+(?:n°\s*)?#\s?\d{1,5}\b`
const KAIZEN_REF = /\bkaizen\s+(?:n°\s*)?#\s?(\d{1,5})\b/gi

/** The item number of one matched reference token (« Kaizen #32 » → 32). */
export const kaizenNumber = (tok: string) => Number(/(\d+)\D*$/.exec(tok)?.[1])

export type KaizenSplit = { text: string } | { text: string; kaizen: number }

/** The Kaizen screen's one-item address: opens the item (its view, found by number) — Kaizen.tsx reads `k`. */
export const kaizenHref = (n: number) => `/atelier/kaizen-ops?view=app&k=${n}`

/** Splits a text into plain pieces and Kaizen references (`{ text: 'Kaizen #32', kaizen: 32 }`). */
export function splitKaizenRefs(text: string): KaizenSplit[] {
  const out: KaizenSplit[] = []
  let last = 0
  for (const m of text.matchAll(KAIZEN_REF)) {
    const at = m.index ?? 0
    if (at > last) out.push({ text: text.slice(last, at) })
    out.push({ text: m[0], kaizen: Number(m[1]) })
    last = at + m[0].length
  }
  if (last < text.length) out.push({ text: text.slice(last) })
  return out
}

/** The text with every Kaizen reference blanked, so a work-mention scan never sees its `#<number>`. */
export function withoutKaizenRefs(text: string): string {
  return text.replace(KAIZEN_REF, ' ')
}
