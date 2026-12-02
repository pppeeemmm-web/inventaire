import { test, expect, type Page } from '@playwright/test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * « Importer un enregistrement » on the phone (375 px). A file is picked with setInputFiles; nothing is saved
 * (the Import button is never tapped, no request carries the sound). Fake bytes are enough.
 * What this cannot prove: iPhone Safari's own rule that a file picker opens only from a real tap. A swipe up on the Voix tile (T-187; the hold is retired) opens the slide-up menu, whose import row is a <label> for the file input — Pem's own check.
 */
test.use({ viewport: { width: 375, height: 667 } })

test.describe('voice import on the phone', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.setTimeout(120_000)

  async function pick(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
    await page.goto('/hub')
    await expect(page.getByTestId('hub-today-root')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('phone-bar-voice-more').dispatchEvent('click')
    await expect(page.getByTestId('phone-voice-sheet')).toBeVisible()
    const chooser = page.waitForEvent('filechooser')
    await page.getByTestId('phone-voice-import').click()
    await (await chooser).setFiles(file)
    await expect(page.getByTestId('voice-import')).toBeVisible()
  }

  test('a .m4a (audio/x-m4a) opens the import panel with no refusal', async ({ page }) => {
    await pick(page, { name: 'Nouvel enregistrement.m4a', mimeType: 'audio/x-m4a', buffer: Buffer.alloc(2048, 1) })
    await expect(page.getByTestId('voice-import-refused')).toHaveCount(0)
    await expect(page.getByTestId('voice-import-save')).toBeVisible()
  })

  test('a long file (over 4.2 MB, the old cap) opens the import panel with no refusal', async ({ page }) => {
    await pick(page, { name: 'long.m4a', mimeType: 'audio/mp4', buffer: Buffer.alloc(4_300_000, 1) })
    await expect(page.getByTestId('voice-import-refused')).toHaveCount(0)
    await expect(page.getByTestId('voice-import-save')).toBeVisible()
  })

  test('a file over 200 MB says the real limit on screen', async ({ page }) => {
    // Over Playwright's 50 MB in-memory limit: a sparse file on disk (its type comes from the .m4a name).
    const huge = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'voice-import-')), 'huge.m4a')
    fs.closeSync(fs.openSync(huge, 'w'))
    fs.truncateSync(huge, 201 * 1024 * 1024)
    await pick(page, huge)
    const refused = page.getByTestId('voice-import-refused')
    await expect(refused).toBeVisible()
    await expect(refused).toContainText(/200/)
    await expect(refused).not.toContainText(/coupez|split/i)
  })

  test('a file type the door refuses says so on screen', async ({ page }) => {
    await pick(page, { name: 'memo.caf', mimeType: 'audio/x-caf', buffer: Buffer.alloc(2048, 1) })
    await expect(page.getByTestId('voice-import-refused')).toBeVisible()
  })
})
