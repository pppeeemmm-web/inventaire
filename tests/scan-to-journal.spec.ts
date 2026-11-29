import { test, expect } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — a document scan from the phone to the Journal, on the throwaway copy only: the scan is saved, queued
 * for the PC, shown on the day's page; once « read » (the PC's answer is written here by hand, with made-up text),
 * the card opens in place, its text goes into the Journal as an entry, and the card folds back.
 */
const psql = (sql: string): string => {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`)
  return r.stdout.trim()
}
const TEAM = "(select id from auth.users where email = 'team.stress@example.test')"

test.describe('Scan to Journal @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('scan → queued → on the day → read → in the Journal → folded', async ({ page }) => {
    const stamp = Date.now().toString(36)
    const name = `Scan flux ${stamp}`
    const sharp = (await import('sharp')).default
    const jpeg = await sharp({ create: { width: 900, height: 1200, channels: 3, background: '#cccccc' } }).jpeg().toBuffer()
    try {
      await page.goto('/atelier/capture?mode=doc')
      const root = page.getByTestId('capture-doc-root')
      await expect(root).toBeVisible({ timeout: 45_000 })
      await page.waitForLoadState('networkidle').catch(() => {})
      await root.locator('input[type=file]').setInputFiles([{ name: 'p.jpg', mimeType: 'image/jpeg', buffer: jpeg }])
      await expect(page.getByTestId('capture-doc-page')).toHaveCount(1)
      await root.locator('input[type=text]').fill(name)
      await page.getByTestId('capture-doc-submit').click()

      // Back to the day, not to the Vault; the scan is on today's page at once.
      await page.waitForURL(/\/hub(\?|$)/, { timeout: 60_000 })
      const card = page.getByTestId('journal-scan').filter({ hasText: name })
      await expect(card).toBeVisible({ timeout: 45_000 })

      // Queued for the PC: one waiting job that names the Vault document and its PDF.
      const docId = psql(`select id from public.document where kind = 'scan' and name = '${name}';`)
      expect(docId).not.toBe('')
      expect(psql(`select status || '|' || (payload->>'key' like '%_scan_Scan_flux_%.pdf') from public.ai_job where kind = 'scan' and target_id = '${docId}';`)).toBe('waiting|true')

      // The PC's answer, written by hand.
      psql(`update public.ai_job set status = 'done', done_at = now(), result = '{"title":"Titre du test","markdown":"# Titre du test\\n\\nPremier paragraphe du test.\\n\\nSecond paragraphe du test.","pages":[{"n":1,"words":9,"failed":null}],"model":"test"}'::jsonb where kind = 'scan' and target_id = '${docId}';`)

      // A team member who is not admin reads the text, but has no « Mettre dans le Journal ».
      await page.reload()
      await expect(card).toHaveAttribute('data-state', 'read', { timeout: 45_000 })
      await card.getByTestId('journal-scan-toggle').click()
      await expect(card.getByTestId('journal-scan-text').locator('p').first()).toHaveText('Premier paragraphe du test.', { timeout: 30_000 })
      await expect(card.getByTestId('journal-scan-put')).toHaveCount(0)

      // The fake team account is made admin for the Journal step (the Journal is the admin's).
      // (The copy guards the admin flag with a trigger; this session steps past it: the throwaway copy only.)
      psql(`set session_replication_role = replica; update public."Contact" set is_admin = true where auth_user_id = ${TEAM};`)

      await page.reload()
      await expect(card).toBeVisible({ timeout: 45_000 })
      await expect(card).toHaveAttribute('data-state', 'read')
      await expect(card).toContainText('9 mots lus')

      // Opens in place, with the text in its shape.
      await card.getByTestId('journal-scan-toggle').click()
      const text = card.getByTestId('journal-scan-text')
      await expect(text.locator('h3')).toHaveText('Titre du test', { timeout: 30_000 })
      await expect(text.locator('p').first()).toHaveText('Premier paragraphe du test.')
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)

      // One tap: a Journal entry, once.
      await card.getByTestId('journal-scan-put').click()
      await expect(card.getByTestId('journal-scan-put')).toBeDisabled({ timeout: 30_000 })
      // The button greys out while the save is still on its way: wait for the row itself.
      await expect.poll(() => psql(`select count(*) from public.journal_entry where body like '%Premier paragraphe du test.%' and body like '%Scan : %${name}%';`), { timeout: 30_000 }).toBe('1')
      expect(psql(`select decision from public.ai_job where kind = 'scan' and target_id = '${docId}';`)).toBe('accepted')
      await expect(card.getByTestId('journal-scan-put')).toBeDisabled()

      // Folds back to the stream.
      await card.getByRole('button', { name: 'Replier' }).click()
      await expect(card.getByTestId('journal-scan-body')).toHaveCount(0)
    } finally {
      // Never hides the test's own failure behind a clean-up error.
      try {
        psql(`set session_replication_role = replica; update public."Contact" set is_admin = false where auth_user_id = ${TEAM};`)
      } catch (e) {
        console.warn('scan-to-journal: the fake team account may still be admin on the copy', e)
      }
    }
  })
})
