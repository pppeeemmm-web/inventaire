import { execFileSync } from 'node:child_process'
import { test, expect, type Browser, type Page } from '@playwright/test'

/**
 * @writes — the provenance box on the work card (docs/archive/design/2026-11-29/CircaAndProvenance.md §4 + §6, SQL
 * supabase/sql/provenance_step.sql). Runs only on the throwaway copy, with circa_dates.sql and provenance_step.sql
 * applied there: `npm run test:e2e:stress -- tests/provenance-box.spec.ts` (playwright.config.ts leaves `@writes` out on
 * live). The door is admin only: the spec signs in as the copy's fake admin in its own browser context.
 *
 * Scenario: a free work of the copy (Disponible, Pem's, at Pem's, no order) → « + Étape »: c. 1999 · Don · Pem → a new
 * person → the step line reads « c. 1999 · Don », the card says today's owner moved, and the database has the work as
 * Don (11), owner = holder = that person, public, Historique « [c. 1999] Don à … — noté le … ». Then a step whose « De »
 * is not today's owner is refused, its reason shown, nothing written. Then the same box at 375 px: no sideways scroll,
 * taps ≥ 44 px. Last, restoring the version from before the step: warned twice, restored, one Kaizen item filed.
 */
const stamp = Date.now().toString(36)
const ADMIN = { email: 'pem.stress@example.test', password: 'stress-admin-2026' }

/** SQL on the throwaway copy only (its Docker database): fixtures and checks the screen cannot make. */
function copySql(sql: string): string {
  return execFileSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], {
    input: sql,
    encoding: 'utf8',
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  }).trim()
}

async function adminPage(browser: Browser, baseURL: string | undefined, phone = false): Promise<Page> {
  const ctx = await browser.newContext(
    phone ? { baseURL, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } : { baseURL, viewport: { width: 1440, height: 900 } },
  )
  // « Signed out » turns the copy's auto-login off for this context, so the admin can sign in.
  const host = new URL(baseURL ?? 'http://127.0.0.1:3077').hostname
  await ctx.addCookies([{ name: 'pem_signed_out', value: '1', domain: host, path: '/' }])
  const page = await ctx.newPage()
  await page.goto('/login?next=/atelier', { waitUntil: 'networkidle' })
  await expect(async () => {
    await page.getByTestId('login-email').fill(ADMIN.email)
    await page.getByTestId('login-password').fill(ADMIN.password)
    await page.waitForTimeout(500)
    await expect(page.getByTestId('login-email')).toHaveValue(ADMIN.email)
  }).toPass({ timeout: 30_000 })
  await page.getByTestId('login-email-submit').click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 })
  return page
}

/** Opens the work card, open view, « Objet » unfolded, and returns the provenance part. */
async function openProvenance(page: Page, work: number) {
  await page.goto(`/atelier/inventory?work=${work}`, { waitUntil: 'domcontentloaded' })
  const openView = page.getByTestId('work-card-view-open')
  await expect(openView).toBeVisible({ timeout: 90_000 })
  if ((await openView.getAttribute('aria-pressed')) !== 'true') await openView.click()
  const part = page.getByTestId('work-card-provenance')
  // « Objet » folds: a click before hydration is lost, so click until it says it is open.
  const toggle = page.getByTestId('work-card-object').locator('> button')
  await expect(async () => {
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true', { timeout: 3_000 })
  }).toPass({ timeout: 45_000 })
  await expect(part).toBeVisible({ timeout: 30_000 })
  return part
}

/** Types `@name` in a person box and picks the person from the shared picker. */
async function pickPerson(page: Page, testId: string, name: string) {
  const box = page.getByTestId(testId)
  await box.fill('')
  await box.pressSequentially(`@${name}`, { delay: 30 })
  const row = page.getByTestId('link-picker-row').filter({ hasText: name }).first()
  await expect(row).toBeVisible({ timeout: 30_000 })
  await row.click()
}

test.describe('Provenance box @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })

  let work = 0
  let personA = 0
  const nameA = `Provtest${stamp}`
  const nameB = `Autretest${stamp}`

  test.beforeAll(() => {
    work = Number(copySql(`select o."OeuvreID" from public."Oeuvres" o
      where o."statusId" = 2 and o."ContactID" = 13 and coalesce(o."LocalisationID", 13) = 13 and o.deleted_at is null
        and o.fate is null and o.edition_kind is null
        and not exists (select 1 from public.work_order_work l where l.oeuvre_id = o."OeuvreID")
        and not exists (select 1 from public.moment_work mw join public.moment m on m.id = mw.moment_id
                         where mw.oeuvre_id = o."OeuvreID" and m.kind like 'provenance%')
      order by o."OeuvreID" desc limit 1;`))
    expect(work).toBeGreaterThan(0)
    personA = Number(copySql(`insert into public."Contact" ("Prénom", "Nom") values ('${nameA}', 'Maroselli') returning "ContactID";`))
    copySql(`insert into public."Contact" ("Prénom", "Nom") values ('${nameB}', 'Maroselli');`)
    expect(personA).toBeGreaterThan(0)
  })

  test('desk: c. 1999 · Don · Pem → a person moves the work, dated by the step', async ({ browser, baseURL }) => {
    const page = await adminPage(browser, baseURL)
    const part = await openProvenance(page, work)
    await expect(part).toContainText(/Aucune étape notée|No step recorded/)
    await page.getByTestId('provenance-add').click()
    await page.getByTestId('provenance-when').fill('c. 1999')
    await expect(page.getByTestId('provenance-when-circa')).toHaveAttribute('aria-pressed', 'true')
    await page.getByTestId('provenance-kind-don').click()
    // « De » starts on today's owner (Pem).
    await expect(page.getByTestId('provenance-from')).not.toHaveValue('')
    await pickPerson(page, 'provenance-to', nameA)
    // The note links like every text (principle 13): `@` picks a person, kept as a real link (role « cité »).
    await page.getByTestId('provenance-note').fill(`e2e ${stamp} vu par `)
    await page.getByTestId('provenance-note').pressSequentially(`@${nameB}`, { delay: 30 })
    const noteRow = page.getByTestId('link-picker-row').filter({ hasText: nameB }).first()
    await expect(noteRow).toBeVisible({ timeout: 30_000 })
    await noteRow.click()
    await page.getByTestId('provenance-save').click()
    await expect(page.getByTestId('provenance-done')).toContainText(/mis à jour|updated/, { timeout: 30_000 })
    const line = page.getByTestId('provenance-step').filter({ hasText: 'c. 1999' })
    await expect(line).toBeVisible({ timeout: 30_000 })
    await expect(line).toContainText(/Don|Gift/)
    await expect(line).toContainText(nameA)
    await expect(line).toContainText(/pas d’acte|no deed/)
    await expect(line).toContainText(/noté le|recorded/)

    const row = copySql(`select "statusId" || '|' || "ContactID" || '|' || "LocalisationID" || '|' || is_public || '|' || coalesce("Historique", '')
      from public."Oeuvres" where "OeuvreID" = ${work};`)
    const [status, owner, holder, pub, hist] = row.split('|')
    expect(status).toBe('11')
    expect(Number(owner)).toBe(personA)
    expect(Number(holder)).toBe(personA)
    expect(pub).toBe('true')
    expect(hist).toMatch(/\[c\. 1999\] Don à .*Maroselli — noté le \d{4}\/\d{2}\/\d{2}/)
    const cited = copySql(`select count(*) from public.moment_person mp join public.moment_work mw on mw.moment_id = mp.moment_id
      join public."Contact" c on c."ContactID" = mp.contact_id
      where mw.oeuvre_id = ${work} and mw.role is null and mp.role = 'cité' and c."Prénom" = '${nameB}';`)
    expect(cited).toBe('1')
    await page.context().close()
  })

  test('desk: « De » that is not today\'s owner is refused with its reason, nothing written', async ({ browser, baseURL }) => {
    const before = copySql(`select count(*) from public.moment_work where oeuvre_id = ${work};`)
    const page = await adminPage(browser, baseURL)
    await openProvenance(page, work)
    await page.getByTestId('provenance-add').click()
    await page.getByTestId('provenance-when').fill('2013')
    await page.getByTestId('provenance-kind-succession').click()
    await pickPerson(page, 'provenance-from', nameB)
    await pickPerson(page, 'provenance-to', nameA)
    // B → A while A owns it: B is not today's owner.
    await page.getByTestId('provenance-save').click()
    const refusal = page.getByTestId('provenance-refusal')
    await expect(refusal).toBeVisible({ timeout: 30_000 })
    await expect(refusal).toContainText(nameA)
    expect(copySql(`select count(*) from public.moment_work where oeuvre_id = ${work};`)).toBe(before)
    await page.context().close()
  })

  test('phone 375 px: the box fits, taps ≥ 44 px', async ({ browser, baseURL }) => {
    const page = await adminPage(browser, baseURL, true)
    const part = await openProvenance(page, work)
    await expect(part.getByTestId('provenance-step').first()).toBeVisible({ timeout: 30_000 })
    const add = page.getByTestId('provenance-add')
    await add.scrollIntoViewIfNeeded()
    expect((await add.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await add.click()
    for (const id of ['provenance-when', 'provenance-kind-don', 'provenance-from', 'provenance-to', 'provenance-note', 'provenance-paper', 'provenance-save']) {
      const b = await page.getByTestId(id).boundingBox()
      expect(b, id).toBeTruthy()
      expect(b!.height, id).toBeGreaterThanOrEqual(44)
      expect(b!.x + b!.width, id).toBeLessThanOrEqual(375)
    }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(overflow).toBeLessThanOrEqual(0)
    await page.context().close()
  })

  test('restoring a version from before a step: warned, done, filed in Kaizen', async ({ browser, baseURL }) => {
    const page = await adminPage(browser, baseURL)
    const dialogs: string[] = []
    page.on('dialog', (d) => { dialogs.push(d.message()); void d.accept() })
    await openProvenance(page, work)
    await page.getByRole('button', { name: /Historique des données/ }).click()
    // Newest first: the newest version is the work just before the step moved it.
    await page.getByRole('button', { name: 'Restaurer', exact: true }).first().click()
    await expect.poll(() => dialogs.some((m) => /étape\(s\) de Provenance/.test(m)), { timeout: 30_000 }).toBe(true)
    await expect.poll(() => dialogs.some((m) => /point Kaizen \(Business\) a été ouvert/.test(m)), { timeout: 30_000 }).toBe(true)
    expect(copySql(`select "ContactID" from public."Oeuvres" where "OeuvreID" = ${work};`)).toBe('13')
    expect(copySql(`select count(*) from public.kaizen_item where section = 'business' and ${work} = any(work_ids) and title like '%provenance%';`)).toBe('1')
    await page.context().close()
  })

  test('« Supprimer »: refused once the work changed since; a fresh mistake goes, the work comes back', async ({ browser, baseURL }) => {
    const page = await adminPage(browser, baseURL)
    const dialogs: string[] = []
    page.on('dialog', (d) => { dialogs.push(d.message()); void d.accept() })
    // The work above was restored after its step: deleting the step would not put it back — refused.
    let part = await openProvenance(page, work)
    await part.getByTestId('provenance-step-delete').first().click()
    await expect(page.getByTestId('provenance-done')).toContainText(/l’œuvre a changé depuis|the work changed since/, { timeout: 30_000 })
    expect(dialogs.some((m) => /Cela ne s’annule pas|cannot be undone/.test(m))).toBe(true)

    // A fresh mistake on another free work (written through the door as the copy's admin), then deleted on screen.
    const other = Number(copySql(`select o."OeuvreID" from public."Oeuvres" o
      where o."statusId" = 2 and o."ContactID" = 13 and coalesce(o."LocalisationID", 13) = 13 and o.deleted_at is null
        and o.fate is null and o.edition_kind is null and o."OeuvreID" <> ${work}
        and not exists (select 1 from public.work_order_work l where l.oeuvre_id = o."OeuvreID")
        and not exists (select 1 from public.moment_work mw where mw.oeuvre_id = o."OeuvreID")
      order by o."OeuvreID" desc limit 1;`))
    const admin = copySql(`select auth_user_id from public."Contact" where is_admin and auth_user_id is not null limit 1;`)
    copySql(`select set_config('request.jwt.claims', '{"sub":"${admin}","role":"authenticated"}', false); set role authenticated;
      select public.save_provenance_step(jsonb_build_object('work', ${other}, 'kind', 'don', 'happened_on', '2001-01-01',
        'precision', 'year', 'from', 13, 'to', ${personA}));`)
    expect(copySql(`select "statusId" from public."Oeuvres" where "OeuvreID" = ${other};`)).toBe('11')
    part = await openProvenance(page, other)
    await part.getByTestId('provenance-step-delete').first().click()
    await expect(page.getByTestId('provenance-done')).toContainText(/revenue comme avant|back to how it was/, { timeout: 30_000 })
    await expect(part.getByTestId('provenance-step')).toHaveCount(0)
    expect(copySql(`select "ContactID" || '|' || "LocalisationID" from public."Oeuvres" where "OeuvreID" = ${other};`)).toBe('13|13')
    await page.context().close()
  })

  test('your own loan still running: the step opens it in Commandes from its date, with a planned return', async ({ browser, baseURL }) => {
    const page = await adminPage(browser, baseURL)
    const loanWork = Number(copySql(`select o."OeuvreID" from public."Oeuvres" o
      where o."statusId" = 2 and o."ContactID" = 13 and coalesce(o."LocalisationID", 13) = 13 and o.deleted_at is null
        and o.fate is null and o.edition_kind is null
        and not exists (select 1 from public.work_order_work l where l.oeuvre_id = o."OeuvreID")
        and not exists (select 1 from public.moment_work mw where mw.oeuvre_id = o."OeuvreID")
      order by o."OeuvreID" desc limit 1;`))
    const part = await openProvenance(page, loanWork)
    await page.getByTestId('provenance-add').click()
    await page.getByTestId('provenance-when').fill('c. 2015')
    await page.getByTestId('provenance-kind-pret').click()
    await pickPerson(page, 'provenance-to', nameA)
    // A planned return is offered (one year ahead), as the reminder; the date stays as offered.
    await expect(page.getByTestId('provenance-until')).not.toHaveValue('')
    await page.getByTestId('provenance-save').click()
    await expect(page.getByTestId('provenance-done')).toContainText(/P-R-\d{3}/, { timeout: 30_000 })
    await expect(part.getByTestId('provenance-step').filter({ hasText: 'c. 2015' })).toBeVisible()
    const row = copySql(`select w."statusId" || '|' || w."ContactID" || '|' || w."LocalisationID" || '|' || o.status || '|' || o.start_date || '|' || (o.end_date is not null)
      from public."Oeuvres" w join public.work_order_work l on l.oeuvre_id = w."OeuvreID" join public.work_order o on o.id = l.order_id
      where w."OeuvreID" = ${loanWork} and o.reconstituted;`)
    expect(row).toBe(`8|13|${personA}|out|2015-01-01|true`)
    await page.context().close()
  })
})
