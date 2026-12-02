import { test, expect, type Browser, type Page } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — an idea's glimpse (Kaizen #68, Pem 30/11: « show me what this idea is about, because sometimes the title is
 * obscure… roughly the same as the works »), throwaway copy only. Two ideas (one with a description and a work, one with
 * notes only) and a line of today — linked to the first, with a ✦ guess for the second — are written straight in the
 * copy's database. As Pem: the idea chip shows a card on hover (desk) / hold (phone) with the cover and the glimpse; the
 * ✦ guess says what its idea is about; the side panel's Suggestions / Idées carry it; the `#` picker's idea rows too.
 * Signs in through /login: run the copy without the runner's auto sign-in (`STRESS_E2E_LOGIN` unset).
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

test.describe('Idea glimpse @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })

  const stamp = `igl${Date.now().toString(36)}`
  let ideaA = ''
  let ideaB = ''
  let entry = ''
  let guess = ''

  test.beforeAll(() => {
    // Triggers off for these rows only: the copy's graph table (`nodes`) lost its unique index (30/11), so the graph
    // triggers' ON CONFLICT fails there; the glimpse does not read the graph.
    const out = psql(`begin; set local session_replication_role = replica;
      insert into public.concept (titre, description, oeuvre_id) values ('Testament ${stamp}', E'## Lexique de **Strong**\\nséries grecques', 1) returning 'A:' || id;
      insert into public.concept (titre, notes) values ('Pierres ${stamp}', 'Le grand livre des pierres et de leur lumière') returning 'B:' || id;
      insert into public.journal_entry (kind, body, event_on) values ('note', 'Lecture ${stamp}', (now() at time zone 'Europe/Paris')::date) returning 'E:' || id;
      commit;`).split('\n')
    const pick = (k: string) => (out.find((l) => l.startsWith(`${k}:`)) ?? '').slice(2)
    ideaA = pick('A')
    ideaB = pick('B')
    entry = pick('E')
    guess = psql(`begin; set local session_replication_role = replica;
      insert into public.journal_entry_link (entry_id, concept_id, relation, proposed_by, validated_at) values (${entry}, '${ideaA}', 'about', 'pem', now());
      insert into public.journal_entry_link (entry_id, concept_id, relation, proposed_by) values (${entry}, '${ideaB}', 'about', 'ai') returning 'G:' || id;
      commit;`).split('\n').find((l) => l.startsWith('G:'))?.slice(2) ?? ''
    expect([ideaA, ideaB, entry, guess].every(Boolean)).toBe(true)
  })

  test.afterAll(() => {
    if (entry) psql(`begin; set local session_replication_role = replica; delete from public.journal_entry_link where entry_id = ${entry}; delete from public.journal_entry where id = ${entry}; commit;`)
    const ideas = [ideaA, ideaB].filter(Boolean).map((id) => `'${id}'`).join(', ')
    if (ideas) psql(`begin; set local session_replication_role = replica; delete from public.concept where id in (${ideas}); commit;`)
  })

  test('desk: chip card on hover, the guess, the side panel, the # picker', async ({ browser }) => {
    test.setTimeout(240_000)
    const page = await signIn(browser, { width: 1440, height: 900 })
    await page.goto('/atelier/journal')
    const card = page.getByTestId(`js-entry-${entry}`)
    await expect(card).toBeVisible({ timeout: 45_000 })

    // The chip: hover shows the cover and the glimpse (Markdown dropped).
    const chip = card.getByTestId(`js-idea-${ideaA}`)
    await expect(chip).toContainText(`Testament ${stamp}`)
    await chip.hover()
    const glimpse = page.getByTestId('idea-glimpse-card')
    await expect(glimpse).toBeVisible({ timeout: 5_000 })
    await expect(glimpse.getByTestId('idea-glimpse-text')).toHaveText('Lexique de Strong')
    await expect(glimpse.locator('img')).toHaveCount(1)
    await page.mouse.move(5, 5)
    await expect(glimpse).toHaveCount(0)

    // The ✦ guess says what its idea is about (its notes: no description).
    await expect(card.getByTestId(`js-proposal-${guess}`)).toContainText(`Pierres ${stamp}`)
    await expect(card.getByTestId(`js-accept-glimpse-${guess}`)).toHaveText('Le grand livre des pierres et de leur lumière')

    // The side panel: the card selected, its ideas and suggestions with their glimpse.
    await card.getByText(`Lecture ${stamp}`).click()
    await expect(page.getByTestId(`js-rail-idea-${ideaA}`)).toContainText('Lexique de Strong')
    await expect(page.getByTestId(`js-rail-glimpse-${guess}`)).toHaveText('Le grand livre des pierres et de leur lumière')

    // The # picker's idea rows.
    const add = page.getByTestId('js-bar-add')
    if ((await add.getAttribute('aria-expanded')) !== 'true') await add.click()
    const field = page.getByTestId('js-composer').locator('input, textarea').first()
    await field.click()
    // A `#` word has no space (LinkPicker tokenAt): the stamp alone finds the test idea and nothing else.
    await field.pressSequentially(`#${stamp}`, { delay: 20 })
    const row = page.getByTestId('link-picker').getByTestId('link-picker-row').filter({ hasText: `Testament ${stamp}` })
    await expect(row).toBeVisible({ timeout: 30_000 })
    await expect(row.getByTestId('link-picker-idea-glimpse')).toContainText('Lexique de Strong')
    await field.fill('')
  })

  test('375: the chip card on hold, the guess glimpse, nothing sideways', async ({ browser }) => {
    test.setTimeout(240_000)
    const page = await signIn(browser, { width: 375, height: 812 })
    await page.goto('/atelier/journal')
    const card = page.getByTestId(`js-entry-${entry}`)
    await expect(card).toBeVisible({ timeout: 45_000 })
    await expect(card.getByTestId(`js-accept-glimpse-${guess}`)).toBeVisible()
    const chip = card.getByTestId(`js-idea-${ideaA}`)
    await chip.scrollIntoViewIfNeeded()
    await chip.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, button: 0 })
    await expect(page.getByTestId('idea-glimpse-card')).toBeVisible({ timeout: 5_000 })
    await expect(page.getByTestId('idea-glimpse-text')).toHaveText('Lexique de Strong')
    await chip.dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true, button: 0 })
    await page.screenshot({ path: test.info().outputPath('idea-glimpse-375.png') })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })
})
