import { test, expect } from '@playwright/test'

/**
 * @writes — « c. » dates and decades (docs/archive/design/2026-11-29/CircaAndProvenance.md §3, §6), saved for real through the
 * shared date box (components/shared/DatedInput.tsx) and read back through the shared formatter (lib/dated.ts).
 * Runs only on the throwaway copy with supabase/sql/circa_dates.sql applied:
 *   npm run test:e2e:stress -- tests/circa-dates.spec.ts
 * (playwright.config.ts leaves `@writes` out on live). Signed in as the copy's team account.
 */
const stamp = Date.now().toString(36)
/** A work of the seeded copy (`CIRCA_WORK` overrides). */
const WORK = Number(process.env.CIRCA_WORK ?? 994325)

/** « + Objet » lives inside a studio place: open the first place of the Équipement list, then add. */
async function openNewItem(page: import('@playwright/test').Page) {
  await page.goto('/atelier/stock?view=equipment', { waitUntil: 'domcontentloaded' })
  // A studio row reads « <name> Atelier · actif <n> » since the active-studios dates (main 459c591).
  const place = page.getByRole('button', { name: /Atelier · actif.* \d+$/ }).first()
  await expect(place).toBeVisible({ timeout: 60_000 })
  await place.click()
  const add = page.getByRole('button', { name: '+ Objet' }).first()
  await expect(add).toBeVisible({ timeout: 30_000 })
  await add.click()
}

test.describe('Circa dates @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })

  test('equipment: « c. années 1990 » is saved and shown as typed', async ({ page }) => {
    await openNewItem(page)
    const name = `Molette c. ${stamp}`
    await page.locator('label', { hasText: 'Nom' }).locator('xpath=following-sibling::input[1]').fill(name)
    const box = page.getByTestId('equipment-acquired')
    await box.fill('c. années 1990')
    // Typing « c. » sets the toggle by itself.
    await expect(page.getByTestId('equipment-acquired-circa')).toHaveAttribute('aria-pressed', 'true')
    await expect(box).toHaveValue('c. années 1990')
    await page.getByRole('button', { name: 'Enregistrer' }).last().click()
    const row = page.locator('[data-testid^=equipment-item-]', { hasText: name })
    await expect(row).toBeVisible({ timeout: 30_000 })
    await expect(row).toContainText('c. années 1990')
  })

  test('a bad date is refused in the box, never saved', async ({ page }) => {
    await openNewItem(page)
    const box = page.getByTestId('equipment-acquired')
    await box.fill('années 1995')
    await expect(box).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByRole('alert').filter({ hasText: /Date non comprise|Date not understood/ })).toBeVisible()
  })

  test('creation history: « c. 03/1999 » on a work reads « c. mars 1999 »', async ({ page }) => {
    await page.goto(`/atelier/inventory?work=${WORK}`, { waitUntil: 'domcontentloaded' })
    // The card may open folded: the open view shows every part.
    const openView = page.getByTestId('work-card-view-open')
    await expect(openView).toBeVisible({ timeout: 60_000 })
    if ((await openView.getAttribute('aria-pressed')) !== 'true') await openView.click()
    const part = page.getByTestId('work-card-history')
    await expect(part).toBeVisible({ timeout: 30_000 })
    const add = page.getByTestId('work-creation-add')
    if (!(await add.isVisible())) await part.getByRole('button').first().click()
    await add.click({ timeout: 30_000 })
    await page.getByTestId('work-creation-date').fill('c. 03/1999')
    await expect(page.getByTestId('work-creation-date-circa')).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('work-creation-note').fill(`circa ${stamp}`)
    await page.getByTestId('work-creation-save').click()
    const line = page.getByTestId('work-creation-line').filter({ hasText: 'c. mars 1999' })
    await expect(line.first()).toBeVisible({ timeout: 30_000 })
  })

  test('Overview: « n dates c. à préciser » counts them and lists them by home', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/atelier/overview', { waitUntil: 'domcontentloaded' })
    const card = page.getByTestId('overview-card-catalogue')
    await expect(card).toBeVisible({ timeout: 60_000 })
    if ((await card.getAttribute('data-open')) !== 'true') await card.click()
    const line = page.getByRole('button', { name: /^\d+ dates c\. à préciser$/ })
    await expect(line).toBeVisible({ timeout: 30_000 })
    const n = Number(((await line.textContent()) ?? '').match(/^\d+/)?.[0] ?? 0)
    expect(n).toBeGreaterThanOrEqual(2)
    await line.click()
    const sheet = page.getByTestId('date-guesses-sheet')
    await expect(sheet).toBeVisible({ timeout: 30_000 })
    await expect(sheet).toContainText('Équipement')
    await expect(sheet).toContainText('Historique de création')
    await expect(sheet).toContainText('c. années 1990')
    await expect(sheet).toContainText('c. mars 1999')
  })

  test('phone 375 px: the date box and its « c. » fit, taps ≥ 44 px', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await openNewItem(page)
    const box = page.getByTestId('equipment-acquired')
    const toggle = page.getByTestId('equipment-acquired-circa')
    await expect(box).toBeVisible()
    const b = await box.boundingBox()
    const c = await toggle.boundingBox()
    expect(b && c).toBeTruthy()
    expect(b!.height).toBeGreaterThanOrEqual(44)
    expect(c!.height).toBeGreaterThanOrEqual(44)
    expect(c!.width).toBeGreaterThanOrEqual(44)
    expect(c!.x + c!.width).toBeLessThanOrEqual(375)
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
