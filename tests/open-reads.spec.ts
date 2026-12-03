import { test, expect, type APIRequestContext, type APIResponse } from '@playwright/test'

/**
 * GET /api/open/[screen] (T-188 / T-212): the one-read-per-open route. Read only — nothing here saves.
 * Signed in = the dev auto-login (ATELIER_E2E=1): middleware signs in on a document navigation only, so a
 * cookieless API request stays signed out and the team cases first load /atelier to get the session cookie.
 * The 403 case (signed in, not team) needs a non-team account: none is created here.
 */
const NO_STORE = /no-store/

function expectNoStore(res: APIResponse) {
  expect(res.headers()['cache-control'] ?? '').toMatch(NO_STORE)
}

test.describe('/api/open — signed out', () => {
  test('work without a session → 401 { error: auth }, no-store', async ({ playwright, baseURL }) => {
    const anon = await playwright.request.newContext({ baseURL: baseURL ?? 'http://127.0.0.1:3000' })
    const res = await anon.get('/api/open/work?id=1')
    expect(res.status()).toBe(401)
    expect(await res.json()).toEqual({ error: 'auth' })
    expectNoStore(res)
    await anon.dispose()
  })
})

test.describe('/api/open — signed in (team)', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')

  // Signed in but not team → 403: needs a non-team account, which this spec must not create.
  test.skip('non-team account → 403 { error: forbidden }', () => {})

  let api: APIRequestContext

  test.beforeEach(async ({ page }) => {
    // The dev auto-login signs in on a document navigation; the page's request context then carries the cookie.
    await page.goto('/atelier', { waitUntil: 'domcontentloaded' })
    api = page.request
  })

  test('bad input → 400 with no-store', async () => {
    const ids501 = Array.from({ length: 501 }, (_, i) => i + 1).join(',')
    for (const url of [
      '/api/open/work?id=0',
      '/api/open/hubwork?id=abc',
      '/api/open/workpreviews?ids=',
      `/api/open/workpreviews?ids=${ids501}`,
      '/api/open/row?id=-3',
    ]) {
      const res = await api.get(url)
      expect(res.status(), url).toBe(400)
      expectNoStore(res)
    }
  })

  test('teamvoice → 200 with a card key; workpreviews of a real id → 200 with rows', async () => {
    const voice = await api.get('/api/open/teamvoice')
    expect(voice.status()).toBe(200)
    expectNoStore(voice)
    expect(Object.keys(await voice.json())).toContain('card')

    // A real work id: the first row the list read gives (read only).
    const id = await findRealWorkId(api)
    test.skip(id === null, 'no readable work id found on this database')
    const prev = await api.get(`/api/open/workpreviews?ids=${id}`)
    expect(prev.status()).toBe(200)
    expectNoStore(prev)
    expect(Array.isArray((await prev.json()).rows)).toBe(true)
  })

  test('opening a work card asks /api/open/work once', async ({ page }) => {
    // Open a card the way on-top-card.spec does: click a plain work link on the Journal (side card, no navigation).
    await page.goto('/atelier/journal')
    const link = page.locator('a[href^="/atelier/inventory?work="]:visible').first()
    await expect(link).toBeAttached({ timeout: 45_000 })
    let calls = 0
    page.on('request', (r) => {
      if (new URL(r.url()).pathname === '/api/open/work') calls++
    })
    await link.click()
    await expect(page.getByTestId('work-drawer-overlay')).toBeVisible({ timeout: 30_000 })
    await page.waitForTimeout(2_000) // let a second read show up if there is one
    // Dev StrictMode may double an effect's fetch; the contract is one read per open, so at most that doubled.
    expect(calls).toBeGreaterThanOrEqual(1)
    expect(calls).toBeLessThanOrEqual(2)
    console.log(`[open-reads] /api/open/work requests for one card open: ${calls}`)
  })
})

/** First work id the Inventory's data gives: probe small ids through the row door until one answers with a row. */
async function findRealWorkId(api: APIRequestContext): Promise<number | null> {
  for (let id = 1; id <= 60; id++) {
    const res = await api.get(`/api/open/row?id=${id}`)
    if (res.status() !== 200) continue
    const body = await res.json()
    if (body?.row) return id
  }
  return null
}
