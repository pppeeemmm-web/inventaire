import { test, expect, type Browser, type Page } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — a person the PC found by name (Kaizen #69, supabase/sql/journal_name_links.sql — applied on the copy),
 * throwaway copy only. A card and a line of today naming « Monsieur Zquandizz » are written straight in the copy's
 * database, and the name pass runs there. As Pem: the ✦ pill reads « Relier à @… », the side panel lists it, ✓ makes
 * the person's chip. As the team member: no ✦, and the stream's payload holds no proposal at all (the read gives the team
 * none). Desk 1440 and phone 375. Signs in through /login: the copy server runs without `STRESS_E2E_LOGIN`.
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

test.describe('Names in a line, proposed as links @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })

  const stamp = `nm${Date.now().toString(36)}`
  const family = `Zquandiz${stamp}`.slice(0, 20)
  let card = ''
  let entry = ''
  let link = ''

  test.beforeAll(() => {
    expect(psql(`select to_regprocedure('public.journal_propose_name_links(integer,boolean,date,bigint[])') is not null;`)).toBe('t')
    card = psql(`insert into public."Contact" ("Prénom", "Nom") values ('Gérald', '${family}') returning "ContactID";`)
    entry = psql(`insert into public.journal_entry (kind, body) values ('note', 'Lettre à Monsieur ${family}, pour le portrait ${stamp}.') returning id;`)
    // Only this line is read: everything else unread is set read first (copy only).
    psql(`update public.journal_entry set ai_names_at = now() where ai_names_at is null and id <> ${entry};`)
    const r = psql(`select (public.journal_propose_name_links(50))->>'contacts';`)
    expect(Number(r)).toBeGreaterThanOrEqual(1)
    link = psql(`select id from public.journal_entry_link where entry_id = ${entry} and contact_id = ${card} and proposed_by = 'ai' and validated_at is null;`)
    expect(link).not.toBe('')
  })

  test.afterAll(() => {
    if (entry) psql(`begin; set local session_replication_role = replica; delete from public.journal_entry_link where entry_id = ${entry}; delete from public.journal_entry where id = ${entry}; commit;`)
    if (card) psql(`begin; set local session_replication_role = replica; delete from public."Contact" where "ContactID" = ${card}; commit;`)
  })

  test('team member, 375: no ✦ and no proposal in the stream payload', async ({ browser }) => {
    test.setTimeout(180_000)
    const page = await signIn(browser, TEAM, { width: 375, height: 812 })
    await page.goto('/atelier/journal')
    await expect(page.getByTestId(`js-entry-${entry}`)).toBeVisible({ timeout: 45_000 })
    await expect(page.getByTestId(`js-proposal-${link}`)).toHaveCount(0)
    const res = await page.request.get('/api/journal/stream?days=3')
    expect(res.ok()).toBe(true)
    const body = await res.text()
    expect(body).not.toContain(`"linkId":${link}`)
    expect(body).not.toMatch(/"proposals":\[\{/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })

  test('Pem, desk: « Relier à @… », the side panel, a rating of 4 makes the person chip', async ({ browser }) => {
    test.setTimeout(180_000)
    const page = await signIn(browser, ADMIN, { width: 1440, height: 900 })
    await page.goto('/atelier/journal')
    const line = page.getByTestId(`js-entry-${entry}`)
    await expect(line).toBeVisible({ timeout: 45_000 })
    const pill = line.getByTestId(`js-proposal-${link}`)
    await expect(pill).toContainText('@')
    await expect(pill).toContainText(new RegExp(family, 'i'))
    await line.getByText(`pour le portrait ${stamp}`).click()
    await expect(page.getByTestId(`js-rail-suggestion-${link}`)).toContainText(new RegExp(family, 'i'))
    await line.getByTestId(`js-rate-${link}-4`).click()
    await expect(line.getByTestId(`js-person-${card}`)).toBeVisible({ timeout: 20_000 })
    expect(psql(`select validated_at is not null and rating = 4 from public.journal_entry_link where id = ${link};`)).toBe('t')
  })

  test('Pem, 375: the pill fits, nothing sideways', async ({ browser }) => {
    test.setTimeout(180_000)
    // A second proposal for the phone check (the first was ticked).
    const second = psql(`insert into public."Contact" ("Prénom", "Nom") values ('Lise', 'Fullnamez${stamp}') returning "ContactID";`)
    try {
      const l2 = psql(`insert into public.journal_entry_link (entry_id, contact_id, relation, proposed_by) values (${entry}, ${second}, 'about', 'ai') returning id;`)
      const page = await signIn(browser, ADMIN, { width: 375, height: 812 })
      await page.goto('/atelier/journal')
      const pill = page.getByTestId(`js-proposal-${l2}`)
      await expect(pill).toBeVisible({ timeout: 45_000 })
      expect((await pill.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      await page.getByTestId(`js-entry-${entry}`).screenshot({ path: test.info().outputPath('name-pill-375.png') })
    } finally {
      psql(`begin; set local session_replication_role = replica; delete from public.journal_entry_link where contact_id = ${second}; delete from public."Contact" where "ContactID" = ${second}; commit;`)
    }
  })
})
