/**
 * Spheres whose cards are NOT business people: a card with only these spheres stays out of every list or picker that is
 * about buying, shipping or broadcasting (sale buyer, kit recipient, work owner / gallery, contact pivot, broadcast
 * lists). They stay in the Contacts list, the supplier hub and the `@` picker (an author is still a person you name).
 * One shared rule (Bibliothèque scope sheet, « Auteur » line) — no list place by place. « Référence » (Kaizen #69,
 * journal_name_links.sql): an artist Pem does not know personally, a card made only when used.
 */
export const NON_BUSINESS_SPHERES: readonly string[] = ['author', 'reference']

/** True when the card has at least one sphere and every one of them is non-business. */
export function isNonBusinessOnly(sphereKeys: ReadonlyArray<string> | null | undefined): boolean {
  const keys = sphereKeys ?? []
  return keys.length > 0 && keys.every((k) => NON_BUSINESS_SPHERES.includes(k))
}
