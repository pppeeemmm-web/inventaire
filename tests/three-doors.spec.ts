import { test, expect } from '@playwright/test'

/**
 * @writes — real saves through the three server doors of 2026-11-29 (public enquiry, Production columns,
 * Fiscal expenses). Runs only on the throwaway copy: `npm run test:e2e:stress -- tests/three-doors.spec.ts`
 * (playwright.config.ts leaves `@writes` out on live).
 */
const stamp = Date.now().toString(36)

test.describe('Three doors @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })

  test('public enquiry: an email the door refuses is not « sent »; a good one is', async ({ page }) => {
    await page.goto('/enquiry', { waitUntil: 'domcontentloaded' })
    const form = page.locator('form')
    await expect(form).toBeVisible({ timeout: 45_000 })
    // Text typed before the page is hydrated is wiped by the first state change: fill until it holds.
    await expect(async () => {
      await form.getByPlaceholder('NOM').fill(`Door test ${stamp}`)
      await form.locator('textarea').fill(`three-doors ${stamp}`)
      await page.waitForTimeout(500)
      await expect(form.getByPlaceholder('NOM')).toHaveValue(`Door test ${stamp}`)
      await expect(form.locator('textarea')).toHaveValue(`three-doors ${stamp}`)
    }).toPass({ timeout: 30_000 })
    // « a@b » passes the browser's own email check, not the door's.
    await form.locator('input[type=email]').fill('door@refused')
    const refused = page.waitForResponse((r) => r.request().method() === 'POST' && (r.request().headers()['next-action'] ?? '') !== '' && (r.request().postData() ?? '').includes('door@refused'))
    await form.locator('button[type=submit]').click()
    await refused
    await expect(form.locator('button[type=submit]')).toBeEnabled({ timeout: 30_000 })
    await expect(page.locator('.success-msg')).toHaveCount(0)
    await expect(form.getByPlaceholder('NOM')).toHaveValue(`Door test ${stamp}`)

    await form.locator('input[type=email]').fill(`door-${stamp}@example.test`)
    await form.locator('button[type=submit]').click()
    await expect(page.locator('.success-msg')).toBeVisible({ timeout: 30_000 })
  })

  test('Production columns: add, delete an empty one, refuse one that holds tasks', async ({ page }) => {
    const dialogs: string[] = []
    page.on('dialog', (d) => { dialogs.push(d.message()); void d.accept() })
    await page.goto('/atelier/production', { waitUntil: 'domcontentloaded' })
    const manage = page.getByTitle('Gérer les colonnes du flux')
    await expect(manage).toBeVisible({ timeout: 45_000 })
    await manage.click()

    const label = `Porte ${stamp}`
    await page.getByPlaceholder('Libellé de la colonne').fill(label)
    await page.getByPlaceholder('Libellé de la colonne').press('Enter')
    const chip = page.locator('div', { has: page.getByTitle('Supprimer la colonne') }).filter({ hasText: label }).last()
    await expect(chip).toBeVisible({ timeout: 30_000 })

    await chip.getByTitle('Supprimer la colonne').click()
    await expect(page.getByText(label, { exact: true })).toHaveCount(0, { timeout: 30_000 })

    // The catalogue column (shown as « Catalogue ») holds tasks on the copy: refused with their number, the column stays.
    const held = page.locator('div', { has: page.getByTitle('Supprimer la colonne') }).filter({ has: page.getByTitle(/champ Catalogué/) }).last()
    await held.getByTitle('Supprimer la colonne').click()
    await expect.poll(() => dialogs.some((m) => /porte encore \d+ tâche/.test(m)), { timeout: 30_000 }).toBe(true)
    await expect(held).toBeVisible()
  })

  test('Fiscal expense: create, change, delete', async ({ page }) => {
    await page.goto('/atelier/fiscal', { waitUntil: 'domcontentloaded' })
    const root = page.getByTestId('atelier-fiscal-root')
    await expect(root).toBeVisible({ timeout: 45_000 })
    await root.getByRole('button', { name: /^Dépenses \(\d+\)$/ }).click()
    await root.getByRole('button', { name: '+ Nouvelle dépense' }).click()

    const label = `Porte ${stamp}`
    const field = (name: string) => root.locator('div', { has: page.locator('.t-label', { hasText: name }) }).last().locator('input')
    await field('Libellé').fill(label)
    await field('Montant TTC').fill('12.50')
    await root.getByRole('button', { name: 'Créer', exact: true }).click()
    const row = root.locator('tr', { hasText: label })
    await expect(row).toBeVisible({ timeout: 30_000 })
    await expect(row).toContainText('12,50')

    await row.click()
    await field('Montant TTC').fill('20')
    await root.getByRole('button', { name: 'Enregistrer', exact: true }).click()
    await expect(row).toContainText('20,00', { timeout: 30_000 })

    await row.click()
    await root.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await root.getByRole('button', { name: 'Oui', exact: true }).click()
    await expect(root.locator('tr', { hasText: label })).toHaveCount(0, { timeout: 30_000 })
  })
})
