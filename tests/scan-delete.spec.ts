import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

/**
 * @writes — a page-scan deleted from the Vault, on the throwaway copy only (docs/archive/design/2026-11-30/ScanAvif.scope.md):
 * 1. while its held team entry points at it (`journal_entry.document_id`, ON DELETE RESTRICT), the delete is refused and
 *    said, and every page stays — the row goes first, the files after;
 * 2. with the entry gone (by hand, copy only), the delete takes the row and every page.
 * The pages are read from the image-storage stub's folder (R2_STUB_DIR, else this checkout's dump).
 */
const psql = (sql: string) =>
  execFileSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], {
    input: sql, encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  }).trim()

test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

test('page-scan delete: refused while linked, keeps its pages; then row + pages go @writes', async ({ page }) => {
  test.setTimeout(240_000)
  const stamp = Date.now().toString(36)
  const name = `Scan del ${stamp}`
  const sharp = (await import('sharp')).default
  const mk = (c: string) => sharp({ create: { width: 900, height: 1200, channels: 3, background: c } }).jpeg().toBuffer()
  await page.goto('/atelier/capture?mode=doc')
  const root = page.getByTestId('capture-doc-root')
  await expect(root).toBeVisible({ timeout: 45_000 })
  await page.waitForLoadState('networkidle').catch(() => {})
  await root.locator('input[type=file]').setInputFiles([
    { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await mk('#aaaaaa') },
    { name: 'b.jpg', mimeType: 'image/jpeg', buffer: await mk('#cccccc') },
  ])
  await expect(page.getByTestId('capture-doc-page')).toHaveCount(2)
  await root.locator('input[type=text]').fill(name)
  await page.getByTestId('capture-doc-submit').click()
  await page.waitForURL(/\/hub(\?|$)/, { timeout: 60_000 })
  const row = psql(`select id || '|' || storage_path || '|' || page_count from public.document where name = '${name}';`)
  const [docId, key, count] = row.split('|')
  expect(count).toBe('2')
  const dir = path.join(process.env.R2_STUB_DIR ?? path.join(process.cwd(), 'scripts', 'stress', 'dump', 'r2'), 'vault', path.dirname(key))
  expect(fs.readdirSync(dir).sort()).toEqual(['p01.avif', 'p02.avif'])
  expect(psql(`select count(*) from public.journal_entry where document_id = '${docId}';`)).toBe('1') // the held team entry

  const alerts: string[] = []
  page.on('dialog', (d) => { if (d.type() === 'alert') alerts.push(d.message()); void d.accept() })
  const del = async () => {
    const before = alerts.length
    await page.goto('/atelier/vault')
    await page.getByText(name, { exact: true }).first().click({ timeout: 60_000 })
    await page.getByRole('button', { name: 'Supprimer', exact: true }).click()
    await page.waitForTimeout(6000)
    return alerts.length > before ? alerts[alerts.length - 1] : null
  }
  // 1. Refused: the entry still points at it. The row and both pages stay.
  const msg = await del()
  expect(msg ?? '', 'the refusal is said').toMatch(/./)
  expect(psql(`select count(*) from public.document where id = '${docId}';`)).toBe('1')
  expect(fs.readdirSync(dir).sort()).toEqual(['p01.avif', 'p02.avif'])

  // 2. The entry removed by hand (copy only): the delete takes the row and both pages.
  psql(`set session_replication_role = replica; delete from public.journal_entry where document_id = '${docId}';`)
  const msg2 = await del()
  expect(msg2).toBeNull()
  await expect.poll(() => psql(`select count(*) from public.document where id = '${docId}';`), { timeout: 30_000 }).toBe('0')
  await expect.poll(() => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.avif')).length : 0), { timeout: 30_000 }).toBe(0)
})
