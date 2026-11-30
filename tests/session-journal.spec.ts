import { test, expect } from '@playwright/test'

test.describe('Session journal tab', () => {
  test.skip(
    !process.env.ATELIER_E2E,
    'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.',
  )

  test('desktop journal opens on the stream', async ({ page }) => {
    await page.goto('/atelier/journal')
    await expect(page.getByTestId('journal-desk')).toBeVisible({ timeout: 45_000 })
  })

  // The `?stream=0` switch was retired (Kaizen #64): an old cookie no longer keeps the old screen.
  test('desktop journal ignores an old journal_stream=0 cookie and opens on the stream', async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: 'journal_stream', value: '0', url: baseURL ?? 'http://localhost:3000' }])
    await page.goto('/atelier/journal?stream=0')
    await expect(page.getByTestId('journal-desk')).toBeVisible({ timeout: 45_000 })
  })

  // A day's work session (Pem « Link from the stream »): `?seance=` opens the dated session surface, with a way back.
  test('desktop journal ?seance=<day> renders the dated session surface and « ← Journal »', async ({ page }) => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
    await page.goto(`/atelier/journal?seance=${today}`)
    await expect(page.getByTestId('session-journal-tab')).toBeVisible({ timeout: 45_000 })
    await expect(page.getByTestId('journal-seance-back')).toHaveAttribute('href', '/atelier/journal')
  })

  // The ways in from the stream (admin, desk): the ⋯ menu always, and « Séance → » on a day with a work session.
  test('desktop stream offers « Séances, jour par jour » and « Séance → » links to ?seance=', async ({ page }) => {
    await page.goto('/atelier/journal')
    await expect(page.getByTestId('journal-desk')).toBeVisible({ timeout: 45_000 })
    await page.getByTestId('journal-desk-more').click()
    await expect(page.getByTestId('journal-seances')).toHaveAttribute('href', /^\/atelier\/journal\?seance=\d{4}-\d{2}-\d{2}$/)
    const open = page.locator('[data-testid^="js-session-open-"]')
    for (const a of await open.all()) await expect(a).toHaveAttribute('href', /^\/atelier\/journal\?seance=\d{4}-\d{2}-\d{2}$/)
  })
})

