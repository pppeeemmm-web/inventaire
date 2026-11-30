/**
 * Spheres whose cards are NOT business people: a card with only these spheres stays out of every list or picker that is
 * about buying, shipping or broadcasting (sale buyer, kit recipient, work owner / gallery, contact pivot, broadcast
 * lists). They stay in the Contacts list, the supplier hub and the `@` picker (an author is still a person you name).
 * One shared rule (Bibliothèque scope sheet, « Auteur » line) — no list place by place. Kaizen #69 will add
 * `'reference'` here and its `contact_sphere` row; nothing else changes.
 */
export const NON_BUSINESS_SPHERES: readonly string[] = ['author']

/** True when the card has at least one sphere and every one of them is non-business. */
export function isNonBusinessOnly(sphereKeys: ReadonlyArray<string> | null | undefined): boolean {
  const keys = sphereKeys ?? []
  return keys.length > 0 && keys.every((k) => NON_BUSINESS_SPHERES.includes(k))
}
