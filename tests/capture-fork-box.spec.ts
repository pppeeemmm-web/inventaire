import { test, expect, type Page } from '@playwright/test'

/**
 * The phone capture box (docs/archive/design/2026-11-29/DoubleTapCapture.md): a double tap on an empty part of a phone
 * screen, or `?capture=1`, opens one box with three forks — nothing chosen, no keyboard. Nothing is saved here.
 * Requires a logged-in session (ATELIER_E2E=1), like the other field specs.
 */

/** A point of the page a tap does nothing on: not a link, a button, a field, a picture, nor a row that opens something. */
async function emptySpot(page: Page): Promise<{ x: number; y: number }> {
  const spot = await page.evaluate(() => {
    const blocked = 'a, button, input, textarea, select, label, summary, img, video, canvas, svg, [role="button"], [role="radio"], [role="tab"], [role="dialog"]'
    for (let y = 120; y < window.innerHeight - 140; y += 12) {
      for (const x of [8, 4, window.innerWidth - 6, Math.round(window.innerWidth / 2)]) {
        const el = document.elementFromPoint(x, y)
        if (!el || el.closest(blocked)) continue
        let pointer = false
        for (let n: Element | null = el; n && n !== document.body; n = n.parentElement) if (getComputedStyle(n).cursor === 'pointer') pointer = true
        if (!pointer) return { x, y }
      }
    }
    return null
  })
  if (!spot) throw new Error('no empty spot found on this screen')
  return spot
}

async function doubleTap(page: Page, p: { x: number; y: number }) {
  await page.touchscreen.tap(p.x, p.y)
  await page.waitForTimeout(90)
  await page.touchscreen.tap(p.x, p.y)
}

test.describe('Phone capture box', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('one tap does nothing; a double tap opens the box with nothing chosen', async ({ page }) => {
    await page.goto('/hub')
    await expect(page.getByTestId('phone-input-bar')).toBeVisible({ timeout: 45_000 })
    await page.waitForLoadState('networkidle').catch(() => {})
    const p = await emptySpot(page)

    await page.touchscreen.tap(p.x, p.y)
    await page.waitForTimeout(600)
    await expect(page.getByTestId('capture-fork-box')).toHaveCount(0)

    await doubleTap(page, p)
    const box = page.getByTestId('capture-fork-box')
    await expect(box).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('fork-write')).toBeVisible()
    await expect(page.getByTestId('fork-voice')).toBeVisible()
    await expect(page.getByTestId('fork-doc')).toBeVisible()
    // Nothing chosen: no writing sheet, no field holding the keyboard.
    await expect(page.getByTestId('day-write-sheet')).toHaveCount(0)
    expect(await page.evaluate(() => ['TEXTAREA', 'INPUT'].includes(document.activeElement?.tagName ?? ''))).toBe(false)
    // It stays open after the double tap's own click, fits the width, and each fork is a 44 px target.
    await page.waitForTimeout(700)
    await expect(box).toBeVisible()
    // The inspiration photo is the bar's Photo tap: in the box for whoever has it on the bar (admins).
    const hasPhoto = (await page.getByTestId('fork-photo').count()) > 0
    for (const id of ['fork-write', 'fork-voice', 'fork-doc', ...(hasPhoto ? ['fork-photo'] : [])]) {
      const r = await page.getByTestId(id).boundingBox()
      expect(r && r.height >= 44 && r.width >= 44).toBe(true)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)

    // The note fork opens the writing sheet that « Écrire » opens.
    await page.getByTestId('fork-write').click()
    await expect(page.getByTestId('day-write-sheet')).toBeVisible({ timeout: 15_000 })
    await expect(box).toHaveCount(0)
  })

  test('`?capture=1` opens the box and leaves the address clean', async ({ page }) => {
    await page.goto('/hub?capture=1')
    await expect(page.getByTestId('capture-fork-box')).toBeVisible({ timeout: 45_000 })
    await expect(page).not.toHaveURL(/capture=1/)
    await expect(page.getByTestId('day-write-sheet')).toHaveCount(0)
  })

  test('the old « write » address opened from outside opens the box; « Écrire » on the bar still writes', async ({ page }) => {
    await page.goto('/hub?write=1')
    await expect(page.getByTestId('capture-fork-box')).toBeVisible({ timeout: 45_000 })
    await expect(page.getByTestId('day-write-sheet')).toHaveCount(0)
    await expect(page).not.toHaveURL(/write=/)
    // A tap beside the box closes it (not within the first 400 ms: the double tap's own click lands there).
    await page.waitForTimeout(600)
    await page.touchscreen.tap(180, 200)
    await expect(page.getByTestId('capture-fork-box')).toHaveCount(0)
    await page.getByTestId('phone-bar-write').click({ position: { x: 28, y: 8 } })
    await expect(page.getByTestId('day-write-sheet')).toBeVisible({ timeout: 15_000 })
  })

  test('a mention on the address (`?write=#12`) still opens the writing sheet', async ({ page }) => {
    await page.goto('/hub?write=%2312')
    await expect(page.getByTestId('day-write-sheet')).toBeVisible({ timeout: 45_000 })
    await expect(page.getByTestId('capture-fork-box')).toHaveCount(0)
  })

  test('the photo fork opens the inspiration photo, as the Photo button of the bar does', async ({ page }) => {
    await page.goto('/hub?capture=1')
    await expect(page.getByTestId('capture-fork-box')).toBeVisible({ timeout: 45_000 })
    await expect(page.getByTestId('fork-photo')).toBeVisible()
    await page.getByTestId('fork-photo').click()
    await expect(page).toHaveURL(/\/atelier\/capture\?mode=inspiration/, { timeout: 45_000 })
  })

  test('the document fork carries the picked picture to the document screen', async ({ page }) => {
    await page.goto('/hub?capture=1')
    await expect(page.getByTestId('capture-fork-box')).toBeVisible({ timeout: 45_000 })
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
    await page.getByTestId('fork-doc-input').setInputFiles({ name: 'page.png', mimeType: 'image/png', buffer: png })
    await expect(page).toHaveURL(/\/atelier\/capture\?mode=doc/, { timeout: 45_000 })
    await expect(page.getByTestId('capture-doc-root').locator('img')).toHaveCount(1, { timeout: 30_000 })
  })

  test('the double tap works on an Atelier phone screen too', async ({ page }) => {
    await page.goto('/atelier/fiscal')
    await expect(page.getByTestId('phone-input-bar')).toBeVisible({ timeout: 45_000 })
    await page.waitForLoadState('networkidle').catch(() => {})
    await doubleTap(page, await emptySpot(page))
    await expect(page.getByTestId('capture-fork-box')).toBeVisible({ timeout: 15_000 })
  })
})
