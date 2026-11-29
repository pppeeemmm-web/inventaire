import { test, expect } from '@playwright/test'

/**
 * Requires an authenticated session for `/atelier` (Supabase middleware).
 * Run locally: `ATELIER_E2E=1 npm run dev` then `ATELIER_E2E=1 npm run test:e2e`
 */
test.describe('Atelier Fiscal tab', () => {
  test.skip(
    !process.env.ATELIER_E2E,
    'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.',
  )

  test('Fiscal tab shows shell and dictionary-backed copy (FR default)', async ({ page }) => {
    await page.goto('/atelier/fiscal', { waitUntil: 'domcontentloaded' })
    const root = page.getByTestId('atelier-fiscal-root')
    await expect(root).toBeVisible({ timeout: 45_000 })
    await expect(root.getByText('Tableau de bord', { exact: true })).toBeVisible()
  })

  test('Livre des recettes opens: lines or « 0 paiement », never a horizontal page scroll', async ({ page }) => {
    await page.goto('/atelier/fiscal', { waitUntil: 'domcontentloaded' })
    const root = page.getByTestId('atelier-fiscal-root')
    await expect(root).toBeVisible({ timeout: 45_000 })
    await root.getByRole('button', { name: 'Livre des recettes' }).click()
    const book = page.getByTestId('fiscal-receipts-book')
    await expect(book).toBeVisible()
    await expect(book.locator('table.tbl').or(page.getByTestId('fiscal-receipts-none'))).toBeVisible({ timeout: 30_000 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(1)
  })
})
