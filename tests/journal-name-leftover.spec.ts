import { test, expect, type Browser, type Page } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — Kaizen #92 on the throwaway copy only. (a) « + Personne » / « + Référence » from the @ picker queues a name
 * lookup for the NEW card (queue_card_lookup → an `ai_job` web, mode 'card', `card:<id>`), « + Référence » also puts the card
 * in the sphere « Référence »; Bureau IA lists a finished card job with « Ouvrir et vérifier » on that card. (b) A left-over
 * @word at save is ASKED about (« Choisir · Chercher »): nothing is saved until it is answered. Desk 1440 and phone 375.
 * Signs in through /login (the copy server runs without STRESS_E2E_LOGIN).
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

async function openComposer(page: Page) {
  const add = page.getByTestId('js-bar-add')
  await expect(add).toBeVisible({ timeout: 60_000 })
  if ((await add.getAttribute('aria-expanded')) !== 'true') await add.click()
  const composer = page.getByTestId('js-composer')
  await expect(composer).toBeVisible()
  return composer
}

/** Delete past the append-only guards (copy only). */
const wipe = (sql: string) => psql(`begin; set local session_replication_role = replica; ${sql} commit;`)

test.describe('Left-over @words and new cards looked up @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })

  const stamp = Date.now().toString(36)
  const word = `Pradozz${stamp}`
  const created: string[] = []
  const entries: string[] = []

  test.beforeAll(() => {
    expect(psql(`select to_regprocedure('public.queue_card_lookup(integer,text)') is not null;`)).toBe('t')
  })

  test.afterAll(() => {
    wipe(`delete from public.ai_job where kind = 'web' and payload->>'name' like '%${stamp}%';`)
    for (const id of entries) wipe(`delete from public.journal_entry_link where entry_id = ${id}; delete from public.journal_entry where id = ${id};`)
    for (const id of created) wipe(`delete from public.ai_job where target_id = 'card:${id}'; delete from public.contact_tag where contact_id = ${id}; delete from public."Contact" where "ContactID" = ${id};`)
  })

  for (const vp of [{ name: 'desk', width: 1440, height: 900 }, { name: '375', width: 375, height: 812 }]) {
    test(`${vp.name}: a left-over @word is asked about; Chercher lets the save through`, async ({ browser }) => {
      test.setTimeout(240_000)
      const page = await signIn(browser, vp)
      const phone = vp.width < 768
      const body = `vu au @${word}${vp.name} ${stamp}`
      let scope = page.locator('body')
      let save = page.locator('body')
      if (phone) {
        // The phone writes through the hub's « Écrire » sheet (DayWriteSheet).
        await page.goto('/hub')
        await page.getByTestId('phone-bar-write').click({ position: { x: 28, y: 8 } })
        await expect(page.getByTestId('day-write-sheet')).toBeVisible({ timeout: 60_000 })
        scope = page.getByTestId('day-write-sheet')
        await page.getByTestId('day-write-body').fill(body)
        save = page.getByTestId('day-write-save')
      } else {
        await page.goto('/atelier/journal')
        scope = await openComposer(page)
        await scope.locator('input, textarea').first().fill(body)
        save = scope.getByRole('button', { name: 'Ajouter' })
      }
      await save.click()
      const ask = page.getByTestId('link-picker-left')
      await expect(ask).toBeVisible({ timeout: 15_000 })
      expect(psql(`select count(*) from public.journal_entry where body = '${body}';`)).toBe('0')
      const choose = ask.getByTestId('link-picker-left-choose')
      expect((await choose.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      expect((await ask.getByTestId('link-picker-left-search').boundingBox())!.height).toBeGreaterThanOrEqual(44)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      await ask.screenshot({ path: test.info().outputPath(`left-${vp.name}.png`) })
      await ask.getByTestId('link-picker-left-search').click()
      await expect(ask).toHaveCount(0)
      await save.click()
      await expect.poll(() => psql(`select count(*) from public.journal_entry where body = '${body}';`), { timeout: 30_000 }).toBe('1')
      entries.push(psql(`select id from public.journal_entry where body = '${body}';`))
    })
  }

  test('desk: Choisir puts the picker on the word', async ({ browser }) => {
    test.setTimeout(240_000)
    const page = await signIn(browser, { width: 1440, height: 900 })
    await page.goto('/atelier/journal')
    const composer = await openComposer(page)
    const body = `chez @Zzchoix${stamp}`
    await composer.locator('input, textarea').first().fill(body)
    await composer.getByRole('button', { name: 'Ajouter' }).click()
    const ask = page.getByTestId('link-picker-left')
    await expect(ask).toBeVisible({ timeout: 15_000 })
    await ask.getByTestId('link-picker-left-choose').click()
    await expect(page.getByTestId('link-picker-new-person')).toBeVisible({ timeout: 15_000 })
  })

  test('desk: « + Personne » and « + Référence » queue a card lookup; Bureau IA lists the result', async ({ browser }) => {
    test.setTimeout(300_000)
    const page = await signIn(browser, { width: 1440, height: 900 })
    await page.goto('/atelier/journal')
    const composer = await openComposer(page)
    const field = composer.locator('input, textarea').first()

    await field.fill(`@Zznouveau${stamp}`)
    await page.getByTestId('link-picker-new-person').click()
    await expect.poll(() => psql(`select count(*) from public.ai_job where kind='web' and payload->>'mode'='card' and payload->>'name' like '%Zznouveau${stamp}%';`), { timeout: 30_000 }).toBe('1')
    const cardA = psql(`select payload->>'contact_id' from public.ai_job where kind='web' and payload->>'mode'='card' and payload->>'name' like '%Zznouveau${stamp}%';`)
    created.push(cardA)

    await field.fill(`@Zzrefer${stamp}`)
    await page.getByTestId('link-picker-new-reference').click()
    await expect.poll(() => psql(`select count(*) from public.ai_job where kind='web' and payload->>'mode'='card' and payload->>'name' like '%Zzrefer${stamp}%';`), { timeout: 30_000 }).toBe('1')
    const cardB = psql(`select payload->>'contact_id' from public.ai_job where kind='web' and payload->>'mode'='card' and payload->>'name' like '%Zzrefer${stamp}%';`)
    created.push(cardB)
    expect(psql(`select count(*) from public.contact_tag t join public.contact_sphere s on s.id = t.sphere_id where t.contact_id = ${cardB} and s.key = 'reference';`)).toBe('1')

    // The PC's answer (faked): a finished card job with a web address to add.
    const result = JSON.stringify({ mode: 'card', verdict: 'contact', kind: 'other', summary: 'Un musée.', born: null, died: null, query: 'x', sources: [{ url: 'https://example.test/zz', title: 'Zz' }], contact: { institution: `Zzrefer${stamp}`, websites: [{ url: 'https://example.test/zz', label: 'Site' }] } })
    psql(`update public.ai_job set status = 'done', done_at = now(), result = '${result}'::jsonb where target_id = 'card:${cardB}';`)
    const jobB = psql(`select id from public.ai_job where target_id = 'card:${cardB}';`)
    await page.goto('/atelier/ai')
    const open = page.locator(`a[href*="contact=${cardB}"][href*="aiJob=${jobB}"]`)
    await expect(open).toBeVisible({ timeout: 60_000 })
    await expect(open).toContainText(/Ouvrir et vérifier/)
  })
})
