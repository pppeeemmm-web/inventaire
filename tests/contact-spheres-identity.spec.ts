import { test, expect, type Page } from '@playwright/test'
import { execFileSync } from 'node:child_process'

/**
 * @writes — Kaizen #71 (Pem 30/11: « this gallery is also the workshop of an artist, so it's a mixed status »), on the
 * throwaway copy only. The card's spheres show under Rôle on the Identité tab, several at once:
 * 1. two spheres set there are saved (contact_tag) and the Relations tab shows the same two;
 * 2. an open sphere draft on Identité stops the card's Save, on Identité, with the existing message;
 * 3. a new card says « Enregistrez d'abord la fiche » there;
 * 4. at 375 px the row fits (no sideways scroll) and its buttons are 44 px tall.
 * The contact's spheres are put back as they were at the end.
 */
const psql = (sql: string) =>
  execFileSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], {
    input: sql, encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  }).trim()

test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')

const CONTACT = 100

async function openEditor(page: Page) {
  await page.goto(`/atelier/contacts?contact=${CONTACT}`)
  await page.getByTestId('person-edit').first().click({ timeout: 45_000 })
  await expect(page.getByTestId('contact-editor-root')).toBeVisible({ timeout: 15_000 })
  return page.getByTestId('contact-tab-identity')
}

test.describe('spheres under Rôle (Kaizen #71) @writes', () => {
  // One worker, in order: the three tests share contact 100 and one before / after pair.
  test.describe.configure({ mode: 'serial' })
  let before = ''
  test.beforeAll(() => {
    before = psql(`select coalesce(string_agg(sphere_id::text, ',' order by sphere_id), '') from contact_tag where contact_id = ${CONTACT};`)
  })
  test.afterAll(() => {
    psql(`delete from contact_tag where contact_id = ${CONTACT};` + (before ? ` insert into contact_tag (contact_id, sphere_id) select ${CONTACT}, unnest('{${before}}'::smallint[]);` : ''))
  })

  test('desk: two spheres set on Identité, the same on Relations; an open draft stops Save on Identité', async ({ page }) => {
    test.setTimeout(180_000)
    await page.setViewportSize({ width: 1280, height: 900 })
    psql(`delete from contact_tag where contact_id = ${CONTACT};`)
    const identity = await openEditor(page)
    const row = identity.getByTestId('contact-identity-spheres-row')
    await expect(row).toContainText(/Sphères — plusieurs possibles|Spheres — several allowed/)
    const spheres = row.getByTestId('contact-identity-spheres')
    await spheres.getByRole('button', { name: /^(Sphères|Spheres)$/ }).click()
    await spheres.getByRole('button', { name: /^(Galerie|Gallery)$/ }).click()
    await spheres.getByRole('button', { name: /^(Artiste|Artist)$/ }).click()
    await spheres.getByRole('button', { name: /^(Enregistrer|Save)$/ }).click()
    await expect(spheres.getByRole('button', { name: /^(Galerie|Gallery)$/ })).toHaveCount(0) // panel closed
    await expect(spheres).toContainText(/Galerie|Gallery/)
    await expect(spheres).toContainText(/Artiste|Artist/)
    expect(psql(`select string_agg(s.key, ',' order by s.key) from contact_tag t join contact_sphere s on s.id = t.sphere_id where t.contact_id = ${CONTACT};`)).toBe('artist,gallery')

    // The Relations copy re-read after the save.
    await page.getByTestId('contact-editor-tab-relations').click()
    const rel = page.getByTestId('contact-tab-relations').getByTestId('person-spheres')
    await expect(rel).toContainText(/Galerie|Gallery/)
    await expect(rel).toContainText(/Artiste|Artist/)

    // An open draft on Identité: the card's Save refuses and stays on Identité.
    await page.getByTestId('contact-editor-tab-identity').click()
    await spheres.getByRole('button', { name: /^(Sphères|Spheres)$/ }).click()
    await spheres.getByRole('button', { name: /^(Musée|Museum|Institution)$/ }).first().click()
    await page.getByTestId('contact-editor-root').getByRole('button', { name: /^(Enregistrer|Save)$/ }).last().click()
    await expect(page.getByText(/Terminez ou annulez d'abord les sphères|Finish or cancel the spheres/)).toBeVisible()
    await expect(page.getByTestId('contact-editor-tab-identity')).toHaveAttribute('aria-selected', 'true')
    await spheres.getByRole('button', { name: /^(Annuler|Cancel)$/ }).click()
    expect(psql(`select count(*) from contact_tag where contact_id = ${CONTACT};`)).toBe('2')
  })

  test('desk: a new card says « save first » under Rôle', async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.goto('/atelier/contacts')
    await page.getByRole('button', { name: /^(\+ Nouveau contact|\+ New contact)$/ }).click({ timeout: 45_000 })
    const row = page.getByTestId('contact-identity-spheres-row')
    await expect(row).toContainText(/Enregistrez d'abord la fiche|Save the card first/)
    await expect(row.getByTestId('contact-identity-spheres')).toHaveCount(0)
  })

  test('375 px: the spheres row fits, its buttons are 44 px', async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 375, height: 812 })
    psql(`delete from contact_tag where contact_id = ${CONTACT}; insert into contact_tag (contact_id, sphere_id) select ${CONTACT}, id from contact_sphere where key in ('gallery', 'artist');`)
    const identity = await openEditor(page)
    const spheres = identity.getByTestId('contact-identity-spheres')
    // The phone page boots with a burst of server calls (dev server compiles them); the sphere read waits its turn.
    await expect(spheres).toContainText(/Galerie|Gallery/, { timeout: 30_000 })
    const edit = spheres.getByRole('button', { name: /^(Sphères|Spheres)$/ })
    expect((await edit.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await edit.click()
    const chip = spheres.getByRole('button', { name: /^(Galerie|Gallery)$/ })
    expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(sideways).toBeLessThanOrEqual(0)
    await identity.getByTestId('contact-identity-spheres-row').screenshot({ path: test.info().outputPath('spheres-375.png') })
    await spheres.getByRole('button', { name: /^(Annuler|Cancel)$/ }).click()
  })
})
