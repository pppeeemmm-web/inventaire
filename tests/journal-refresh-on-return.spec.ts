import { test, expect, type Page } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — back on the Journal after 20 s away, the days on screen are read again (Pem 2026-11-29: an entry deleted
 * elsewhere only left the stream after a forced reload). Throwaway copy only: two notes are written straight in the
 * copy's database (today and two days ago), the page shows them, they are deleted in the database, the page is hidden
 * then shown again 21 s later, and both cards leave the stream without a reload.
 */
const psql = (sql: string): string => {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`)
  return r.stdout.trim()
}

const setVisibility = (page: Page, state: 'hidden' | 'visible') =>
  page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s })
    document.dispatchEvent(new Event('visibilitychange'))
  }, state)

test.describe('Journal re-reads on return @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('an entry deleted while the page was away leaves the stream on return', async ({ page }) => {
    test.setTimeout(150_000)
    const stamp = `retour-${Date.now().toString(36)}`
    const ids = psql(
      `insert into public.journal_entry (kind, body, event_on) values
         ('note', 'Aujourd''hui ${stamp}', (now() at time zone 'Europe/Paris')::date),
         ('note', 'Avant-hier ${stamp}', (now() at time zone 'Europe/Paris')::date - 2)
       returning id;`,
    ).split('\n').filter(Boolean)
    expect(ids).toHaveLength(2)

    await page.goto('/atelier/journal')
    for (const id of ids) await expect(page.getByTestId(`js-entry-${id}`)).toBeVisible({ timeout: 45_000 })

    // Deleted elsewhere (here: the database, past the append-only guards, as on Pem's order 29/11).
    psql(`begin; set local session_replication_role = replica; delete from public.journal_entry where id in (${ids.join(',')}); commit;`)

    await setVisibility(page, 'hidden')
    await page.waitForTimeout(21_000)
    await setVisibility(page, 'visible')
    for (const id of ids) await expect(page.getByTestId(`js-entry-${id}`)).toHaveCount(0, { timeout: 15_000 })
  })

  test('a short trip away (under 20 s) reads nothing again', async ({ page }) => {
    await page.goto('/atelier/journal')
    await expect(page.locator('[id^="js-day-"]').first()).toBeVisible({ timeout: 45_000 })
    let reads = 0
    page.on('request', (r) => {
      if (r.url().includes('/api/journal/stream?days=14')) reads += 1
    })
    await setVisibility(page, 'hidden')
    await page.waitForTimeout(1_000)
    await setVisibility(page, 'visible')
    await page.waitForTimeout(2_000)
    expect(reads).toBe(0)
  })
})
