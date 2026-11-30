import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

/**
 * @writes — a document scan saved for real (throwaway copy only): each page goes as its thumbnail shows it, a tap
 * turns a page a quarter turn, and each page is kept as one AVIF image, upright as sent (ScanAvif.scope.md; the PDF is
 * made only on request).
 */
test.describe('Document scan pages @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('upright page + wide page, the upright one turned by a tap → two landscape AVIF pages', async ({ page }) => {
    const stamp = Date.now().toString(36)
    const sharp = (await import('sharp')).default
    const mk = (w: number, h: number, c: string) => sharp({ create: { width: w, height: h, channels: 3, background: c } }).jpeg().toBuffer()
    await page.goto('/atelier/capture?mode=doc')
    const root = page.getByTestId('capture-doc-root')
    await expect(root).toBeVisible({ timeout: 45_000 })
    await page.waitForLoadState('networkidle').catch(() => {})
    await root.locator('input[type=file]').setInputFiles([
      { name: 'upright.jpg', mimeType: 'image/jpeg', buffer: await mk(900, 1200, '#bbbbbb') },
      { name: 'wide.jpg', mimeType: 'image/jpeg', buffer: await mk(1200, 900, '#dddddd') },
    ])
    const pages = page.getByTestId('capture-doc-page')
    await expect(pages).toHaveCount(2)
    for (const b of await pages.all()) {
      const r = await b.boundingBox()
      expect(r && r.width >= 44 && r.height >= 44).toBe(true)
    }
    await pages.nth(0).click()
    await expect(pages.nth(0)).toHaveAttribute('data-turns', '1')
    await expect(pages.nth(1)).toHaveAttribute('data-turns', '0')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)

    await root.locator('input[type=text]').fill(`Scan pages ${stamp}`)
    await page.getByTestId('capture-doc-submit').click()
    // Back to the day (the scan is an input), not to the Vault.
    await page.waitForURL(/\/hub(\?|$)/, { timeout: 60_000 })

    // The pages as stored by the copy's image-storage stub (its folder: R2_STUB_DIR, else this checkout's dump): one
    // folder for the scan, p01.avif and p02.avif, both AVIF and both landscape (the turned page and the wide one).
    const dir = path.join(process.env.R2_STUB_DIR ?? path.join(process.cwd(), 'scripts', 'stress', 'dump', 'r2'), 'vault', 'scans')
    const folder = fs.readdirSync(dir).find((f) => f.includes(`Scan_pages_${stamp}`))
    expect(folder, 'the folder of this scan in the stub').toBeTruthy()
    expect(fs.readdirSync(path.join(dir, folder!)).sort()).toEqual(['p01.avif', 'p02.avif'])
    for (const p of ['p01.avif', 'p02.avif']) {
      const meta = await sharp(fs.readFileSync(path.join(dir, folder!, p))).metadata()
      expect(meta.format, p).toBe('heif') // libvips names AVIF « heif » (lib/CLAUDE.md)
      expect((meta.width ?? 0) > (meta.height ?? 0), `${p} is landscape`).toBe(true)
    }
  })
})
