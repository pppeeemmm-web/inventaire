import { test, expect, type Page } from '@playwright/test'

/**
 * @writes — `@name` with no matching card (docs/archive/design/2026-11-28/NameLookup.md, supabase/sql/ai_job_web.sql).
 * The shared picker keeps the text, shows it dotted « recherche en attente », and the record's door queues one
 * lookup for the studio PC; the saved entry shows the dotted chip until Bureau IA decides.
 * Saves for real: runs only on the throwaway copy (`E2E_TARGET=stress`, signed in as the fake team account), never
 * on live (playwright.config.ts leaves `@writes` out there).
 */
const stamp = Date.now().toString(36)
const name = `Zzqx${stamp}`

/** Types into a field once the page is hydrated (text typed before is wiped by the first state change). */
async function typeWhenReady(page: Page, field: ReturnType<Page['locator']>, text: string) {
  await expect(async () => {
    await field.fill('')
    await field.pressSequentially('a')
    await page.waitForTimeout(300)
    await expect(field).toHaveValue('a')
  }).toPass({ timeout: 30_000 })
  await field.fill('')
  await field.pressSequentially(text, { delay: 20 })
}

/** The desk's writing box opens from « + » in the bar pinned at the top of the stream (Kaizen #44). */
async function openComposer(page: Page) {
  const add = page.getByTestId('js-bar-add')
  await expect(add).toBeVisible({ timeout: 60_000 })
  if ((await add.getAttribute('aria-expanded')) !== 'true') await add.click()
  return page.getByTestId('js-composer')
}

test.describe('Name lookup @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })

  test('desk: an @name with no card stays as text, dotted, and the saved entry waits for the PC', async ({ page }) => {
    await page.goto('/atelier/journal', { waitUntil: 'domcontentloaded' })
    const composer = await openComposer(page)
    await expect(composer).toBeVisible({ timeout: 60_000 })
    const field = composer.locator('input, textarea').first()
    await typeWhenReady(page, field, `vu chez @${name}`)
    // While typing: no card matches, « + Personne » is still offered.
    await expect(composer.getByTestId('link-picker-new-person')).toBeVisible({ timeout: 30_000 })
    await field.pressSequentially(' hier', { delay: 20 })
    const chip = composer.getByTestId('link-picker-lookup')
    await expect(chip).toContainText(`@${name}`, { timeout: 30_000 })
    await expect(chip).toContainText('recherche en attente')
    expect(await chip.evaluate((el) => getComputedStyle(el).borderTopStyle)).toBe('dotted')
    // The text itself is kept as typed.
    await expect(field).toHaveValue(`vu chez @${name} hier`)

    await composer.getByRole('button', { name: /^(Ajouter|Add)$/ }).click()
    await expect(field).toHaveValue('', { timeout: 30_000 })
    // The saved entry: its dotted chip (the team member reads the lookup they queued).
    const saved = page.getByTestId('js-lookup').filter({ hasText: name })
    await expect(saved).toBeVisible({ timeout: 45_000 })
    await expect(saved).toContainText('recherche en attente')
  })

  test('desk: an @name that ends the text, saved straight away, is looked up too', async ({ page }) => {
    await page.goto('/atelier/journal', { waitUntil: 'domcontentloaded' })
    const composer = await openComposer(page)
    await expect(composer).toBeVisible({ timeout: 60_000 })
    const field = composer.locator('input, textarea').first()
    await typeWhenReady(page, field, `appel avec @${name}e`)
    // The search answered nothing: the dotted chip already shows while the word is under the caret.
    await expect(composer.getByTestId('link-picker-lookup')).toContainText(`@${name}e`, { timeout: 30_000 })
    await composer.getByRole('button', { name: /^(Ajouter|Add)$/ }).click()
    await expect(field).toHaveValue('', { timeout: 30_000 })
    await expect(page.getByTestId('js-lookup').filter({ hasText: `${name}e` })).toBeVisible({ timeout: 45_000 })
  })

  test('desk: erasing the @name drops its lookup before saving', async ({ page }) => {
    await page.goto('/atelier/journal', { waitUntil: 'domcontentloaded' })
    const composer = await openComposer(page)
    await expect(composer).toBeVisible({ timeout: 60_000 })
    const field = composer.locator('input, textarea').first()
    await typeWhenReady(page, field, `@${name}y `)
    await expect(composer.getByTestId('link-picker-lookup')).toBeVisible({ timeout: 30_000 })
    await field.fill('autre chose')
    await expect(composer.getByTestId('link-picker-lookup')).toHaveCount(0)
  })

  test('phone 375 px: the dotted chip fits, taps stay 44 px, no sideways scroll', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 })
    await page.goto('/hub/today', { waitUntil: 'domcontentloaded' })
    const write = page.getByTestId('phone-bar-write')
    await expect(write).toBeVisible({ timeout: 60_000 })
    await expect(async () => {
      await write.click({ position: { x: 28, y: 8 } })
      await expect(page.getByTestId('day-write-sheet')).toBeVisible({ timeout: 3000 })
    }).toPass({ timeout: 30_000 })
    const body = page.getByTestId('day-write-body')
    await body.click()
    await body.pressSequentially(`vu chez @${name}z `, { delay: 20 })
    const chip = page.getByTestId('day-write-sheet').getByTestId('link-picker-lookup')
    await expect(chip).toBeVisible({ timeout: 30_000 })
    const box = await chip.boundingBox()
    expect(box && box.x >= 0 && box.x + box.width <= 375).toBe(true)
    const remove = chip.getByRole('button')
    const rb = await remove.boundingBox()
    expect(rb && rb.height >= 44 && rb.width >= 44).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    // Saved from the phone: the typed entry on /hub/today shows its dotted chip (lead's flow review 2026-11-30).
    await page.getByTestId('day-write-save').click()
    await expect(page.getByTestId('day-write-sheet')).toHaveCount(0, { timeout: 30_000 })
    await page.reload({ waitUntil: 'domcontentloaded' })
    const saved = page.getByTestId('js-lookup').filter({ hasText: `${name}z` })
    await expect(saved.first()).toBeVisible({ timeout: 60_000 })
    const sb = await saved.first().boundingBox()
    expect(sb && sb.x >= 0 && sb.x + sb.width <= 375).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  })
})
