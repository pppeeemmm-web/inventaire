import { test, expect, type Browser, type Page } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — « Choisir · Chercher » (Kaizen #92 b) in the two idea fields that carry `#` / `@`: the « Planter une idée »
 * sheet (first lines) and the Laboratoire trial sheet (an Essai). A left-over @word at save is ASKED about; nothing is
 * saved until it is answered; looking it up then saves. Throwaway copy only. Phone 375 and 360, desk 1440.
 */
const psql = (sql: string): string => {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`)
  return r.stdout.trim()
}
const ADMIN = { email: 'pem.stress@example.test', password: 'stress-admin-2026' }

async function signIn(browser: Browser, viewport: { width: number; height: number }): Promise<Page> {
  const ctx = await browser.newContext({ viewport, isMobile: viewport.width < 768, hasTouch: viewport.width < 768 })
  const page = await ctx.newPage()
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(ADMIN.email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(ADMIN.password)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await page.waitForURL(/atelier|hub/, { timeout: 60_000 })
  return page
}

async function checkAsk(page: Page, name: string) {
  const ask = page.getByTestId('link-picker-left')
  await expect(ask).toBeVisible({ timeout: 15_000 })
  expect((await ask.getByTestId('link-picker-left-choose').boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect((await ask.getByTestId('link-picker-left-search').boundingBox())!.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  await ask.screenshot({ path: test.info().outputPath(`ask-${name}.png`) })
  return ask
}

for (const vp of [{ name: 'desk', width: 1440, height: 900 }, { name: 'phone375', width: 375, height: 812 }, { name: 'phone360', width: 360, height: 780 }]) {
  test(`@writes planting an idea / a trial asks « Choisir · Chercher » before saving — ${vp.name}`, async ({ browser }) => {
    test.setTimeout(240_000)
    const stamp = `${Date.now()}`
    const title = `Test Zzplant ${stamp}`
    const page = await signIn(browser, vp)

    // ── Planter une idée ────────────────────────────────────────────────────────────────────
    await page.goto('/atelier/concepts')
    await page.getByTestId('idea-plant-open').first().click()
    const sheet = page.getByTestId('idea-plant-sheet')
    await expect(sheet).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('idea-plant-title').fill(title)
    await sheet.locator('textarea').fill(`chez @Zzchoix${stamp} test`)
    await page.getByTestId('idea-plant-go').click()
    const ask = await checkAsk(page, `plant-${vp.name}`)
    expect(psql(`select count(*) from public.concept where titre = '${title}';`)).toBe('0')
    await ask.getByTestId('link-picker-left-search').click()
    await expect(ask).toHaveCount(0)
    await page.getByTestId('idea-plant-go').click()
    await expect.poll(() => psql(`select count(*) from public.concept where titre = '${title}';`), { timeout: 30_000 }).toBe('1')

    // ── Essai (Laboratoire) ─────────────────────────────────────────────────────────────────
    const id = psql(`update public.concept set lab_role = 'recette' where titre = '${title}' returning id;`).split('\n')[0]
    await page.goto(`/atelier/concepts?concept=${id}`)
    await page.getByTestId('lab-trial').click()
    const trial = page.getByTestId('lab-trial-sheet')
    await expect(trial).toBeVisible({ timeout: 60_000 })
    const body = `Essai Zzessai${stamp} chez @Zzchoix${stamp}b`
    await trial.locator('textarea').fill(body)
    await trial.getByRole('button', { name: 'Enregistrer' }).click()
    const ask2 = await checkAsk(page, `trial-${vp.name}`)
    expect(psql(`select count(*) from public.journal_entry where body = '${body}';`)).toBe('0')
    await ask2.getByTestId('link-picker-left-search').click()
    await expect(ask2).toHaveCount(0)
    await trial.getByRole('button', { name: 'Enregistrer' }).click()
    await expect.poll(() => psql(`select count(*) from public.journal_entry where body = '${body}';`), { timeout: 30_000 }).toBe('1')

    // ── Écrire dans l'idée (composer of the idea page) ──────────────────────────────────────
    await page.goto(`/atelier/concepts?concept=${id}`)
    const note = `Note Zznote${stamp} chez @Zzchoix${stamp}c`
    await page.getByTestId('idea-composer').fill(note)
    await page.getByTestId('idea-write').click()
    const ask3 = await checkAsk(page, `write-${vp.name}`)
    expect(psql(`select count(*) from public.journal_entry where body = '${note}';`)).toBe('0')
    await ask3.getByTestId('link-picker-left-search').click()
    await expect(ask3).toHaveCount(0)
    await page.getByTestId('idea-write').click()
    await expect.poll(() => psql(`select count(*) from public.journal_entry where body = '${note}';`), { timeout: 30_000 }).toBe('1')
  })
}
