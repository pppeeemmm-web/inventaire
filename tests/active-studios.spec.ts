import { execFileSync } from 'node:child_process'
import { test, expect, type Browser, type Page } from '@playwright/test'

/**
 * @writes — active studios (docs/archive/design/2026-11-29/ActiveStudios.md, SQL supabase/sql/active_studios.sql). The copy's
 * app signs in as the fake team account; Pem's side signs in as the fake admin in a second context, at phone width.
 * Runs only on the throwaway copy: `npm run test:e2e:stress -- tests/active-studios.spec.ts`.
 *
 * Scenario: Pem opens his card › Adresses › « En faire un atelier » on a residency address → dates + « Commencer une
 * période ici » → the studio and its period exist; Équipement lists it among the active studios; Pem dates an old
 * studio 2009–2014 → it folds under « Anciens ateliers ». The team sees no « Dates », and the doors refuse it.
 */
const stamp = Date.now().toString(36)
const ADMIN = { email: 'pem.stress@example.test', password: 'stress-admin-2026' }
const PEM_CONTACT = 13

function copySql(sql: string, as: string | null = null): string {
  const who = as ? `select set_config('request.jwt.claims', '{"sub":"${as}","role":"authenticated"}', false); set role authenticated;\n` : ''
  return execFileSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], {
    input: `${who}${sql}`,
    encoding: 'utf8',
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  }).trim()
}

const iso = (d: Date) => d.toISOString().slice(0, 10)
const shift = (days: number) => iso(new Date(Date.now() + days * 86_400_000))

async function adminPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })
  const host = new URL(baseURL ?? 'http://127.0.0.1:3077').hostname
  await ctx.addCookies([{ name: 'pem_signed_out', value: '1', domain: host, path: '/' }])
  const page = await ctx.newPage()
  await page.goto('/login?next=/atelier/contacts', { waitUntil: 'networkidle' })
  await expect(async () => {
    await page.getByTestId('login-email').fill(ADMIN.email)
    await page.getByTestId('login-password').fill(ADMIN.password)
    await page.waitForTimeout(500)
    await expect(page.getByTestId('login-email')).toHaveValue(ADMIN.email)
  }).toPass({ timeout: 30_000 })
  await page.getByTestId('login-email-submit').click()
  await page.waitForURL((u) => u.pathname.startsWith('/atelier'), { timeout: 60_000 })
  return page
}

async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
}

test.describe('Active studios @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })

  let TEAM_UID = ''
  let addressId = 0
  let oldStudioId = 0
  const label = `Résidence ${stamp}`

  test.beforeAll(() => {
    // The fake team login's id changes with each reseed: read it from the copy.
    TEAM_UID = copySql(`select id from auth.users where email = 'team.stress@example.test';`)
    expect(TEAM_UID).toMatch(/^[0-9a-f-]{36}$/)
    // A residency address on Pem's card, and an old studio with no dates (as Tooreeney today). Postgres = no auth.uid().
    addressId = Number(copySql(`insert into public.place (name, kind, town, country, address) values ('${label}', 'address', 'Arles', 'France', '1 rue du Test') returning id;`))
    copySql(`insert into public.contact_place (contact_id, place_id, role, label, position) values (${PEM_CONTACT}, ${addressId}, 'work', '${label}', 90);`)
    oldStudioId = Number(copySql(`insert into public.place (name, kind, town, country) values ('Ancien ${stamp}', 'studio', 'Whitegate', 'Ireland') returning id;`))
    expect(addressId).toBeGreaterThan(0)
    expect(oldStudioId).toBeGreaterThan(0)
  })

  test('team: no « Dates », and both doors refuse', async ({ page }) => {
    await page.goto(`/atelier/p/${oldStudioId}`, { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('equipment-code')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('equipment-dates')).toHaveCount(0)
    expect(copySql(`select public.make_studio(${addressId}, 'X')->>'refused';`, TEAM_UID)).toContain('forbidden')
    expect(copySql(`select public.set_place_active(${oldStudioId}, '2009-01-01', null)->>'refused';`, TEAM_UID)).toContain('forbidden')
    expect(() => copySql(`update public.place set valid_to = '2014-12-31' where id = ${oldStudioId};`, TEAM_UID)).toThrow(/place_dates_admin_only/)
  })

  test('Pem: an address becomes a studio, with its period; an old studio folds away', async ({ browser, baseURL }) => {
    test.setTimeout(300_000)
    const pem = await adminPage(browser, baseURL)
    const from = shift(-30)
    const until = shift(150)

    await pem.goto(`/atelier/contacts?contact=${PEM_CONTACT}`, { waitUntil: 'networkidle' })
    await pem.getByTestId('person-edit').first().click()
    await pem.getByTestId('contact-editor-tab-addresses').click()
    const row = pem.locator(`[data-testid="address-studio"][data-address-id="${addressId}"]`)
    await row.getByTestId('address-make-studio').click()
    const sheet = pem.getByTestId('address-studio-sheet')
    await expect(sheet).toBeVisible()
    await expect(pem.getByTestId('address-studio-name')).toHaveValue(/Arles/)
    await pem.getByTestId('address-studio-from').fill(from)
    await pem.getByTestId('address-studio-until').fill(until)
    await expect(pem.getByTestId('address-studio-period')).toBeChecked()
    await expect(pem.getByTestId('address-studio-period-name')).toHaveValue(new RegExp(`Arles.*${from.slice(0, 4)}|${from.slice(0, 4)}.*Arles`))
    await noSideScroll(pem)
    await pem.screenshot({ path: 'test-results/active-studios-sheet.png' })
    await pem.getByTestId('address-studio-create').click()
    await expect(row).toContainText('Arles', { timeout: 30_000 })
    await expect(row.getByTestId('address-make-studio')).toHaveCount(0)

    // The database: one studio inside the address, its dates, its period.
    const s = copySql(`select id || '|' || kind || '|' || valid_from || '|' || valid_to || '|' || town from public.place where parent_id = ${addressId} and kind = 'studio';`)
    const [studioId, kind, vf, vt, town] = s.split('|')
    expect([kind, vf, vt, town]).toEqual(['studio', from, until, 'Arles'])
    expect(copySql(`select count(*) from public.work_period where default_place_id = ${studioId} and start_on = '${from}';`)).toBe('1')
    expect(copySql(`select kind from public.place where id = ${addressId};`)).toBe('address')

    // Équipement: among the active studios, « actif jusqu'au … ».
    await pem.goto('/atelier/stock?view=equipment', { waitUntil: 'networkidle' })
    const newRow = pem.getByTestId(`equipment-place-${studioId}`)
    await expect(newRow).toBeVisible({ timeout: 60_000 })
    await expect(newRow).toContainText(`${until.slice(8, 10)}/${until.slice(5, 7)}/${until.slice(0, 4)}`)

    // Pem dates the old studio 2009–2014 → it folds under « Anciens ateliers ».
    await pem.goto(`/atelier/p/${oldStudioId}`, { waitUntil: 'networkidle' })
    await pem.getByTestId('equipment-dates').click()
    await pem.getByTestId('equipment-dates-from').fill('2009-01-01')
    await pem.getByTestId('equipment-dates-until').fill('2014-12-31')
    await pem.getByTestId('equipment-dates-sheet').getByRole('button', { name: /Enregistrer|Save/ }).click()
    await expect(pem.getByTestId('equipment-place-kind')).toContainText('2014', { timeout: 30_000 })
    expect(copySql(`select valid_from || '|' || valid_to from public.place where id = ${oldStudioId};`)).toBe('2009-01-01|2014-12-31')

    await pem.goto('/atelier/stock?view=equipment', { waitUntil: 'networkidle' })
    await expect(pem.getByTestId(`equipment-place-${studioId}`)).toBeVisible({ timeout: 60_000 })
    await expect(pem.getByTestId(`equipment-place-${oldStudioId}`)).toHaveCount(0)
    await pem.getByTestId('equipment-former').click()
    await expect(pem.getByTestId(`equipment-place-${oldStudioId}`)).toBeVisible()
    await noSideScroll(pem)
    await pem.screenshot({ path: 'test-results/active-studios-equipment.png' })
    await pem.context().close()
  })
})
