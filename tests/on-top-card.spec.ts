import { test, expect, type Page } from '@playwright/test'

/**
 * F6 « open on top, never away », part 1 (scope sheet docs/design/2026-12-02/OpenOnTopSlice1.scope.md).
 * Reads only: nothing is saved — every edit is closed with « Quitter sans enregistrer ». Needs the dev server and
 * the dev auto-login (ATELIER_E2E=1), like the other atelier specs. FT-3 (part 2) below; FT-2, FT-8, FT-11, FT-13, FT-14: by hand / part 3.
 */
test.describe('On-top card (F6 part 1)', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')

  const WORK_LINK = 'a[href^="/atelier/inventory?work="]'
  const UNSAVED = /Modifications non enregistrées|Unsaved changes/
  const DISCARD = /Quitter sans enregistrer|Close without saving/

  /**
   * First visible plain work link of the page that names a real work (it shows a title, not only `#id`: typed text
   * such as « Kaizen #32 » is linked as a work that may not exist), and its id.
   */
  async function firstWorkLink(page: Page) {
    const links = page.locator(WORK_LINK)
    await expect(links.first()).toBeAttached({ timeout: 45_000 })
    for (let tries = 0; tries < 20; tries++) {
      const n = await links.count()
      for (let i = 0; i < n; i++) {
        const l = links.nth(i)
        const href = (await l.getAttribute('href')) ?? ''
        const m = /^\/atelier\/inventory\?work=(\d+)$/.exec(href)
        if (!m || !(await l.isVisible())) continue
        const text = (await l.innerText()).trim()
        if (text.replace(`#${m[1]}`, '').trim().length > 0) return { link: l, id: Number(m[1]) }
      }
      await page.waitForTimeout(1_000)
    }
    throw new Error('no visible link to a named work')
  }

  /** Was the plain / modified click taken over (default prevented) by the page? Navigation itself is blocked. */
  async function clickTakenOver(page: Page, href: string, mods: { ctrlKey?: boolean; button?: number }) {
    return page.evaluate(
      ([h, m]) => {
        const a = document.querySelector(`a[href="${h}"]`) as HTMLAnchorElement
        let taken = false
        const late = (e: Event) => {
          taken = e.defaultPrevented
          e.preventDefault()
        }
        document.addEventListener('click', late, { once: true })
        a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: m.button ?? 0, ctrlKey: !!m.ctrlKey }))
        document.removeEventListener('click', late)
        return taken
      },
      [href, mods] as const,
    )
  }

  test.describe('desk', () => {
    test.use({ viewport: { width: 1400, height: 860 } })

    test('FT-1 / C4 / C6 / G2 / C7: Journal link opens the side card, URL and scroll kept, Esc closes, focus back', async ({ page }) => {
      await page.goto('/atelier/journal')
      const { link, id } = await firstWorkLink(page)
      const href = `/atelier/inventory?work=${id}`
      // Ctrl-click and middle click are left to the browser (new tab at the real href).
      expect(await clickTakenOver(page, href, { ctrlKey: true })).toBe(false)
      expect(await clickTakenOver(page, href, { button: 1 })).toBe(false)
      await expect(page.locator('[data-ontop-card]')).toHaveCount(0)

      const url = page.url()
      await link.click()
      const card = page.getByTestId('work-drawer-overlay')
      await expect(card).toBeVisible({ timeout: 30_000 })
      expect(page.url()).toBe(url)
      await expect(link).toHaveAttribute('href', href)
      const box = await card.boundingBox()
      expect(box!.width).toBeGreaterThan(1400 * 0.4)
      expect(box!.width).toBeLessThan(1400 * 0.5)
      expect(box!.x).toBeGreaterThan(600)
      await expect(page.getByTestId('ontop-title')).toContainText(`#${id}`)

      await page.keyboard.press('Escape')
      await expect(card).toBeHidden()
      expect(page.url()).toBe(url)
      expect(await page.evaluate(() => document.activeElement?.getAttribute('href'))).toBe(href)
    })

    test('FT-3 / G5: hover previews, a click opens the card and the preview goes at once', async ({ page }) => {
      await page.goto('/atelier/journal')
      const { link } = await firstWorkLink(page)
      await link.hover()
      await expect(page.getByTestId('image-loupe').first()).toBeVisible({ timeout: 5_000 })
      await link.click()
      await expect(page.getByTestId('image-loupe')).toHaveCount(0)
      await expect(page.getByTestId('work-drawer-overlay')).toBeVisible({ timeout: 30_000 })
    })

    test('FT-4 / G4 / D1: × on a dirty card asks; Cancel keeps the edit; Discard closes', async ({ page }) => {
      await page.goto('/atelier/journal')
      const { link } = await firstWorkLink(page)
      await link.click()
      const card = page.getByTestId('work-drawer-overlay')
      await expect(card).toBeVisible({ timeout: 30_000 })
      const title = card.getByRole('textbox', { name: /Toucher pour modifier|Tap to edit/ }).first()
      await title.click()
      await title.press('End')
      await title.pressSequentially(' e2e')
      const typed = await title.inputValue()
      await card.getByTestId('ontop-close').click()
      await expect(page.getByText(UNSAVED)).toBeVisible()
      await page.getByRole('button', { name: /^(Annuler|Cancel)$/ }).last().click()
      await expect(page.getByText(UNSAVED)).toBeHidden()
      await expect(card).toBeVisible()
      await expect(title).toHaveValue(typed)
      await card.getByTestId('ontop-close').click()
      await page.getByRole('button', { name: DISCARD }).click()
      await expect(card).toBeHidden()
    })

    test('FT-15 / G3: fold to the strip and back (Alt+↓ / Alt+↑ and the buttons), the typing kept', async ({ page }) => {
      await page.goto('/atelier/journal')
      const { link } = await firstWorkLink(page)
      await link.click()
      const card = page.getByTestId('work-drawer-overlay')
      await expect(card).toBeVisible({ timeout: 30_000 })
      const title = card.getByRole('textbox', { name: /Toucher pour modifier|Tap to edit/ }).first()
      await title.click()
      await title.press('End')
      await title.pressSequentially(' fold')
      const typed = await title.inputValue()

      await card.getByTestId('ontop-header').click({ position: { x: 40, y: 10 } })
      await page.keyboard.press('Alt+ArrowDown')
      await expect(page.getByTestId('ontop-restore')).toBeVisible()
      await expect(card).toBeHidden()
      await page.keyboard.press('Alt+ArrowUp')
      await expect(card).toBeVisible()
      await expect(title).toHaveValue(typed)

      await card.getByTestId('ontop-fold').click()
      await page.getByTestId('ontop-restore').click()
      await expect(title).toHaveValue(typed)

      // Drag by the header moves the card.
      const before = (await card.boundingBox())!
      const h = (await card.getByTestId('ontop-header').boundingBox())!
      await page.mouse.move(h.x + 60, h.y + h.height / 2)
      await page.mouse.down()
      await page.mouse.move(h.x - 200, h.y + 80, { steps: 8 })
      await page.mouse.up()
      const after = (await card.boundingBox())!
      expect(after.x).toBeLessThan(before.x - 100)

      await card.getByTestId('ontop-close').click()
      await page.getByRole('button', { name: DISCARD }).click()
      await expect(card).toBeHidden()
    })

    test('G4: a press on the page area closes the top card (not dirty)', async ({ page }) => {
      await page.goto('/atelier/journal')
      const { link } = await firstWorkLink(page)
      await link.click()
      const card = page.getByTestId('work-drawer-overlay')
      await expect(card).toBeVisible({ timeout: 30_000 })
      // A press on a plain part of the page (the body itself: whatever sits at a fixed x / y may be a link or a field,
      // which keeps working beside the card and does not close it).
      await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0 })))
      await expect(card).toBeHidden()
    })

    test('FT-10 / G6 / C3: a person opened over the work sits offset on top; Esc closes one level', async ({ page }) => {
      await page.goto('/atelier/journal')
      const { link } = await firstWorkLink(page)
      await link.click()
      const work = page.getByTestId('work-drawer-overlay')
      await expect(work).toBeVisible({ timeout: 30_000 })
      const openPerson = work.getByTestId('work-drawer-open-contact').first()
      test.skip((await openPerson.count()) === 0, 'This work names no contact to open.')
      await openPerson.click()
      const person = page.getByTestId('contact-quick-modal')
      await expect(person).toBeVisible({ timeout: 30_000 })
      await expect(person).toHaveAttribute('data-ontop-depth', '1')
      expect((await person.boundingBox())!.y).toBeGreaterThan((await work.boundingBox())!.y + 40)
      // One close only: the frame's.
      await expect(person.getByRole('button', { name: /^(Fermer|Close)$/ })).toHaveCount(0)
      await person.getByTestId('ontop-header').click({ position: { x: 40, y: 10 } })
      await page.keyboard.press('Escape')
      await expect(person).toBeHidden()
      await expect(work).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(work).toBeHidden()
    })

    test('FT-7 / A2: deep links still open the card on a cold load', async ({ page }) => {
      await page.goto('/atelier/journal')
      const { id } = await firstWorkLink(page)
      await page.goto(`/atelier/contacts?work=${id}`)
      await expect(page.getByTestId('work-drawer-overlay')).toBeVisible({ timeout: 45_000 })
      await expect.poll(() => new URL(page.url()).search).toBe('')
      await page.goto(`/atelier/inventory?work=${id}`)
      // Desk Inventory: its side panel shows the work (no second card on top).
      await expect(page.getByText(`#${id}`).first()).toBeVisible({ timeout: 45_000 })
      await expect.poll(() => new URL(page.url()).search).toBe('')
    })
  })

  test.describe('phone /hub', () => {
    test.use({ viewport: { width: 375, height: 812 } })

    test('FT-5 / FT-6 / C1 / C5: nothing extra on first load; tap → sheet; Back closes; peek and restore; × closes', async ({ page }) => {
      const drawerChunks: string[] = []
      page.on('request', (r) => {
        if (/WorkDrawer|DrawerContent/.test(r.url())) drawerChunks.push(r.url())
      })
      await page.goto('/hub')
      const { link, id } = await firstWorkLink(page)
      expect(drawerChunks).toEqual([])
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)

      const url = page.url()
      await link.click()
      const card = page.getByTestId('work-drawer-overlay')
      await expect(card).toBeVisible({ timeout: 30_000 })
      await expect(page.getByTestId('ontop-title')).toContainText(`#${id}`)
      const box = (await card.boundingBox())!
      expect(box.width).toBeLessThanOrEqual(375)
      expect(box.height).toBeGreaterThan(812 * 0.75)
      expect(box.y).toBeGreaterThan(40)
      for (const tid of ['ontop-close', 'ontop-fold']) {
        const b = (await card.getByTestId(tid).boundingBox())!
        expect(b.height).toBeGreaterThanOrEqual(44)
        expect(b.width).toBeGreaterThanOrEqual(44)
      }
      const timing = await page.evaluate(() => (window as unknown as { __pemOnTopTiming?: { visibleMs?: number } }).__pemOnTopTiming)
      console.log('tap → card (ms):', JSON.stringify(timing))

      await page.goBack()
      await expect(card).toBeHidden()
      expect(page.url()).toBe(url)

      await link.click()
      await expect(card).toBeVisible({ timeout: 30_000 })
      await card.getByTestId('ontop-fold').click()
      await expect.poll(async () => (await card.boundingBox())!.height).toBeLessThan(80)
      await card.getByTestId('ontop-restore').click()
      await expect.poll(async () => (await card.boundingBox())!.height).toBeGreaterThan(600)
      await card.getByTestId('ontop-close').click()
      await expect(card).toBeHidden()
      expect(page.url()).toBe(url)
    })

    test('FT-6: no break at 360 px with the card open', async ({ page }) => {
      await page.setViewportSize({ width: 360, height: 740 })
      await page.goto('/hub')
      const { link } = await firstWorkLink(page)
      await link.click()
      const card = page.getByTestId('work-drawer-overlay')
      await expect(card).toBeVisible({ timeout: 30_000 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
      expect((await card.boundingBox())!.width).toBeLessThanOrEqual(360)
    })

    test('FT-9: a hold shows the loupe and does not also open the card', async ({ page }) => {
      await page.goto('/hub')
      const { id } = await firstWorkLink(page)
      await page.evaluate(async (h) => {
        const a = document.querySelector(`a[href="${h}"]`) as HTMLAnchorElement
        const r = a.getBoundingClientRect()
        const at = { bubbles: true, cancelable: true, pointerType: 'touch', clientX: r.x + 4, clientY: r.y + 4, isPrimary: true }
        a.dispatchEvent(new PointerEvent('pointerdown', at))
        await new Promise((res) => setTimeout(res, 700))
        a.dispatchEvent(new PointerEvent('pointerup', at))
        a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }))
      }, `/atelier/inventory?work=${id}`)
      await expect(page.getByTestId('image-loupe').first()).toBeVisible()
      await page.waitForTimeout(3_000)
      await expect(page.getByTestId('work-drawer-overlay')).toHaveCount(0)
      expect(new URL(page.url()).pathname).toBe('/hub')
    })
  })

  // F6 part 2 (A6b): the plain links of these screens are taken over by the shared click; Ctrl stays the browser's.
  test.describe('part 2 — FT-3 plain links per screen', () => {
    test.use({ viewport: { width: 1400, height: 860 } })
    // /atelier and /hub/fil show no work link to the non-admin e2e profile: checked there by hand.
    for (const path of ['/atelier/journal']) {
      test(`FT-3 ${path}: every visible work link opens on top, Ctrl-click left alone`, async ({ page }) => {
        await page.goto(path)
        await firstWorkLink(page)
        const hrefs = await page.$$eval(WORK_LINK, (as) =>
          [...new Set(as.filter((a) => (a as HTMLElement).offsetParent !== null).map((a) => a.getAttribute('href') ?? ''))]
            .filter((h) => /^\/atelier\/inventory\?work=\d+$/.test(h))
            .slice(0, 6),
        )
        expect(hrefs.length).toBeGreaterThan(0)
        for (const h of hrefs) {
          expect(await clickTakenOver(page, h, { ctrlKey: true }), `${h} ctrl`).toBe(false)
          expect(await clickTakenOver(page, h, {}), `${h} plain`).toBe(true)
          await page.keyboard.press('Escape')
        }
        expect(new URL(page.url()).pathname).toBe(path)
      })
    }
  })
  // F6 part 3: the person links are taken over too; Ctrl stays the browser's, the URL stays.
  test.describe('part 3 — a person link opens the person card on top', () => {
    test.use({ viewport: { width: 1400, height: 860 } })
    const PERSON_LINK = 'a[href^="/atelier/contacts?contact="]'

    test('FT-2 /atelier/journal: plain click → person card on top, URL unchanged; Ctrl-click left alone', async ({ page }) => {
      await page.goto('/atelier/journal')
      await page.locator(PERSON_LINK).first().waitFor({ state: 'attached', timeout: 30_000 }).catch(() => undefined)
      const hrefs = await page.$$eval(PERSON_LINK, (as) =>
        [...new Set(as.map((a) => a.getAttribute('href') ?? ''))].filter((h) => /^\/atelier\/contacts\?contact=\d+$/.test(h)).slice(0, 4),
      )
      test.skip(hrefs.length === 0, 'No person link on the Journal for this profile.')
      for (const h of hrefs) {
        expect(await clickTakenOver(page, h, { ctrlKey: true }), `${h} ctrl`).toBe(false)
        expect(await clickTakenOver(page, h, { button: 1 }), `${h} middle`).toBe(false)
      }
      const before = page.url()
      // A real click when the chip is on screen, else the same click dispatched (a folded day keeps it in the DOM).
      const first = page.locator(`a[href="${hrefs[0]}"]`).first()
      if (await first.isVisible()) await first.click()
      else await first.dispatchEvent('click')
      const person = page.getByTestId('contact-quick-modal')
      await expect(person).toBeVisible({ timeout: 30_000 })
      expect(page.url()).toBe(before)
      await page.keyboard.press('Escape')
      await expect(person).toBeHidden()
    })
  })
})
