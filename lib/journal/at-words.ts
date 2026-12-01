// `@words` in typed text (one shared rule for the `@` picker, components/journal/LinkPicker.tsx). Pure: a node test
// beside it (at-words.test.mjs).

/** The name in a typed `@word`: « @Thyssen, » — the comma closes the sentence, not the name. */
export function lookupWord(word: string): string {
  return word.replace(/[.,;:!?)\]»"'’]+$/, '').trim()
}

/** What a picked link looks like to this rule: a person (its label is written « @Label » by the pick) or a lookup. */
type Picked = { kind: string; id: string | number; label: string }

/**
 * The `@words` written in the text that are neither a picked person (a pick writes « @Label »: the word opens the label)
 * nor a lookup (Kaizen #92 b, Pem 2026-12-01: such a word is ASKED about at save — « choisir ou chercher » — never looked
 * up by itself). An `@` inside a word (an e-mail address) is not an `@word`.
 */
export function leftoverAtWords(value: string, links: ReadonlyArray<Picked>): string[] {
  const out: string[] = []
  const re = /(^|[\s(«"'’])@([^\s#@]+)/g
  for (let m = re.exec(value); m; m = re.exec(value)) {
    const w = lookupWord(m[2])
    if (w.length < 2) continue
    const low = w.toLowerCase()
    const covered = links.some((l) =>
      l.kind === 'name'
        ? String(l.id).toLowerCase() === low
        : l.kind === 'contact' && (l.label.toLowerCase() === low || l.label.toLowerCase().startsWith(`${low} `)),
    )
    if (!covered && !out.some((x) => x.toLowerCase() === low)) out.push(w)
  }
  return out
}
