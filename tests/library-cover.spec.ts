import { test, expect, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import sharp from 'sharp'
import { coverNotes, coverTitle, isUnreadable, shapeCoverReading } from '../lib/library/cover-reading'

/**
 * Book cover reader — « 📷 Couverture » in the book form (docs/archive/design/2026-12-01/BookCover.scope.md §1, §6, §7b).
 * Part 1 (no write): the shaping of a reading, and the button on the desk and at 375 / 360 px.
 * Part 2 (@writes, the throwaway copy only — `npm run test:e2e:stress` or STRESS_PORT=… E2E_TARGET=stress): the whole flow with
 * a STAND-IN for the PC robot — the spec finishes the waiting job in the copy's database (what scripts/ai-agent/cover.mjs
 * writes), so nothing here needs Ollama. Needs supabase/sql/ai_job_cover.sql and bibliotheque_cover.sql applied on the copy.
 */
const stamp = Date.now().toString(36)

const psql = (sql: string) =>
  execFileSync('docker', ['exec', 'supabase_db_stress', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-At', '-c', sql], { stdio: 'pipe' }).toString().trim()
const q = (v: string) => v.replace(/'/g, "''")

test.describe('Book cover reading (shaping)', () => {
  test('a job result is reduced to the known keys, capped, with no log or text', () => {
    const r = shapeCoverReading({
      title: '  Le Grand Livre ', subtitle: 'Des pierres', authors: ['A', ' ', 'B', 'C', 'D', 'E'], publisher: 'P'.repeat(300), year: '1988',
      isbn: '978-2-603-01234-5', log: 'secret log', text: 'all text', model: 'x', payload: { key: 'covers/x' },
    })
    expect(Object.keys(r).sort()).toEqual(['authors', 'isbn', 'publisher', 'subtitle', 'title', 'year'])
    expect(r.title).toBe('Le Grand Livre')
    expect(r.authors).toEqual(['A', 'B', 'C', 'D'])
    expect(r.publisher).toHaveLength(160)
    expect(r.isbn).toBe('9782603012345')
    expect(shapeCoverReading({ year: '88', isbn: '12345' })).toMatchObject({ year: null, isbn: null })
    expect(shapeCoverReading(null).title).toBeNull()
    expect(isUnreadable(shapeCoverReading({ publisher: 'P', year: '1988' }))).toBe(true)
    expect(coverTitle(r)).toBe('Le Grand Livre — Des pierres')
    expect(coverNotes(r, 'Autres auteurs')).toBe(`${'P'.repeat(160)} · 1988 · ISBN 9782603012345\nAutres auteurs : B, C, D`)
  })
})

test.describe('Book cover button (read)', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')

  test('desk: « + Livre » has « 📷 Couverture » above the title, 44 px high', async ({ page }) => {
    await page.goto('/atelier/library', { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('library-tab')).toBeVisible({ timeout: 60_000 })
    await page.getByTestId('library-new').click()
    const btn = page.getByTestId('book-cover-btn')
    await expect(btn).toBeVisible()
    const b = await btn.boundingBox()
    const t = await page.getByTestId('book-title').boundingBox()
    expect(b && b.height).toBeGreaterThanOrEqual(44)
    expect(b && t && b.y < t.y).toBe(true)
    await expect(page.getByTestId('book-cover-input')).toHaveAttribute('accept', 'image/*')
  })

  for (const width of [375, 360]) {
    test(`phone ${width} px: the cover button fits, no sideways scroll`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 })
      await page.goto('/atelier/library', { waitUntil: 'domcontentloaded' })
      await expect(page.getByTestId('library-tab')).toBeVisible({ timeout: 60_000 })
      await page.getByTestId('library-new').click()
      await expect(page.getByTestId('book-cover-btn')).toBeVisible()
      const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(over).toBeLessThanOrEqual(0)
    })
  }
})

async function jpeg(width = 600, height = 800, noise = false): Promise<Buffer> {
  if (!noise) return sharp({ create: { width, height, channels: 3, background: '#335577' } }).jpeg().toBuffer()
  return sharp(crypto.randomBytes(width * height * 3), { raw: { width, height, channels: 3 } }).jpeg({ quality: 98 }).toBuffer()
}

/** The PC robot's stand-in: closes the newest waiting cover job. `result` = what cover.mjs writes; null result + `fail` = « trop tard ». */
async function finishCover(page: Page, result: Record<string, unknown> | null, fail?: string): Promise<string> {
  let key = ''
  await expect
    .poll(
      () => {
        const row = psql("select id || '|' || (payload->>'key') from public.ai_job where kind = 'cover' and status = 'waiting' order by id desc limit 1")
        if (row) {
          const [id, k] = row.split('|')
          key = k
          if (fail) psql(`update public.ai_job set status = 'failed', error = '${q(fail)}', done_at = now(), result = '{"log":"stand-in"}' where id = ${id}`)
          else psql(`update public.ai_job set status = 'done', done_at = now(), result = '${q(JSON.stringify({ ...result, model: 'stand-in', log: 'stand-in log' }))}'::jsonb where id = ${id}`)
        }
        return row
      },
      { timeout: 30_000 },
    )
    .not.toBe('')
  void page
  return key
}

const vaultFile = (key: string) => path.join(process.cwd(), 'scripts', 'stress', 'dump', 'r2', 'vault', ...key.split('/'))
const vaultFileOrBin = (key: string) =>
  path.join(process.cwd(), 'scripts', 'stress', 'dump', 'r2', 'vault', 'recycle', new Date().toISOString().slice(0, 10), ...key.split('/'))

async function openNew(page: Page) {
  await page.goto('/atelier/library', { waitUntil: 'domcontentloaded' })
  await expect(page.getByTestId('library-tab')).toBeVisible({ timeout: 60_000 })
  await page.getByTestId('library-new').click()
  await expect(page.getByTestId('book-form')).toBeVisible()
  // Text typed before hydration is wiped by the first state change.
  await expect(async () => {
    await page.getByTestId('book-notes').fill('x')
    await page.waitForTimeout(300)
    await expect(page.getByTestId('book-notes')).toHaveValue('x')
  }).toPass({ timeout: 30_000 })
  await page.getByTestId('book-notes').fill('')
}

async function pick(page: Page, buf?: Buffer) {
  await page.getByTestId('book-cover-input').setInputFiles({ name: 'cover.jpg', mimeType: 'image/jpeg', buffer: buf ?? (await jpeg()) })
}

test.describe('Book cover reader @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })

  const title = `Zzcover${stamp}`
  let bookId = ''
  let firstKey = ''

  test('desk: an empty form is filled from the cover (title, new author marked, notes); nothing saved until Enregistrer; the cover is kept', async ({ page }) => {
    await openNew(page)
    await pick(page)
    await expect(page.getByTestId('book-cover-status')).toHaveAttribute('data-phase', 'reading', { timeout: 30_000 })
    await expect(page.getByTestId('book-cover-thumb')).toBeVisible()
    // PC off: « Lancer le PC » is offered on the desk.
    await expect(page.getByTestId('book-cover-run-pc')).toBeVisible()
    firstKey = await finishCover(page, { title, subtitle: 'Sous-titre', authors: [`Zzauteur${stamp} Cover`, 'Autre Auteur'], publisher: 'Delachaux', year: '1988', isbn: '9782603012345', text: 'tout' })
    expect(firstKey).toMatch(/^covers\/[0-9a-f-]{36}\.avif$/)
    await expect(page.getByTestId('book-cover-status')).toHaveAttribute('data-phase', 'done', { timeout: 30_000 })
    await expect(page.getByTestId('book-title')).toHaveValue(`${title} — Sous-titre`)
    await expect(page.getByTestId('book-author-input')).toHaveValue(`Zzauteur${stamp} Cover`)
    await expect(page.getByTestId('book-cover-new-author')).toBeVisible()
    await expect(page.getByTestId('book-notes')).toHaveValue('Delachaux · 1988 · ISBN 9782603012345\nAutres auteurs : Autre Auteur')
    // The photo was kept in the Vault (stub), transient, and no book exists yet.
    expect(existsSync(vaultFile(firstKey))).toBe(true)
    expect(psql(`select count(*) from public.document where name like '${q(title)}%'`)).toBe('0')
    expect(psql(`select classification from public.storage_object_ledger where object_key = '${firstKey}'`)).toBe('transient')
    // The server made a waiting job → done with its own key as target.
    expect(psql(`select target_id = substr('${firstKey}', 8, 36) from public.ai_job where payload->>'key' = '${firstKey}'`)).toBe('t')
    // Enregistrer: the new author is made by the door, the cover kept.
    page.on('dialog', (d) => void d.accept())
    await page.getByTestId('book-save').click()
    await expect(page.getByTestId('book-page')).toBeVisible({ timeout: 30_000 })
    bookId = new URL(page.url()).searchParams.get('book') ?? ''
    expect(bookId).toMatch(/^[0-9a-f-]{36}$/)
    expect(psql(`select cover_key from public.document where id = '${bookId}'`)).toBe(firstKey)
    expect(psql(`select storage_path is null and source = 'file' from public.document where id = '${bookId}'`)).toBe('t')
    expect(psql(`select classification from public.storage_object_ledger where object_key = '${firstKey}'`)).toBe('linked')
    // The book page shows the cover small, through a signed link (never a hand-built URL).
    const thumb = page.getByTestId('book-cover-thumb')
    await expect(thumb).toBeVisible()
    expect(await thumb.getAttribute('src')).toMatch(/covers\/[0-9a-f-]{36}\.avif/)
    await page.getByTestId('book-close').click()
    await expect(page.getByTestId(`book-row-cover-${bookId}`)).toBeVisible({ timeout: 30_000 })
  })

  test('desk: a typed title is never overwritten; an author that IS an existing card links it (no new card)', async ({ page }) => {
    const cards = psql(`select count(*) from public."Contact"`)
    await openNew(page)
    await page.getByTestId('book-title').fill(`${title} typed`)
    await pick(page)
    await finishCover(page, { title: 'Titre lu', authors: ['Noa Collector02'], publisher: 'X' })
    await expect(page.getByTestId('book-cover-status')).toHaveAttribute('data-phase', 'done', { timeout: 30_000 })
    await expect(page.getByTestId('book-title')).toHaveValue(`${title} typed`)
    await expect(page.getByTestId('book-author-input')).toHaveValue(/Collector02/i)
    await expect(page.getByTestId('book-cover-new-author')).toHaveCount(0)
    await expect(page.getByRole('link', { name: /fiche|card/i }).first()).toBeVisible()
    // Closing a form filled from a cover asks first.
    await page.getByTestId('library-new-form').getByRole('button', { name: /^(Annuler|Cancel)$/ }).click()
    await expect(page.getByRole('dialog').filter({ hasText: /enregistr|unsaved|save/i }).first()).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: /Annuler|Cancel/ }).last().click()
    await page.getByTestId('book-save').click()
    await expect(page.getByTestId('book-page')).toBeVisible({ timeout: 30_000 })
    expect(psql(`select count(*) from public."Contact"`)).toBe(cards)
    expect(psql(`select c."Nom" from public.document d join public."Contact" c on c."ContactID" = d.contact_id where d.name = '${q(title)} typed'`)).toBe('Collector02')
  })

  test('desk: an unreadable cover leaves the fields as they were; a stale job says the PC was off', async ({ page }) => {
    await openNew(page)
    await page.getByTestId('book-title').fill(`${title} unreadable`)
    await pick(page)
    await finishCover(page, { title: null, authors: [], publisher: null, year: null, isbn: null })
    await expect(page.getByTestId('book-cover-status')).toHaveAttribute('data-phase', 'unreadable', { timeout: 30_000 })
    await expect(page.getByTestId('book-title')).toHaveValue(`${title} unreadable`)
    await expect(page.getByTestId('book-notes')).toHaveValue('')
    await expect(page.getByTestId('book-author-input')).toHaveValue('')
    await pick(page)
    await finishCover(page, null, 'trop tard')
    await expect(page.getByTestId('book-cover-status')).toHaveAttribute('data-phase', 'late', { timeout: 30_000 })
  })

  test('desk: an existing book — a new cover alone enables Save, is kept, and the old one goes to the bin', async ({ page }) => {
    await page.goto(`/atelier/library?book=${bookId}`, { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('book-page')).toBeVisible({ timeout: 60_000 })
    await expect(page.getByTestId('book-save')).toBeDisabled()
    await pick(page)
    const second = await finishCover(page, { title: 'Autre titre', authors: ['Quelqu un'], publisher: 'Y' })
    await expect(page.getByTestId('book-cover-status')).toHaveAttribute('data-phase', /done|nothing_new/, { timeout: 30_000 })
    // Fields already filled stay; the cover alone makes the form dirty.
    await expect(page.getByTestId('book-title')).toHaveValue(`${title} — Sous-titre`)
    await expect(page.getByTestId('book-save')).toBeEnabled()
    await page.getByTestId('book-save').click()
    await expect.poll(() => psql(`select cover_key from public.document where id = '${bookId}'`), { timeout: 30_000 }).toBe(second)
    await expect.poll(() => existsSync(vaultFileOrBin(firstKey)) && !existsSync(vaultFile(firstKey)), { timeout: 30_000 }).toBe(true)
    expect(existsSync(vaultFile(second))).toBe(true)
  })

  test('desk: a 6 MB photo gets through (the form shrinks it before sending)', async ({ page }) => {
    const big = await jpeg(2600, 2600, true)
    expect(big.length).toBeGreaterThan(4_500_000)
    await openNew(page)
    await pick(page, big)
    await expect(page.getByTestId('book-cover-status')).toHaveAttribute('data-phase', 'reading', { timeout: 60_000 })
    await finishCover(page, { title: `${title} big`, authors: [] })
    await expect(page.getByTestId('book-cover-status')).toHaveAttribute('data-phase', 'done', { timeout: 30_000 })
  })

  test('the 11th waiting cover is refused (« queue »)', async ({ page }) => {
    const me = psql(`select auth_user_id from public."Contact" where "Nom" = 'Membre' limit 1`)
    psql(`insert into public.ai_job (kind, target_id, payload, requested_by) select 'cover', u::text, jsonb_build_object('key', 'covers/' || u || '.avif'), '${me}' from (select gen_random_uuid() u from generate_series(1, 10)) s`)
    try {
      await openNew(page)
      await pick(page)
      await expect(page.getByTestId('book-cover-status')).toHaveAttribute('data-phase', 'error', { timeout: 30_000 })
    } finally {
      psql(`delete from public.ai_job where kind = 'cover' and status = 'waiting'`)
    }
  })

  test('phone 375 px: the whole flow, no sideways scroll, no « Lancer le PC »', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 })
    await openNew(page)
    await pick(page)
    await expect(page.getByTestId('book-cover-status')).toHaveAttribute('data-phase', 'reading', { timeout: 30_000 })
    await expect(page.getByTestId('book-cover-run-pc')).toHaveCount(0)
    await finishCover(page, { title: `${title} phone`, authors: ['A Name'], publisher: 'Z' })
    await expect(page.getByTestId('book-cover-status')).toHaveAttribute('data-phase', 'done', { timeout: 30_000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })

  test('journal: a line’s « 📖 Livre » form is filled from a cover, keeps the line’s words as the title, and asks before closing', async ({ page }) => {
    await page.goto('/atelier/journal', { waitUntil: 'domcontentloaded' })
    const add = page.getByTestId('js-bar-add')
    await expect(add).toBeVisible({ timeout: 60_000 })
    if ((await add.getAttribute('aria-expanded')) !== 'true') await add.click()
    const composer = page.getByTestId('js-composer')
    const field = composer.locator('input, textarea').first()
    await expect(async () => {
      await field.fill('')
      await field.pressSequentially('a')
      await page.waitForTimeout(300)
      await expect(field).toHaveValue('a')
    }).toPass({ timeout: 30_000 })
    await field.fill('')
    await field.pressSequentially(`Zzcoverline${stamp} à lire`, { delay: 20 })
    await composer.getByRole('button', { name: /^(Ajouter|Add)$/ }).click()
    await expect(field).toHaveValue('', { timeout: 30_000 })
    const card = page.locator('[data-testid^="js-entry-"]').filter({ hasText: `Zzcoverline${stamp}` }).first()
    await expect(card).toBeVisible({ timeout: 45_000 })
    await card.locator('[data-testid^="js-more-entry-"]').click()
    await page.getByRole('menuitem', { name: /Livre|Book/ }).click()
    const panel = page.getByTestId('line-book-panel')
    await panel.getByTestId('line-book-new').click()
    await expect(panel.getByTestId('book-title')).toHaveValue(new RegExp(`Zzcoverline${stamp}`))
    await pick(page)
    await finishCover(page, { title: 'Titre ignoré', authors: [`Zzauteurline${stamp} Cover`], publisher: 'Éditions Z' })
    await expect(page.getByTestId('book-cover-status')).toHaveAttribute('data-phase', 'done', { timeout: 30_000 })
    // The seeded title counts as typed: kept. The author is filled.
    await expect(panel.getByTestId('book-title')).toHaveValue(new RegExp(`Zzcoverline${stamp}`))
    await expect(panel.getByTestId('book-author-input')).toHaveValue(`Zzauteurline${stamp} Cover`)
    // Closing the filled form is asked first (no onDirty before this build).
    await panel.getByRole('button', { name: /^(Fermer|Close)$/ }).last().click()
    await expect(page.getByRole('dialog').filter({ hasText: /enregistr|unsaved|save/i }).first()).toBeVisible()
  })

  test('deleting the book moves its cover to the bin', async ({ page }) => {
    await page.goto(`/atelier/library?book=${bookId}`, { waitUntil: 'domcontentloaded' })
    await expect(page.getByTestId('book-page')).toBeVisible({ timeout: 60_000 })
    const key = psql(`select cover_key from public.document where id = '${bookId}'`)
    expect(key).toMatch(/^covers\//)
    page.on('dialog', (d) => void d.accept())
    await page.getByRole('button', { name: /^(Supprimer le livre|Delete the book|Supprimer|Delete)/ }).first().click()
    await expect.poll(() => psql(`select count(*) from public.document where id = '${bookId}'`), { timeout: 30_000 }).toBe('0')
    await expect.poll(() => existsSync(vaultFileOrBin(key)) && !existsSync(vaultFile(key)), { timeout: 30_000 }).toBe(true)
  })
})
