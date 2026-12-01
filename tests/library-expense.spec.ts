import { test, expect } from '@playwright/test'
import { execFileSync } from 'node:child_process'

/**
 * @writes — Bibliothèque slice C: « Créer la dépense » on a book, and the purchase in the author's history
 * (docs/archive/design/2026-11-30/ReadingList.md §6; scope sheet docs/archive/design/2026-12-01/Bibliotheque.scope.md, [C] lines).
 * Saves for real (a book, its author card, a Fiscal expense): throwaway copy only (`E2E_TARGET=stress`).
 */
const stamp = Date.now().toString(36)
const title = `Zzachat${stamp}`
const author = `Zzvendeur${stamp}`

const sql = (q: string) =>
  execFileSync('docker', ['exec', 'supabase_db_stress', 'psql', '-U', 'postgres', '-At', '-c', q], { stdio: 'pipe' }).toString().trim()

test.describe('Bibliothèque purchase @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })
  let bookId = ''

  test('« Créer la dépense » makes one Fiscal expense paid to the author and the book carries it', async ({ page }) => {
    await page.goto('/atelier/library', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('library-tab')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('library-new').click()
    await expect(async () => {
      await page.getByTestId('book-title').fill(title)
      await expect(page.getByTestId('book-title')).toHaveValue(title)
    }).toPass({ timeout: 30_000 })
    await page.getByTestId('book-author-input').fill(author)
    page.on('dialog', (d) => void d.accept())
    await page.getByTestId('book-save').click()
    await expect(page.getByTestId('book-page')).toBeVisible({ timeout: 30_000 })
    bookId = new URL(page.url()).searchParams.get('book') ?? ''
    await expect(page.getByTestId('book-expense-open')).toBeVisible({ timeout: 30_000 })
    await page.getByTestId('book-expense-open').click()
    await page.getByTestId('book-expense-amount').fill('38')
    await page.getByTestId('book-expense-go').click()
    await expect(page.getByTestId('book-expense')).toContainText('38', { timeout: 30_000 })
    // The button is gone: a book has one purchase.
    await expect(page.getByTestId('book-expense-open')).toHaveCount(0)
    // One expense, in the Documentation category, paid to the author's card.
    expect(sql(`select count(*) from public.expense where libelle = 'Livre : ${title}' and category = 'Documentation & formation' and montant_ttc = 38`)).toBe('1')
    expect(sql(`select count(*) from public.document d join public.expense e on e.id = d.expense_id where d.id = '${bookId}' and e.contact_id = d.contact_id`)).toBe('1')
  })

  test('the author’s card shows the purchase once (Achat · 38 € · 📖 title), not also as a paper', async ({ page }) => {
    test.setTimeout(150_000) // next dev compiles the person page on its first visit
    // The dev auto-login signs the browser in on its first page: open one before asking the API.
    await page.goto('/atelier/library', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('library-tab')).toBeVisible({ timeout: 60_000 })
    const res = await page.request.get(`/api/library?id=${bookId}`)
    const authorId = ((await res.json()) as { book: { authorId: number } }).book.authorId
    await page.goto(`/atelier/contacts?contact=${authorId}`, { waitUntil: 'domcontentloaded' })
    const chip = page.getByTestId('person-tl-chip-purchase')
    await expect(chip).toBeVisible({ timeout: 60_000 })
    await expect(chip).toContainText('1', { timeout: 45_000 })
    await chip.click()
    const row = page.getByTestId('person-tl-row').filter({ hasText: title })
    await expect(row).toHaveCount(1, { timeout: 30_000 })
    await expect(row).toContainText(/Achat|Purchase/)
    await expect(row).toContainText('38')
    await expect(row).toHaveAttribute('href', `/atelier/library?book=${bookId}`)
    // The paper chip does not count the book a second time.
    await expect(page.getByTestId('person-tl-chip-paper')).toContainText('0', { timeout: 30_000 })
  })

  test('phone 375 px: the expense form fits', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 })
    await page.goto('/atelier/library', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('library-tab')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('library-new').click()
    await page.getByTestId('book-title').fill(`${title} phone`)
    await page.getByTestId('book-save').click()
    await expect(page.getByTestId('book-page')).toBeVisible({ timeout: 30_000 })
    await page.getByTestId('book-expense-open').click()
    await expect(page.getByTestId('book-expense-form')).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(overflow).toBe(false)
    for (const id of ['book-expense-go']) {
      const box = await page.getByTestId(id).boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
    }
  })
})
