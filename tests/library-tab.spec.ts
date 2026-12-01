import { test, expect } from '@playwright/test'

/**
 * Bibliothèque — other people's books (docs/archive/design/2026-11-30/ReadingList.md, scope sheet 2026-12-01). Read only:
 * the desk tab, the phone list and its menu tile, 375 / 360 px with no sideways scroll, 44 px taps.
 * The specs that write are in `library-books.spec.ts` (@writes, the throwaway copy only).
 * Requires an authenticated session (ATELIER_E2E=1).
 */
test.describe('Bibliothèque (read)', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')

  test('desk: the tab opens with its four columns, a search and a support filter', async ({ page }) => {
    await page.goto('/atelier/library', { waitUntil: 'domcontentloaded' })
    const root = page.getByTestId('library-tab')
    await expect(root).toBeVisible({ timeout: 60_000 })
    for (const s of ['a_trouver', 'a_lire', 'en_cours', 'lu']) await expect(page.getByTestId(`library-col-${s}`)).toBeVisible()
    await expect(page.getByTestId('library-search')).toBeVisible()
    await expect(page.getByTestId('library-kind')).toBeVisible()
    await expect(page.getByTestId('library-new')).toBeVisible()
    // « Laissé » is folded under the columns.
    await expect(page.getByTestId('library-fold-laisse')).toBeVisible()
    // Counts come from the database: a number in every column header once read.
    await expect(page.getByTestId('library-count-a_lire')).toHaveText(/^\d+$/, { timeout: 30_000 })
  })

  test('desk: « + Livre » opens the form with the author field; Cancel closes it without saving', async ({ page }) => {
    await page.goto('/atelier/library', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('library-tab')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('library-new').click()
    await expect(page.getByTestId('library-new-form')).toBeVisible()
    await expect(page.getByTestId('book-title')).toBeVisible()
    await expect(page.getByTestId('book-author-input')).toBeVisible()
    await page.getByTestId('library-new-form').getByRole('button', { name: /^(Annuler|Cancel)$/ }).click()
    await expect(page.getByTestId('library-new-form')).toHaveCount(0)
  })

  for (const width of [375, 360]) {
    test(`phone ${width} px: one status at a time, 44 px chips, no sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 })
      await page.goto('/atelier/library', { waitUntil: 'domcontentloaded' })
      await expect(page.getByTestId('library-tab')).toBeVisible({ timeout: 60_000 })
      await expect(page.getByTestId('library-phone-list')).toBeVisible()
      for (const s of ['a_trouver', 'a_lire', 'en_cours', 'lu', 'laisse']) {
        const box = await page.getByTestId(`library-chip-${s}`).boundingBox()
        expect(box).not.toBeNull()
        if (box) expect(box.height).toBeGreaterThanOrEqual(44)
      }
      // The desk columns are not drawn on the phone.
      await expect(page.getByTestId('library-col-en_cours')).toHaveCount(0)
      await page.getByTestId('library-chip-lu').click()
      await expect(page.getByTestId('library-col-lu')).toBeVisible()
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
      expect(overflow).toBe(false)
      // The new-book form fits too.
      await page.getByTestId('library-new').click()
      await expect(page.getByTestId('book-title')).toBeVisible()
      const overflowForm = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
      expect(overflowForm).toBe(false)
    })
  }

  test('phone: the ☰ menu has a Bibliothèque tile next to Idées, 44 px tall', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/hub')
    await expect(page.getByTestId('hub-today-root')).toBeVisible({ timeout: 45_000 })
    await page.getByTestId('phone-menu-open').click()
    await expect(page.getByTestId('phone-menu-sheet')).toBeVisible({ timeout: 45_000 })
    const tile = page.getByTestId('phone-menu-tile-library')
    await expect(tile).toBeVisible()
    const box = await tile.boundingBox()
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    await tile.click()
    await expect(page).toHaveURL(/\/atelier\/library/)
  })
})
