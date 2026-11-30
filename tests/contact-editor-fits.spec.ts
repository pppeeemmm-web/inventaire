import { test, expect, type Page } from '@playwright/test'

/**
 * The contact editor fits its panel (Pem, desk 30/11: the right column — Rôle, Nom, Naissance, Actif — was cut off).
 * Reads only: opens contact 100's editor and checks, on each of its 4 tabs, that nothing goes past the panel's
 * right edge and the panel does not scroll sideways. Desk 1280 / 1440 (the 420 px side panel) and the phone, 375.
 */
test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')

const TABS = ['identity', 'addresses', 'about', 'relations'] as const

async function overflow(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector('[data-testid="contact-editor-root"]') as HTMLElement
    const scroller = root.firstElementChild as HTMLElement
    const edge = scroller.getBoundingClientRect().right - parseFloat(getComputedStyle(scroller).paddingRight)
    const out: string[] = []
    for (const el of scroller.querySelectorAll('*')) {
      const r = (el as HTMLElement).getBoundingClientRect()
      if (r.width > 0 && r.right > edge + 1) out.push(`${el.tagName.toLowerCase()} +${Math.round(r.right - edge)}px`)
    }
    return { sideways: scroller.scrollWidth - scroller.clientWidth, past: out.slice(0, 5) }
  })
}

for (const width of [1280, 1440, 375]) {
  test(`the contact editor fits its panel at ${width} px`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width, height: width < 768 ? 812 : 900 })
    await page.goto('/atelier/contacts?contact=100')
    await page.getByTestId('person-edit').first().click({ timeout: 45_000 })
    await expect(page.getByTestId('contact-tab-identity')).toBeVisible({ timeout: 15_000 })
    for (const tab of TABS) {
      await page.getByTestId(`contact-editor-tab-${tab}`).click()
      await expect(page.getByTestId(`contact-tab-${tab}`)).toBeVisible()
      const o = await overflow(page)
      expect(o, `${tab} at ${width}`).toEqual({ sideways: 0, past: [] })
    }
  })
}
