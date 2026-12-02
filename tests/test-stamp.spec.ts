import { execFileSync } from 'node:child_process'
import { test, expect, type Browser, type Page } from '@playwright/test'

/**
 * @writes — the « Test » stamp (docs/archive/design/2026-11-29/TestStamp.md, SQL supabase/sql/journal_test_stamp.sql). The copy's
 * app signs in as the fake team account; Pem's side signs in as the fake admin in a second context. Runs only on the
 * throwaway copy: `npm run test:e2e:stress -- tests/test-stamp.spec.ts`.
 *
 * Scenario: Pem writes a note with the Test switch on (stamped, greyed, TEST badge) and a real note; a correction of the
 * stamped note is written; the team member stamps the real note by ⋯ then takes the stamp off, and sees no « Supprimer
 * les tests » in ☰. Pem: ☰ → « Supprimer les tests (n) » → the sheet lists both test rows → « Oui, supprimer » → the
 * stamped note and its correction are gone from the database and the stream, the real note stays.
 */
const stamp = Date.now().toString(36)
const ADMIN = { email: 'pem.stress@example.test', password: 'stress-admin-2026' }

/** SQL on the throwaway copy only (its Docker database), as a given user. */
function copySql(sql: string, as: string | null = null): string {
  const who = as ? `select set_config('request.jwt.claims', '{"sub":"${as}","role":"authenticated"}', false); set role authenticated;\n` : ''
  return execFileSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], {
    input: `${who}${sql}`,
    encoding: 'utf8',
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  })
    .trim()
    // As a user, psql prints the set_config line first: the answer is the last line.
    .split(/\r?\n/)
    .pop()
    ?.trim() ?? ''
}
// The copy's fake accounts (read from the copy: a reseed gives them new ids).
const uidOf = (email: string) => copySql(`select id from auth.users where email = '${email}';`)
const PEM_UID = uidOf(ADMIN.email)
const TEAM_UID = uidOf('team.stress@example.test')
const entryIdOf = (body: string) => Number(copySql(`select id from journal_entry where body = '${body}' and corrects_id is null order by id desc limit 1;`) || 0)

async function adminPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })
  const host = new URL(baseURL ?? 'http://127.0.0.1:3077').hostname
  await ctx.addCookies([{ name: 'pem_signed_out', value: '1', domain: host, path: '/' }])
  const page = await ctx.newPage()
  await page.goto('/login?next=/hub', { waitUntil: 'networkidle' })
  await expect(async () => {
    await page.getByTestId('login-email').fill(ADMIN.email)
    await page.getByTestId('login-password').fill(ADMIN.password)
    await page.waitForTimeout(500)
    await expect(page.getByTestId('login-email')).toHaveValue(ADMIN.email)
  }).toPass({ timeout: 30_000 })
  await page.getByTestId('login-email-submit').click()
  await page.waitForURL((u) => u.pathname.startsWith('/hub'), { timeout: 60_000 })
  await expect(page.getByTestId('journal-phone')).toBeVisible({ timeout: 60_000 })
  return page
}

async function writeNote(page: Page, text: string, test: boolean) {
  await page.goto('/hub', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('journal-phone')).toBeVisible({ timeout: 60_000 })
  await expect(async () => {
    await page.getByTestId('phone-bar-write').click({ position: { x: 28, y: 8 } })
    await expect(page.getByTestId('day-write-sheet')).toBeVisible({ timeout: 3_000 })
  }).toPass({ timeout: 45_000 })
  const sw = page.getByTestId('day-write-test')
  await expect(sw).toHaveAttribute('aria-checked', 'false')
  const box = await sw.boundingBox()
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
  if (test) {
    await sw.click()
    await expect(sw).toHaveAttribute('aria-checked', 'true')
  }
  await expect(async () => {
    await page.getByTestId('day-write-body').fill(text)
    await expect(page.getByTestId('day-write-body')).toHaveValue(text)
  }).toPass({ timeout: 20_000 })
  await page.getByTestId('day-write-save').click()
  await expect(page.getByTestId('day-write-sheet')).toHaveCount(0, { timeout: 30_000 })
}

async function openMenu(page: Page) {
  await expect(async () => {
    await page.getByTestId('phone-menu-open').click()
    await expect(page.getByTestId('phone-menu-help')).toBeVisible({ timeout: 3_000 })
  }).toPass({ timeout: 30_000 })
}

test.describe('Test stamp @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })
  test.use({ viewport: { width: 375, height: 812 } })
  test.setTimeout(300_000)

  const TEST_TEXT = `Note de test ${stamp}`
  const REAL_TEXT = `Note réelle ${stamp}`
  const FIX_TEXT = `Note de test corrigée ${stamp}`
  const LAB_TEXT = `Essai gardé par le Laboratoire ${stamp}`
  const LINKED_TEXT = `Essai cité par une vraie note ${stamp}`

  test('stamp, correction, team, purge', async ({ page, browser, baseURL }) => {
    const pem = await adminPage(browser, baseURL)

    // 1. Stamp while writing (and a real note beside it).
    await writeNote(pem, TEST_TEXT, true)
    await writeNote(pem, REAL_TEXT, false)
    const testId = entryIdOf(TEST_TEXT)
    const realId = entryIdOf(REAL_TEXT)
    expect(testId).toBeGreaterThan(0)
    expect(realId).toBeGreaterThan(0)
    expect(copySql(`select count(*) from journal_entry_label where entry_id = ${testId} and label = 'test' and removed_at is null;`)).toBe('1')
    expect(copySql(`select count(*) from journal_entry_label where entry_id = ${realId} and label = 'test';`)).toBe('0')

    // A correction of the stamped note (a correction of a test is a test), written as Pem.
    copySql(
      `insert into journal_entry (kind, body, event_on, event_precision, author_id, provenance, verification, corrects_id)
       select kind, '${FIX_TEXT}', event_on, event_precision, author_id, 'typed', 'verified', id from journal_entry where id = ${testId};`,
      PEM_UID,
    )
    const fixId = Number(copySql(`select id from journal_entry where corrects_id = ${testId} order by id desc limit 1;`))
    expect(fixId).toBeGreaterThan(0)

    // 6. A stamped note the Laboratoire points to (the copy's lab_fact stand-in): listed as kept, never deleted.
    const labId = Number(
      copySql(
        `insert into journal_entry (kind, body, event_on, event_precision, author_id, provenance, verification)
         values ('note', '${LAB_TEXT}', current_date, 'day', '${PEM_UID}', 'typed', 'verified') returning id;`,
        PEM_UID,
      ),
    )
    expect(labId).toBeGreaterThan(0)
    copySql(`insert into journal_entry_label (entry_id, label, created_by) values (${labId}, 'test', '${PEM_UID}');`, PEM_UID)
    copySql(`insert into lab_fact (journal_entry_id) values (${labId});`)

    // A stamped note a real note links to (journal_purge_keep_linked.sql): kept, « une vraie note y renvoie ».
    const linkedId = Number(
      copySql(
        `insert into journal_entry (kind, body, event_on, event_precision, author_id, provenance, verification)
         values ('note', '${LINKED_TEXT}', current_date, 'day', '${PEM_UID}', 'typed', 'verified') returning id;`,
        PEM_UID,
      ),
    )
    copySql(`insert into journal_entry_label (entry_id, label, created_by) values (${linkedId}, 'test', '${PEM_UID}');`, PEM_UID)
    copySql(
      `insert into journal_entry_link (entry_id, target_entry_id, relation, created_by, proposed_by, validated_at)
       values (${realId}, ${linkedId}, 'suite', '${PEM_UID}', 'pem', now());`,
      PEM_UID,
    )

    // 3. In the stream: the stamped card greyed with its TEST badge (it shows the corrected text), the real one plain.
    await pem.goto('/hub', { waitUntil: 'networkidle' })
    await expect(pem.getByTestId(`js-test-${testId}`)).toBeVisible({ timeout: 60_000 })
    await expect(pem.getByTestId(`js-entry-${testId}`)).toHaveAttribute('data-test-stamp', '1')
    await expect(pem.getByTestId(`js-test-${realId}`)).toHaveCount(0)
    // The old day page (`/hub?day=`): the same badge on the stamped line, none on the real one.
    const day = copySql(`select event_on from journal_entry where id = ${testId};`)
    await pem.goto(`/hub?day=${day}`, { waitUntil: 'networkidle' })
    await expect(pem.getByTestId(`hub-today-entry-test-${testId}`)).toBeVisible({ timeout: 60_000 })
    await expect(pem.getByTestId(`hub-today-entry-${testId}`)).toHaveAttribute('data-test-stamp', '1')
    await expect(pem.getByTestId(`hub-today-entry-test-${realId}`)).toHaveCount(0)

    // 2 + 6. The team member stamps the real note by ⋯, takes it off again, and has no purge in ☰.
    await page.goto('/hub', { waitUntil: 'networkidle' })
    const realCard = page.getByTestId(`js-entry-${realId}`)
    await expect(realCard).toBeVisible({ timeout: 60_000 })
    await page.getByTestId(`js-more-entry-${realId}`).click()
    await page.getByRole('menuitem', { name: /Marquer comme test|Mark as test/ }).click()
    await expect(page.getByTestId(`js-test-${realId}`)).toBeVisible({ timeout: 30_000 })
    await page.getByTestId(`js-more-entry-${realId}`).click()
    await page.getByRole('menuitem', { name: /Ce n’est pas un test|Not a test/ }).click()
    await expect(page.getByTestId(`js-test-${realId}`)).toHaveCount(0, { timeout: 30_000 })
    expect(copySql(`select count(*) from journal_entry_label where entry_id = ${realId} and label = 'test' and removed_at is null;`)).toBe('0')
    await openMenu(page)
    await page.waitForTimeout(3_000)
    await expect(page.getByTestId('phone-purge-tests')).toHaveCount(0)
    // The door refuses the team too (not only the screen).
    expect(() => copySql(`select journal_purge_tests(true);`, TEAM_UID)).toThrow(/admin_only/)

    // 4. Pem: ☰ → « Supprimer les tests (n) » → the sheet → « Oui, supprimer les n ».
    const n = Number(copySql(`select (journal_purge_tests(true)->>'count')::int;`, PEM_UID))
    expect(n).toBeGreaterThanOrEqual(2)
    await openMenu(pem)
    const row = pem.getByTestId('phone-purge-tests')
    await expect(row).toBeVisible({ timeout: 30_000 })
    await expect(row).toContainText(`(${n})`)
    await row.click()
    const sheet = pem.getByTestId('test-purge-sheet')
    await expect(sheet).toBeVisible({ timeout: 30_000 })
    await expect(pem.getByTestId(`test-purge-item-${testId}`)).toContainText(TEST_TEXT)
    await expect(pem.getByTestId(`test-purge-item-${fixId}`)).toContainText(FIX_TEXT)
    await expect(pem.getByTestId(`test-purge-item-${realId}`)).toHaveCount(0)
    await expect(pem.getByTestId(`test-purge-item-${labId}`)).toHaveCount(0)
    await expect(pem.getByTestId(`test-purge-kept-${labId}`)).toContainText(LAB_TEXT)
    await expect(pem.getByTestId(`test-purge-kept-${labId}`)).toContainText(/le Laboratoire s’y réfère|the Laboratoire points to it/)
    await expect(pem.getByTestId(`test-purge-item-${linkedId}`)).toHaveCount(0)
    await expect(pem.getByTestId(`test-purge-kept-${linkedId}`)).toContainText(LINKED_TEXT)
    await expect(pem.getByTestId(`test-purge-kept-${linkedId}`)).toContainText(/une vraie note y renvoie|a real note links to it/)
    // « Annuler » first, « Oui, supprimer » far right.
    const buttons = sheet.getByRole('alertdialog').getByRole('button')
    await expect(buttons.first()).toHaveText(/Annuler|Cancel/)
    await expect(buttons.last()).toHaveText(new RegExp(`(Oui, supprimer les|Yes, delete the) ${n}`))
    await buttons.last().click()
    await expect(sheet).toHaveCount(0, { timeout: 60_000 })

    expect(copySql(`select count(*) from journal_entry where id in (${testId}, ${fixId});`)).toBe('0')
    expect(copySql(`select count(*) from journal_entry where id = ${realId};`)).toBe('1')
    expect(copySql(`select count(*) from journal_entry where id = ${labId};`)).toBe('1')
    expect(copySql(`select count(*) from journal_entry where id = ${linkedId};`)).toBe('1')
    expect(copySql(`select count(*) from journal_entry_link where entry_id = ${realId} and target_entry_id = ${linkedId};`)).toBe('1')
    expect(copySql(`select (journal_purge_tests(true)->>'count')::int;`, PEM_UID)).toBe('0')
    // Leave the copy clean for the next run: the kept test note loses its Laboratoire pointer and its stamp.
    copySql(`delete from lab_fact where journal_entry_id = ${labId}; update journal_entry_label set removed_at = now(), removed_by = '${PEM_UID}' where entry_id in (${labId}, ${linkedId}) and removed_at is null;`)
    // The stream read its days again: the stamped card is gone, the real one stays.
    await pem.keyboard.press('Escape')
    await expect(pem.getByTestId(`js-entry-${testId}`)).toHaveCount(0, { timeout: 30_000 })
    await pem.goto('/hub', { waitUntil: 'networkidle' })
    await expect(pem.getByTestId(`js-entry-${realId}`)).toBeVisible({ timeout: 60_000 })
    await expect(pem.getByTestId(`js-entry-${testId}`)).toHaveCount(0)
    await pem.context().close()
  })

  // The outbox (PhoneOutbox.md): a stamped line held on the phone keeps its stamp when « Envoyer » sends it.
  test('outboxed stamped note keeps its stamp', async ({ page }) => {
    const HELD_TEXT = `Note de test gardée ${stamp}`
    await page.goto('/hub', { waitUntil: 'networkidle' })
    // Turned on in ☰ (the stream's outbox bar only shows once the phone holds).
    await openMenu(page)
    const menuHold = page.getByTestId('phone-menu-sheet').getByTestId('outbox-hold-input')
    if (!(await menuHold.isChecked())) await menuHold.click()
    await expect(menuHold).toBeChecked()
    await page.goto('/hub', { waitUntil: 'networkidle' })
    const hold = page.getByTestId('outbox-bar').getByTestId('outbox-hold-input')
    await expect(hold).toBeChecked({ timeout: 30_000 })
    await expect(async () => {
      await page.getByTestId('phone-bar-write').click({ position: { x: 28, y: 8 } })
      await expect(page.getByTestId('day-write-sheet')).toBeVisible({ timeout: 3_000 })
    }).toPass({ timeout: 45_000 })
    await page.getByTestId('day-write-test').click()
    await expect(page.getByTestId('day-write-test')).toHaveAttribute('aria-checked', 'true')
    await page.getByTestId('day-write-body').fill(HELD_TEXT)
    await page.getByTestId('day-write-save').click()
    await expect(page.getByTestId('day-write-sheet')).toHaveCount(0, { timeout: 30_000 })
    // Held on the phone: nothing in the database yet.
    expect(copySql(`select count(*) from journal_entry where body = '${HELD_TEXT}';`)).toBe('0')
    await page.goto('/hub', { waitUntil: 'networkidle' })
    await page.getByTestId('outbox-send').click()
    await expect.poll(() => copySql(`select count(*) from journal_entry where body = '${HELD_TEXT}';`), { timeout: 60_000 }).toBe('1')
    const id = entryIdOf(HELD_TEXT)
    expect(copySql(`select count(*) from journal_entry_label where entry_id = ${id} and label = 'test' and removed_at is null;`)).toBe('1')
    // Leave the phone as it was, and the copy clean of this test.
    // Nothing waits and the phone no longer holds: the bar goes away.
    if (await hold.isChecked()) await hold.click()
    await expect(page.getByTestId('outbox-bar')).toHaveCount(0, { timeout: 30_000 })
    copySql(`select journal_purge_tests(false);`, PEM_UID)
    expect(copySql(`select count(*) from journal_entry where id = ${id};`)).toBe('0')
  })
})
