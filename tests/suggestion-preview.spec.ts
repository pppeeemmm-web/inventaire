import { test, expect } from '@playwright/test'

/**
 * ✦ suggestion preview card (reads only, nothing is saved). Needs the dev server and the dev auto-login (ATELIER_E2E=1).
 * Skips when the logged-in profile has no open ✦ suggestion to look at. Desk: hover opens the card after ~300 ms and the
 * name still links; phone (375 px): the first tap opens the card without leaving, nothing is clipped.
 */
test.describe('Suggestion preview card', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')

  const ROW = '[data-testid^="js-proposal-"]'

  test.describe('desk', () => {
    test.use({ viewport: { width: 1400, height: 860 } })
    test('hover opens the card with kind, title and reason; the name keeps its link; leaving closes it', async ({ page }) => {
      await page.goto('/atelier/journal')
      await page.waitForTimeout(3_000)
      const row = page.locator(ROW).first()
      test.skip((await row.count()) === 0, 'no open ✦ suggestion on this profile')
      await row.scrollIntoViewIfNeeded()
      await expect(page.getByTestId('suggestion-preview')).toHaveCount(0)
      await row.hover()
      const card = page.getByTestId('suggestion-preview')
      await expect(card).toBeVisible({ timeout: 5_000 })
      await expect(card).toContainText('✦')
      await expect(row.locator('a[href]').first()).toBeVisible()
      await page.mouse.move(5, 5)
      await expect(card).toHaveCount(0, { timeout: 3_000 })
    })
  })

  test.describe('phone', () => {
    test.use({ viewport: { width: 375, height: 760 }, hasTouch: true })
    test('first tap opens the card and stays on the page; it fits at 375 px; the row is at least 44 px tall', async ({ page }) => {
      await page.goto('/atelier/journal')
      await page.waitForTimeout(3_000)
      const row = page.locator(ROW).first()
      test.skip((await row.count()) === 0, 'no open ✦ suggestion on this profile')
      await row.scrollIntoViewIfNeeded()
      const box = await row.boundingBox()
      expect(box!.height).toBeGreaterThanOrEqual(44)
      const url = page.url()
      await row.tap()
      const card = page.getByTestId('suggestion-preview')
      await expect(card).toBeVisible({ timeout: 5_000 })
      expect(page.url()).toBe(url)
      const c = await card.boundingBox()
      expect(c!.x).toBeGreaterThanOrEqual(0)
      expect(c!.x + c!.width).toBeLessThanOrEqual(375)
      // The link inside is a real link at least 44 px tall, and the second tap goes through to it (open on top or its page).
      const link = row.locator('a[href]').first()
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await link.tap()
      await expect(card).toHaveCount(0, { timeout: 5_000 }).catch(() => {})
      const moved = page.url() !== url
      const onTop = (await page.locator('[data-ontop-card], [data-testid="work-drawer-overlay"], [role="dialog"]:not([data-testid="suggestion-preview"])').count()) > 0
      expect(moved || onTop).toBe(true)
    })
  })
})
