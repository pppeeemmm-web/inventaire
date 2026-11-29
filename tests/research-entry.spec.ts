import { test, expect } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — a research note of the repository in the Journal stream, on the throwaway copy only: the filing script
 * files it (twice → still one document), the day's page shows one line, a team member who is not admin opens it in
 * place, formatted, folds it back, and reads it alone on its page.
 */
const psql = (sql: string): string => {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`)
  return r.stdout.trim()
}
const NOTE = 'docs/agent/research/2026-11-29_pricing-and-discretion.md'
const KEY = 'research/2026-11-29_pricing-and-discretion.md'
const TABLES = 'docs/design/2026-11-23/PriceSurvey.md'
const TABLES_KEY = 'research/2026-11-23_PriceSurvey.md'

test.describe('Research note in the stream @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('filed twice → one line on its day → opens formatted → folds → reading page', async ({ page }) => {
    const { localEnv } = await import('../scripts/stress/seed.mjs')
    const sb = localEnv() as { API_URL: string; SERVICE_ROLE_KEY: string }
    const file = (note = NOTE) =>
      spawnSync(process.execPath, ['scripts/research-file.mjs', note], {
        encoding: 'utf8',
        env: {
          ...process.env,
          NEXT_PUBLIC_SUPABASE_URL: sb.API_URL,
          SUPABASE_SERVICE_ROLE_KEY: sb.SERVICE_ROLE_KEY,
          R2_ACCOUNT_ID: 'stress',
          R2_ACCESS_KEY_ID: 'stress',
          R2_SECRET_ACCESS_KEY: 'stress',
          R2_VAULT_BUCKET: 'vault',
          R2_S3_HOST: 'localhost:9443',
          NODE_TLS_REJECT_UNAUTHORIZED: '0',
        },
      })
    psql(`delete from public.document where storage_path = '${KEY}';`)
    const first = file()
    expect(first.status, first.stderr).toBe(0)
    expect(first.stdout).toContain('filed →')
    const second = file()
    expect(second.status, second.stderr).toBe(0)
    expect(second.stdout).toContain('updated →')
    expect(psql(`select count(*) || '|' || max(kind) || '|' || max(folder) from public.document where storage_path = '${KEY}';`)).toBe('1|recherche|Recherche')
    // The note is dated on the day it was written; the test puts it on today's page to find it on the first screen.
    const docId = psql(`update public.document set doc_date = (now() at time zone 'Europe/Paris')::date where storage_path = '${KEY}' returning id;`)

    await page.goto('/hub')
    const line = page.getByTestId('journal-research').filter({ hasText: 'Pricing and discretion' })
    await expect(line).toBeVisible({ timeout: 60_000 })
    await expect(line.getByTestId('journal-research-body')).toHaveCount(0)

    await line.getByTestId('journal-research-toggle').click()
    const text = line.getByTestId('journal-research-text')
    await expect(text.locator('h3').first()).toContainText('Pricing and discretion', { timeout: 30_000 })
    expect(await text.locator('h4').count()).toBeGreaterThan(2)
    expect(await text.locator('li').count()).toBeGreaterThan(5)
    expect(await text.locator('a[href^="http"]').count()).toBeGreaterThan(3)
    // Nothing typed in the note is injected as markup, and the page does not widen.
    expect(await text.locator('script, iframe, img').count()).toBe(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)

    await line.getByRole('button', { name: 'Replier' }).click()
    await expect(line.getByTestId('journal-research-body')).toHaveCount(0)

    await page.goto(`/atelier/doc/${docId}`)
    await expect(page.getByTestId('research-note-text').locator('h3').first()).toContainText('Pricing and discretion', { timeout: 45_000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    // A note with tables: each scrolls inside its own frame, the page stays at phone width.
    expect(file(TABLES).status).toBe(0)
    const tablesId = psql(`select id from public.document where storage_path = '${TABLES_KEY}';`)
    await page.goto(`/atelier/doc/${tablesId}`)
    await expect(page.getByTestId('md-table').first()).toBeVisible({ timeout: 45_000 })
    expect(await page.getByTestId('md-table').first().locator('td').count()).toBeGreaterThan(3)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)

    await page.goto('/atelier/doc/00000000-0000-4000-8000-000000000000')
    await expect(page.getByTestId('research-note-page')).toContainText('disponible', { timeout: 45_000 })
  })
})
