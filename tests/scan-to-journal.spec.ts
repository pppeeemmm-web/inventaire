import { test, expect } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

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

      // Kept as AVIF pages (ScanAvif.scope.md): the row names page 1 and its count; queued for the PC with both.
      const docId = psql(`select id from public.document where kind = 'scan' and name = '${name}';`)
      expect(docId).not.toBe('')
      expect(psql(`select mime_type || '|' || page_count || '|' || (storage_path like 'scans/%_Scan_flux_%/p01.avif') from public.document where id = '${docId}';`)).toBe('image/avif|1|true')
      expect(psql(`select status || '|' || (payload->>'key' like 'scans/%/p01.avif') || '|' || (payload->>'pages') from public.ai_job where kind = 'scan' and target_id = '${docId}';`)).toBe('waiting|true|1')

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

      // « Ouvrir » shows its pages (ScanAvif.scope.md): page 1 drawn; « PDF » makes scan.pdf once, beside the pages.
      // The signed URLs name the real R2 host (only the server is rerouted to the copy's stub): the browser's requests to
      // it are answered here from the stub's files, by bucket and key.
      const stubDir = process.env.R2_STUB_DIR ?? path.join(process.cwd(), 'scripts', 'stress', 'dump', 'r2')
      await page.route(/r2\.cloudflarestorage\.com/, async (route) => {
        const u = new URL(route.request().url())
        const file = path.join(stubDir, u.hostname.split('.')[0], decodeURIComponent(u.pathname))
        if (fs.existsSync(file)) await route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: file.endsWith('.avif') ? 'image/avif' : 'application/pdf' })
        else await route.fulfill({ status: 404, body: 'not in the stub' })
      })
      await card.getByTestId('journal-scan-pdf').click()
      const viewer = page.getByTestId('scan-pages')
      await expect(viewer).toBeVisible({ timeout: 30_000 })
      await expect(viewer.getByTestId('scan-page-1')).toBeVisible()
      await expect.poll(() => viewer.getByTestId('scan-page-1').evaluate((i) => (i as HTMLImageElement).naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0)
      await expect(viewer.getByTestId('scan-page-2')).toHaveCount(0)
      // The new tab is the signed file (the copy's storage stub has a self-signed address, so its page itself may not
      // load in the test browser): what is checked is the PDF kept beside the pages, with its ledger row.
      const popup = page.waitForEvent('popup', { timeout: 60_000 })
      await page.getByTestId('scan-pages-pdf').click()
      const tab = await popup // opened on the tap itself (Safari), pointed at the PDF once made
      await expect.poll(() => psql(`select count(*) from public.storage_object_ledger where object_key like 'scans/%/scan.pdf' and linked_refs::text like '%${docId}%';`), { timeout: 30_000 }).toBe('1')
      await tab.close()
      const pdfKey = psql(`select object_key from public.storage_object_ledger where object_key like 'scans/%/scan.pdf' and linked_refs::text like '%${docId}%';`)
      expect(fs.readFileSync(path.join(stubDir, 'vault', pdfKey)).subarray(0, 5).toString()).toBe('%PDF-')
      await page.keyboard.press('Escape')
      await expect(viewer).toHaveCount(0)

      // One tap: the reading becomes the scan's own Journal entry, once (ScanNote.scope.md A, 61a055c: provenance 'ai',
      // `document_id` = the scan) — the button greys out while the save is on its way: wait for the row itself.
      await card.getByTestId('journal-scan-put').click()
      await expect.poll(() => psql(`select count(*) from public.journal_entry where document_id = '${docId}' and provenance = 'ai' and body like '%Premier paragraphe du test.%';`), { timeout: 30_000 }).toBe('1')
      expect(psql(`select decision from public.ai_job where kind = 'scan' and target_id = '${docId}';`)).toBe('accepted')
      const entryId = psql(`select id from public.journal_entry where document_id = '${docId}' and provenance = 'ai';`)

      // One card per scan: its entry is drawn with the scan's head; the scan card steps aside.
      await page.reload()
      // Drawn by the stream's entry card (js-scan-) or the phone day page's (hub-today-scan-), whichever /hub shows.
      const head = page.locator(`[data-testid="js-scan-${entryId}"], [data-testid="hub-today-scan-${entryId}"]`).first()
      await expect(head).toBeVisible({ timeout: 45_000 })
      await expect(head).toContainText(name)
      await expect(page.getByTestId('journal-scan').filter({ hasText: name })).toHaveCount(0)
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
