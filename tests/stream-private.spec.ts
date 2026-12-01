import { test, expect } from '@playwright/test'

/**
 * Private lines + « Tous · Moi · <person> » (Kaizen #43, docs/design/streams/StreamPrivate.md §6, scope sheet
 * docs/archive/design/2026-12-01/StreamPrivate.slice1.scope.md). Read only: the filter row on desk and phone, its choice kept on
 * the device, the ⋯ « 🔒 Rendre privé » offered on one's own plain line. Locking for real is proved by
 * supabase/sql/stream_private.test.sql on the throwaway copy. Requires an authenticated session (ATELIER_E2E=1).
 */
test.describe('Stream private (read)', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')

  test('desk: Tous · Moi · people; a person keeps only their items; the choice is kept on the device', async ({ page }) => {
    await page.goto('/atelier/journal', { waitUntil: 'domcontentloaded' })
    const row = page.getByTestId('js-who')
    await expect(row).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('js-who-all')).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('js-who-me').click()
    await expect(page.getByTestId('js-who-me')).toHaveAttribute('aria-pressed', 'true')
    expect(await page.evaluate(() => localStorage.getItem('pem_journal_who'))).toMatch(/^[0-9a-f-]{36}$/i)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('js-who-me')).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 })
    // Back to « Tous »: the device forgets the choice.
    await page.getByTestId('js-who-all').click()
    expect(await page.evaluate(() => localStorage.getItem('pem_journal_who'))).toBeNull()
  })

  test('desk: ⋯ on one of my plain lines offers the lock', async ({ page }) => {
    await page.goto('/atelier/journal', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('js-who')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('js-who-me').click()
    // The first few of my lines: at least one plain line (no voice note, not decided) offers the lock.
    const mores = await page.locator('[data-testid^="js-more-entry-"]').all()
    test.skip(mores.length === 0, 'no line of mine in the first days')
    let offered = false
    for (const more of mores.slice(0, 6)) {
      await more.click()
      await expect(page.getByRole('menuitem').first()).toBeVisible()
      const labels = await page.getByRole('menuitem').allTextContents()
      await page.keyboard.press('Escape')
      if (labels.some((l) => /Rendre privé|Make private/.test(l))) {
        offered = true
        break
      }
    }
    expect(offered).toBe(true)
    await page.getByTestId('js-who-all').click()
  })

  for (const width of [375, 360]) {
    test(`phone ${width} px: one row of names, 44 px taps, no sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 })
      await page.goto('/hub/today', { waitUntil: 'domcontentloaded' })
      const row = page.getByTestId('js-who')
      await expect(row).toBeVisible({ timeout: 60_000 })
      for (const b of await row.getByRole('button').all()) expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)
      expect(sideways).toBe(false)
    })
  }
})
