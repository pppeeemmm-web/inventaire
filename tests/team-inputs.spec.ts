import { execFileSync } from 'node:child_process'
import { test, expect, type Browser, type Page } from '@playwright/test'

/**
 * @writes — team inputs (design docs/archive/design/2026-11-29/TeamInputs.md, SQL supabase/sql/team_inputs.sql). The copy's app
 * signs in as the fake team account; Pem's side signs in as the fake admin in a second browser context. Runs only on the
 * throwaway copy: `npm run test:e2e:stress -- tests/team-inputs.spec.ts`.
 *
 * Scenario: the team member writes a note → it shows to them « En attente de Pem »; Pem's phone Journal shows
 * « N à décider » → the list → Plus tard (greyed, still waiting for the author) → Accepter (in the stream, no mark).
 * A second note → Refuser: out of the list's main part, under « Refusés ».
 */
const stamp = Date.now().toString(36)
const ADMIN = { email: 'pem.stress@example.test', password: 'stress-admin-2026' }
const TEAM_UID = '27985721-0130-4ab3-8289-292c0238f8b7'
const PEM_UID = '38772fa4-826e-4b38-98e3-9927f6d9d34d'

/** SQL on the throwaway copy only (its Docker database), as a given user: setup rows and checks the screens cannot make. */
function copySql(sql: string, as: string | null = null): string {
  const who = as ? `select set_config('request.jwt.claims', '{"sub":"${as}","role":"authenticated"}', false); set role authenticated;\n` : ''
  return execFileSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], {
    input: `${who}${sql}`,
    encoding: 'utf8',
    env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  }).trim()
}

async function adminPage(browser: Browser, baseURL: string | undefined): Promise<Page> {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })
  // « Signed out » turns the copy's auto-login off for this context, so the admin can sign in.
  const host = new URL(baseURL ?? 'http://127.0.0.1:3077').hostname
  await ctx.addCookies([{ name: 'pem_signed_out', value: '1', domain: host, path: '/' }])
  const page = await ctx.newPage()
  // Before hydration the form would post natively (the fields would land in the address): wait for the page first.
  await page.goto('/login?next=/hub', { waitUntil: 'networkidle' })
  await expect(async () => {
    await page.getByTestId('login-email').fill(ADMIN.email)
    await page.getByTestId('login-password').fill(ADMIN.password)
    await page.waitForTimeout(500)
    await expect(page.getByTestId('login-email')).toHaveValue(ADMIN.email)
  }).toPass({ timeout: 30_000 })
  await page.getByTestId('login-email-submit').click()
  // The path itself: « /login?next=/hub » also contains « /hub ».
  await page.waitForURL((u) => u.pathname.startsWith('/hub'), { timeout: 60_000 })
  await expect(page.getByTestId('journal-phone')).toBeVisible({ timeout: 60_000 })
  return page
}

/** The Fil reads « À décider » after first paint: open it and wait for the item (one reload if the dev server was compiling). */
async function openWaiting(pem: Page, text: string) {
  const item = pem.locator('article[data-testid^="ti-item-"]', { hasText: text })
  await expect(async () => {
    await pem.goto('/hub/fil', { waitUntil: 'networkidle' })
    await expect(item).toBeVisible({ timeout: 20_000 })
  }).toPass({ timeout: 90_000 })
  return { item, id: ((await item.getAttribute('data-testid')) ?? '').replace('ti-item-', '') }
}

async function writeNote(page: Page, text: string) {
  await page.goto('/hub', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('journal-phone')).toBeVisible({ timeout: 60_000 })
  // A tap before the page is ready opens nothing: tap again until the sheet is there.
  await expect(async () => {
    await page.getByTestId('phone-bar-write').click({ position: { x: 28, y: 8 } })
    await expect(page.getByTestId('day-write-sheet')).toBeVisible({ timeout: 3_000 })
  }).toPass({ timeout: 45_000 })
  await expect(async () => {
    await page.getByTestId('day-write-body').fill(text)
    await expect(page.getByTestId('day-write-body')).toHaveValue(text)
  }).toPass({ timeout: 20_000 })
  await page.getByTestId('day-write-save').click()
  await expect(page.getByTestId('day-write-sheet')).toHaveCount(0, { timeout: 30_000 })
}

test.describe('Team inputs @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })
  test.use({ viewport: { width: 375, height: 812 } })
  test.setTimeout(240_000)

  test('a team note waits, Pem parks it, then accepts it', async ({ page, browser, baseURL }) => {
    const text = `Note équipe ${stamp}`
    await writeNote(page, text)
    // The author sees it, marked.
    const mine = page.locator('article', { hasText: text })
    await expect(mine).toBeVisible({ timeout: 30_000 })
    await expect(mine.locator('[data-review="pending"]')).toBeVisible()

    const pem = await adminPage(browser, baseURL)
    // Not in Pem's stream; counted in the header.
    await expect(pem.getByTestId('journal-phone')).toBeVisible({ timeout: 60_000 })
    await expect(pem.locator('article', { hasText: text })).toHaveCount(0)
    const badge = pem.getByTestId('journal-phone-decide')
    await expect(badge).toBeVisible()
    await badge.click()
    await expect(pem.getByTestId('team-inputs-decide')).toBeVisible({ timeout: 30_000 })
    const item = pem.locator('article[data-testid^="ti-item-"]', { hasText: text })
    await expect(item).toBeVisible()
    const id = ((await item.getAttribute('data-testid')) ?? '').replace('ti-item-', '')

    await pem.getByTestId(`ti-park-${id}`).click()
    await expect(pem.getByTestId('ti-fold-parked')).toBeVisible({ timeout: 30_000 })
    await expect(pem.locator(`[data-testid="ti-item-${id}"][data-review="parked"]`)).toHaveCount(1)
    // Parked: the author sees it greyed, « Plus tard ».
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.locator('article', { hasText: text }).locator('[data-review="parked"]')).toBeVisible({ timeout: 60_000 })

    // Accept from the « Plus tard » fold.
    await pem.getByTestId('ti-fold-parked').locator('summary').click()
    await pem.getByTestId(`ti-accept-${id}`).click()
    await expect(pem.getByTestId(`ti-item-${id}`)).toHaveCount(0, { timeout: 30_000 })
    await pem.goto('/hub', { waitUntil: 'domcontentloaded' })
    const accepted = pem.locator('article', { hasText: text })
    await expect(accepted).toBeVisible({ timeout: 60_000 })
    await expect(accepted.locator('[data-review]')).toHaveCount(0)
    await pem.context().close()
  })

  test('a refused note leaves the list for « Refusés »', async ({ page, browser, baseURL }) => {
    const text = `Refus équipe ${stamp}`
    await writeNote(page, text)
    const pem = await adminPage(browser, baseURL)
    const { item, id } = await openWaiting(pem, text)
    await pem.getByTestId(`ti-refuse-${id}`).click()
    await expect(pem.getByTestId('ti-fold-refused')).toBeVisible({ timeout: 30_000 })
    await expect(pem.locator(`[data-testid="ti-item-${id}"][data-review="refused"]`)).toHaveCount(1)
    // The author sees it marked « Refusé »; it never reached anyone else.
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.locator('article', { hasText: text }).locator('[data-review="refused"]')).toBeVisible({ timeout: 60_000 })
    await pem.context().close()
  })

  test('a team photo waits with its text; accepted, it joins the stream', async ({ page, browser, baseURL }) => {
    const caption = `Photo équipe ${stamp}`
    // A real 64×48 JPEG, made in the page (the door validates the image with Sharp).
    const jpeg = await page.evaluate(async () => {
      const c = document.createElement('canvas')
      c.width = 64
      c.height = 48
      const x = c.getContext('2d') as CanvasRenderingContext2D
      x.fillStyle = '#b8860b'
      x.fillRect(0, 0, 64, 48)
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b as Blob), 'image/jpeg', 0.9))
      return Array.from(new Uint8Array(await blob.arrayBuffer()))
    })
    await page.goto('/atelier/capture?mode=inspiration', { waitUntil: 'networkidle' })
    await expect(page.getByTestId('capture-inspiration-root')).toBeVisible({ timeout: 60_000 })
    await page.locator('input[type=file]').nth(1).setInputFiles({ name: 'test.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg) })
    await page.locator('textarea').first().fill(caption)
    await page.getByTestId('capture-inspiration-save').click()
    await page.waitForURL((u) => u.pathname.startsWith('/atelier/journal') || u.pathname.startsWith('/hub'), { timeout: 60_000 })

    const pem = await adminPage(browser, baseURL)
    await expect(pem.locator('article', { hasText: caption })).toHaveCount(0)
    const { item, id } = await openWaiting(pem, caption)
    await expect(item.locator('img')).toHaveCount(1)
    await pem.getByTestId(`ti-accept-${id}`).click()
    await expect(pem.getByTestId(`ti-item-${id}`)).toHaveCount(0, { timeout: 30_000 })
    await pem.goto('/hub', { waitUntil: 'networkidle' })
    const card = pem.locator('[data-testid^="js-photo-"]', { hasText: caption })
    await expect(card).toBeVisible({ timeout: 60_000 })
    await expect(card.locator('[data-review]')).toHaveCount(0)
    await pem.context().close()
  })

  test('a team scan waits: no card for Pem until accepted', async ({ page, browser, baseURL }) => {
    const title = `Scan équipe ${stamp}`
    const jpeg = await page.evaluate(async () => {
      const c = document.createElement('canvas')
      c.width = 60
      c.height = 80
      const x = c.getContext('2d') as CanvasRenderingContext2D
      x.fillStyle = '#ffffff'
      x.fillRect(0, 0, 60, 80)
      const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b as Blob), 'image/jpeg', 0.9))
      return Array.from(new Uint8Array(await blob.arrayBuffer()))
    })
    await page.goto('/atelier/capture?mode=doc', { waitUntil: 'networkidle' })
    await expect(page.getByTestId('capture-doc-root')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('capture-doc-root').locator('input[type=text]').first().fill(title)
    await page.locator('input[type=file]').first().setInputFiles({ name: 'page.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg) })
    await expect(page.getByTestId('capture-doc-page').first()).toBeVisible({ timeout: 30_000 })
    await page.getByTestId('capture-doc-submit').click()
    await page.waitForURL((u) => u.pathname.startsWith('/hub'), { timeout: 90_000 })
    // The author sees the scan card, marked.
    await expect(page.locator('[data-testid="journal-scan"]', { hasText: title }).locator('[data-review="pending"]')).toBeVisible({ timeout: 60_000 })

    const pem = await adminPage(browser, baseURL)
    await expect(pem.locator('[data-testid="journal-scan"]', { hasText: title })).toHaveCount(0)
    const { item, id } = await openWaiting(pem, title)
    await expect(pem.getByTestId(`ti-scan-${id}`)).toBeVisible()
    await pem.getByTestId(`ti-accept-${id}`).click()
    await expect(pem.getByTestId(`ti-item-${id}`)).toHaveCount(0, { timeout: 30_000 })
    await pem.goto('/hub', { waitUntil: 'networkidle' })
    const card = pem.locator('[data-testid="journal-scan"]', { hasText: title })
    await expect(card).toBeVisible({ timeout: 60_000 })
    await expect(card.locator('[data-review]')).toHaveCount(0)
    await pem.context().close()
  })

  test('a team share lands held on today, waits in the Fil; refused, it never reaches the team', async ({ page, browser, baseURL }) => {
    const text = `Partage équipe ${stamp}`
    await page.goto('/hub', { waitUntil: 'networkidle' })
    // The phone's share sheet posts a form to the share target (manifest `share_target`); the page's cookies come along.
    const res = await page.request.post('/atelier/share-receive', { multipart: { title: 'Lien', text, url: 'https://example.test/x' }, maxRedirects: 0 })
    expect([302, 303, 307]).toContain(res.status())
    expect(res.headers()['location'] ?? '').not.toContain('err=')
    await page.goto('/hub', { waitUntil: 'networkidle' })
    await expect(page.locator('article', { hasText: text }).locator('[data-review="pending"]')).toBeVisible({ timeout: 60_000 })

    const pem = await adminPage(browser, baseURL)
    await expect(pem.locator('article', { hasText: text })).toHaveCount(0)
    const { item, id } = await openWaiting(pem, text)
    await pem.getByTestId(`ti-refuse-${id}`).click()
    await expect(pem.locator(`[data-testid="ti-item-${id}"][data-review="refused"]`)).toHaveCount(1, { timeout: 30_000 })
    await pem.context().close()
  })

  test('a new input still shows when « Refusés » is long (210 refused)', async ({ page, browser, baseURL }) => {
    copySql(`insert into journal_entry (kind, body, event_on, author_id, provenance, verification, visibility)
      select 'note', 'Ancien refus ${stamp} ' || g, current_date - 40, '${TEAM_UID}', 'typed', 'verified', 'team' from generate_series(1, 210) g;`, TEAM_UID)
    copySql(`update journal_entry set review = 'refused' where body like 'Ancien refus ${stamp} %';`, PEM_UID)
    const text = `Après les refus ${stamp}`
    await writeNote(page, text)
    const pem = await adminPage(browser, baseURL)
    const { id } = await openWaiting(pem, text)
    expect(Number(id)).toBeGreaterThan(0)
    await pem.context().close()
  })

  test('Accepter brings only the idea planted from this moment and a suite to a note in the stream', async ({ browser, baseURL }) => {
    // The author's older idea (planted from an earlier moment, already accepted) and a note of theirs still waiting.
    copySql(`select idea_plant('Ancienne idée ${stamp}', 'ancien moment ${stamp}', null, null);
      insert into journal_entry (kind, body, event_on, author_id, provenance, verification, visibility) values ('note', 'Cible en attente ${stamp}', current_date, '${TEAM_UID}', 'typed', 'verified', 'team');`, TEAM_UID)
    copySql(`update journal_entry set review = null where body = 'ancien moment ${stamp}';`, PEM_UID)
    // The new moment plants a new idea, and also links the older idea and continues the waiting note.
    copySql(`select idea_plant('Nouvelle idée ${stamp}', 'nouveau moment ${stamp}', null, null);
      insert into journal_entry_link (entry_id, concept_id, relation, created_by, proposed_by)
        select e.id, c.id, 'about', '${TEAM_UID}', 'pem' from journal_entry e, concept c where e.body = 'nouveau moment ${stamp}' and c.titre = 'Ancienne idée ${stamp}';
      insert into journal_entry_link (entry_id, target_entry_id, relation, created_by, proposed_by)
        select e.id, t.id, 'suite', '${TEAM_UID}', 'pem' from journal_entry e, journal_entry t where e.body = 'nouveau moment ${stamp}' and t.body = 'Cible en attente ${stamp}';`, TEAM_UID)

    const pem = await adminPage(browser, baseURL)
    const { item, id } = await openWaiting(pem, `nouveau moment ${stamp}`)
    // Only the idea planted from this moment is « nouvelle idée »; the older one is a link to confirm.
    await expect(item.locator('[data-testid^="ti-own-link-"]')).toHaveCount(1)
    await expect(item.locator('[data-testid^="ti-own-link-"]')).toContainText(`Nouvelle idée ${stamp}`)
    await pem.getByTestId(`ti-accept-${id}`).click()
    await expect(pem.getByTestId(`ti-item-${id}`)).toHaveCount(0, { timeout: 30_000 })
    const state = copySql(`select coalesce(c.titre, 'suite') || ':' || (l.validated_at is not null) from journal_entry_link l
      join journal_entry e on e.id = l.entry_id left join concept c on c.id = l.concept_id
      where e.body = 'nouveau moment ${stamp}' order by 1;`)
    expect(state.split(String.fromCharCode(10)).map((x) => x.trim()).sort()).toEqual([`Ancienne idée ${stamp}:false`, `Nouvelle idée ${stamp}:true`, 'suite:false'].sort())
    await pem.context().close()
  })

  test('the Fil with « À décider » has no sideways scroll at 375 px', async ({ browser, baseURL }) => {
    const pem = await adminPage(browser, baseURL)
    await pem.goto('/hub/fil', { waitUntil: 'networkidle' })
    await expect(pem.getByTestId('team-inputs-decide')).toBeVisible({ timeout: 60_000 })
    const over = await pem.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(over).toBeLessThanOrEqual(0)
    await pem.context().close()
  })
})
