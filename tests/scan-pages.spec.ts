import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

/**
 * @writes — a document scan saved for real (throwaway copy only): each page goes as its thumbnail shows it, a tap
 * turns a page a quarter turn, and a picture wider than tall gets a landscape page in the PDF.
 */
test.describe('Document scan pages @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('upright page + wide page, the upright one turned by a tap → two landscape pages', async ({ page }) => {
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

    // The PDF as stored by the copy's image-storage stub: both pages are A4 landscape (842 × 595 pt).
    const dir = path.join(process.cwd(), 'scripts', 'stress', 'dump', 'r2', 'vault')
    const file = fs.readdirSync(dir).find((f) => f.includes(`Scan_pages_${stamp}`))
    expect(file, 'the PDF of this scan in the stub').toBeTruthy()
    const pdf = fs.readFileSync(path.join(dir, file!)).toString('latin1')
    const boxes = [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map((m) => [Math.round(Number(m[1])), Math.round(Number(m[2]))])
    expect(boxes).toEqual([[842, 595], [842, 595]])
  })
})
