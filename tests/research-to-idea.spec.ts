import { test, expect, type Browser, type Page } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — « → Idée » on a Recherche card of the Journal (Pem 30/11: « linking it to an idea is enough »), throwaway copy
 * only. Two ideas and a research note dated today are written straight in the copy's database. Pem (admin) links the
 * note to one idea, changes it to the other (the current one marked), checks the idea's page lists it, then detaches it;
 * the database follows each step (`document.concept_id`). The team member sees the idea chip, never the button. Desk
 * 1440 and phone 375 (44 px rows, nothing sideways). Signs in through /login: run the copy without the runner's auto
 * sign-in (`STRESS_E2E_LOGIN` unset).
 */
const psql = (sql: string): string => {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`)
  return r.stdout.trim()
}
const ADMIN = { email: 'pem.stress@example.test', password: 'stress-admin-2026' }
const TEAM = { email: 'team.stress@example.test', password: 'stress-team-2026' }

async function signIn(browser: Browser, who: typeof ADMIN, viewport: { width: number; height: number }): Promise<Page> {
  const ctx = await browser.newContext({ viewport, isMobile: viewport.width < 768, hasTouch: viewport.width < 768 })
  const page = await ctx.newPage()
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(who.email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(who.password)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await page.waitForURL(/atelier|hub/, { timeout: 60_000 })
  return page
}

test.describe('Research note → idea @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })

  const stamp = `rti${Date.now().toString(36)}`
  let ideaA = ''
  let ideaB = ''
  let doc = ''

  test.beforeAll(() => {
    ;[ideaA, ideaB] = psql(`insert into public.concept (titre) values ('Réfraction ${stamp}'), ('Lumière ${stamp}') returning id;`).split('\n').filter(Boolean)
    doc = psql(
      `insert into public.document (name, kind, source, storage_path, doc_date, doc_date_precision, notes)
       values ('Note recherche ${stamp}', 'recherche', 'file', 'research/${stamp}.md', (now() at time zone 'Europe/Paris')::date, 'day', 'Premières lignes ${stamp}')
       returning id;`,
    )
  })

  test.afterAll(() => {
    if (doc) psql(`delete from public.document where id = '${doc}';`)
    const ideas = [ideaA, ideaB].filter(Boolean).map((id) => `'${id}'`).join(', ')
    if (ideas) psql(`delete from public.concept where id in (${ideas});`)
  })

  const card = (page: Page) => page.getByTestId('journal-research').filter({ hasText: `Note recherche ${stamp}` })
  const conceptOf = () => psql(`select coalesce(concept_id::text, '') from public.document where id = '${doc}';`)

  test('desk, Pem: link, change (current marked), the idea page lists it, detach', async ({ browser }) => {
    test.setTimeout(240_000)
    const page = await signIn(browser, ADMIN, { width: 1440, height: 900 })
    await page.goto('/atelier/journal')
    const c = card(page)
    await expect(c).toBeVisible({ timeout: 45_000 })
    await expect(c.getByTestId('journal-research-idea')).toHaveCount(0)

    await c.getByTestId('journal-research-to-idea-open').click()
    await c.getByTestId('journal-research-to-idea-search').fill(stamp)
    await c.getByTestId(`journal-research-to-idea-pick-${ideaA}`).click()
    await expect(c.getByTestId('journal-research-idea')).toContainText(`Réfraction ${stamp}`)
    await expect(c.getByTestId('journal-research-idea')).toHaveAttribute('href', `/atelier/concepts?concept=${ideaA}`)
    expect(conceptOf()).toBe(ideaA)

    // Reopened: the current idea is marked and cannot be picked again; the other one moves the note.
    await c.getByTestId('journal-research-to-idea-open').click()
    await c.getByTestId('journal-research-to-idea-search').fill(stamp)
    await expect(c.getByTestId(`journal-research-to-idea-pick-${ideaA}`)).toBeDisabled()
    await expect(c.getByTestId(`journal-research-to-idea-pick-${ideaA}`)).toContainText(/actuelle|current/)
    await c.getByTestId(`journal-research-to-idea-pick-${ideaB}`).click()
    await expect(c.getByTestId('journal-research-idea')).toContainText(`Lumière ${stamp}`)
    expect(conceptOf()).toBe(ideaB)

    // The idea's page lists the note among its papers.
    const ideaPage = await page.context().newPage()
    await ideaPage.goto(`/atelier/concepts?concept=${ideaB}`)
    await expect(ideaPage.getByText(`Note recherche ${stamp}`).first()).toBeVisible({ timeout: 45_000 })
    await ideaPage.close()

    // Still on its day in the Journal; « Détacher » unlinks it.
    await c.getByTestId('journal-research-to-idea-open').click()
    await c.getByTestId('journal-research-to-idea-detach').click()
    await expect(c.getByTestId('journal-research-idea')).toHaveCount(0)
    await expect(c).toBeVisible()
    expect(conceptOf()).toBe('')
  })

  test('375, Pem: 44 px rows, nothing sideways; the team member sees the chip, not the button', async ({ browser }) => {
    test.setTimeout(240_000)
    psql(`update public.document set concept_id = '${ideaA}' where id = '${doc}';`)
    const phone = await signIn(browser, ADMIN, { width: 375, height: 812 })
    await phone.goto('/atelier/journal')
    const c = card(phone)
    await expect(c).toBeVisible({ timeout: 45_000 })
    await expect(c.getByTestId('journal-research-idea')).toContainText(`Réfraction ${stamp}`)
    await c.getByTestId('journal-research-to-idea-open').click()
    await c.getByTestId('journal-research-to-idea-search').fill(stamp)
    const row = c.getByTestId(`journal-research-to-idea-pick-${ideaB}`)
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect((await c.getByTestId('journal-research-to-idea-open').boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect((await c.getByTestId('journal-research-idea').boundingBox())!.height).toBeGreaterThanOrEqual(44)
    expect(await phone.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    await c.screenshot({ path: test.info().outputPath('research-idea-375.png') })

    const team = await signIn(browser, TEAM, { width: 375, height: 812 })
    await team.goto('/atelier/journal')
    const tc = card(team)
    await expect(tc).toBeVisible({ timeout: 45_000 })
    await expect(tc.getByTestId('journal-research-idea')).toContainText(`Réfraction ${stamp}`)
    await expect(tc.getByTestId('journal-research-to-idea-open')).toHaveCount(0)
  })
})
