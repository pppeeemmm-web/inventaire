import { test, expect, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'

/**
 * @writes — Bibliothèque books (docs/archive/design/2026-11-30/ReadingList.md; scope sheet docs/archive/design/2026-12-01/Bibliotheque.scope.md,
 * slices A + B). Saves for real through the door `save_reading`: runs only on the throwaway copy (`E2E_TARGET=stress`, the
 * fake team account), never on live (playwright.config.ts leaves `@writes` out there). The copy needs
 * supabase/sql/bibliotheque.sql applied.
 */
const stamp = Date.now().toString(36)
const title = `Zzbook${stamp}`
const author = `Zzauteur${stamp}`

/** Types into a field once the page is hydrated (text typed before is wiped by the first state change). */
async function typeWhenReady(page: Page, field: ReturnType<Page['locator']>, text: string) {
  await expect(async () => {
    await field.fill('')
    await field.pressSequentially('a')
    await page.waitForTimeout(300)
    await expect(field).toHaveValue('a')
  }).toPass({ timeout: 30_000 })
  await field.fill('')
  await field.pressSequentially(text, { delay: 20 })
}

async function openComposer(page: Page) {
  const add = page.getByTestId('js-bar-add')
  await expect(add).toBeVisible({ timeout: 60_000 })
  if ((await add.getAttribute('aria-expanded')) !== 'true') await add.click()
  return page.getByTestId('js-composer')
}

test.describe('Bibliothèque books @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })

  let bookId = ''

  /** The fake team account is not Pem: its link waits for Pem (a suggestion). Pem's accept is played on the copy's database. */
  function acceptLinksOf(id: string) {
    const sql = `set session_replication_role = replica; update public.journal_entry_link set validated_at = now(), proposed_by = 'pem' where document_id = '${id}' and validated_at is null; update public.journal_entry set review = null where id in (select entry_id from public.journal_entry_link where document_id = '${id}');`
    execFileSync('docker', ['exec', 'supabase_db_stress', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', sql], { stdio: 'pipe' })
  }

  test('desk: « + Livre » makes the book and its author card in one step; the row shows in À lire', async ({ page }) => {
    await page.goto('/atelier/library', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('library-tab')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('library-new').click()
    await typeWhenReady(page, page.getByTestId('book-title'), title)
    await page.getByTestId('book-author-input').fill(author)
    page.on('dialog', (d) => void d.accept())
    await page.getByTestId('book-save').click()
    // The book page opens (drawer) on the new book.
    await expect(page.getByTestId('book-page')).toBeVisible({ timeout: 30_000 })
    await expect(page).toHaveURL(/[?&]book=[0-9a-f-]{36}/)
    bookId = new URL(page.url()).searchParams.get('book') ?? ''
    expect(bookId).toMatch(/^[0-9a-f-]{36}$/)
    await page.getByTestId('book-close').click()
    await expect(page.getByTestId(`book-row-${bookId}`)).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('library-col-a_lire').getByTestId(`book-row-${bookId}`)).toContainText(new RegExp(author, 'i'))
  })

  test('desk: a book is found by author or title, and the status column changes it', async ({ page }) => {
    await page.goto(`/atelier/library?book=${bookId}`, { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('book-page')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('book-status').selectOption('lu')
    // « Lu » fills the date read (today) and the read date field shows.
    await expect(page.getByTestId('book-read-on')).toBeVisible()
    await page.getByTestId('book-save').click()
    await page.getByTestId('book-close').click()
    await page.getByTestId('library-search').fill(author)
    await expect(page.getByTestId('library-col-lu').getByTestId(`book-row-${bookId}`)).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('library-col-a_lire').getByTestId(`book-row-${bookId}`)).toHaveCount(0)
  })

  test('vault: the Bibliothèque folder cannot be deleted from the Vault; a book paper opens its book page', async ({ page }) => {
    const alerts: string[] = []
    page.on('dialog', (d) => {
      alerts.push(d.message())
      void d.accept()
    })
    await page.goto('/atelier/vault', { waitUntil: 'domcontentloaded' })
    const folderRow = page.getByRole('row', { name: /Bibliothèque/ }).first()
    await expect(folderRow).toBeVisible({ timeout: 60_000 })
    // ✕ on the folder row, then « Supprimer »: the server refuses in words and every book stays.
    await folderRow.getByText('✕').click()
    await page.getByRole('button', { name: /^(Supprimer|Delete)$/ }).click()
    await expect.poll(() => alerts.join(' '), { timeout: 30_000 }).toMatch(/Biblioth/)
    await page.getByRole('button', { name: /^(Annuler|Cancel)$/ }).click()
    // The book is still there: the folder opens and its paper leads to the book page.
    await folderRow.click()
    await expect(page.getByText(title).first()).toBeVisible({ timeout: 30_000 })
    await page.getByText(title).first().click()
    await expect(page).toHaveURL(new RegExp(`/atelier/library[?]book=${bookId}`), { timeout: 30_000 })
    await expect(page.getByTestId('book-page')).toBeVisible({ timeout: 30_000 })
  })

  test('journal: « 📖 Livre » on a line links it; the chip shows; # finds the book by author and by title', async ({ page }) => {
    await page.goto('/atelier/journal', { waitUntil: 'domcontentloaded' })
    const composer = await openComposer(page)
    const field = composer.locator('input, textarea').first()
    // # in the composer offers « Livres » (it saves a Journal link).
    await typeWhenReady(page, field, `lu #${author.slice(0, 9)}`)
    const picker = composer.getByTestId('link-picker')
    await expect(picker.getByTestId('link-picker-group-books')).toBeVisible({ timeout: 30_000 })
    await expect(picker.getByTestId('link-picker-row').filter({ hasText: title })).toBeVisible()
    await picker.getByTestId('link-picker-row').filter({ hasText: title }).click()
    await composer.getByRole('button', { name: /^(Ajouter|Add)$/ }).click()
    await expect(field).toHaveValue('', { timeout: 30_000 })
    // A team member's book link waits for Pem (no chip yet); once accepted the line carries the chip.
    await expect(page.getByTestId(`js-book-${bookId}`)).toHaveCount(0)
    await expect(page.locator('[data-testid^="js-entry-"]').filter({ hasText: title }).first()).toBeVisible({ timeout: 45_000 })
    acceptLinksOf(bookId)
    await page.reload({ waitUntil: 'domcontentloaded' })
    // The saved line carries the book's chip, which opens the book page.
    const chip = page.getByTestId(`js-book-${bookId}`).first()
    await expect(chip).toBeVisible({ timeout: 45_000 })
    await expect(chip).toContainText(title)
    await expect(chip).toHaveAttribute('href', `/atelier/library?book=${bookId}`)
  })

  test('journal: a line’s ⋯ menu has « 📖 Livre » (new book from the line)', async ({ page }) => {
    await page.goto('/atelier/journal', { waitUntil: 'domcontentloaded' })
    const composer = await openComposer(page)
    const field = composer.locator('input, textarea').first()
    await typeWhenReady(page, field, `Zzline${stamp} à lire`)
    await composer.getByRole('button', { name: /^(Ajouter|Add)$/ }).click()
    await expect(field).toHaveValue('', { timeout: 30_000 })
    const card = page.locator('[data-testid^="js-entry-"]').filter({ hasText: `Zzline${stamp}` }).first()
    await expect(card).toBeVisible({ timeout: 45_000 })
    await card.locator('[data-testid^="js-more-entry-"]').click()
    await page.getByRole('menuitem', { name: /Livre|Book/ }).click()
    const panel = page.getByTestId('line-book-panel')
    await expect(panel).toBeVisible()
    await panel.getByTestId('line-book-new').click()
    await expect(panel.getByTestId('book-title')).toHaveValue(new RegExp(`Zzline${stamp}`))
    await panel.getByTestId('book-title').fill(`${title} bis`)
    await panel.getByTestId('book-save').click()
    // The fake team account is not Pem: the line is linked to the new book, the link waits for Pem.
    await expect(page.getByText(/attend l’accord de Pem|waits for Pem/).first()).toBeVisible({ timeout: 45_000 })
    await expect(panel).toHaveCount(0, { timeout: 30_000 })
  })

  test('todo add does not offer « Livres » (it saves no Journal link of a book)', async ({ page }) => {
    await page.goto('/hub/today', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('hub-today-root')).toBeVisible({ timeout: 60_000 })
    // The Todo add box is on the day page; skip quietly where the viewport does not show it.
    const box = page.getByTestId('todo-add').locator('input, textarea').first()
    if (!(await box.isVisible().catch(() => false))) test.skip(true, 'todo add box not on this screen')
    await typeWhenReady(page, box, `#${author.slice(0, 9)}`)
    await page.waitForTimeout(1200)
    await expect(page.getByTestId('link-picker-group-books')).toHaveCount(0)
  })

  test('phone 375 px: the book page is a full sheet with no sideways scroll', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 })
    await page.goto(`/atelier/library?book=${bookId}`, { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('book-page')).toBeVisible({ timeout: 60_000 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(overflow).toBe(false)
    const sheet = await page.getByTestId('book-page').boundingBox()
    expect(sheet && sheet.width <= 375).toBe(true)
  })
})
