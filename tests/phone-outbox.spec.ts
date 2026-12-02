import { test, expect, type Page } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — the phone outbox (docs/archive/design/2026-11-29/PhoneOutbox.md): with « Garder les envois jusqu'au Wi-Fi » on, a
 * written line waits on the phone; « Envoyer » sends it once; a forced resend of the same one-time id writes nothing more;
 * a line written for yesterday lands on yesterday. Throwaway copy only (`@writes`): the database is read through
 * `docker exec supabase_db_stress psql` (the copy's container), never the live one.
 */
const stamp = Date.now().toString(36)

function psql(sql: string): string {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA'], { input: sql, encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' } })
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`)
  return r.stdout.trim()
}
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`
const countBody = (body: string) => Number(psql(`select count(*) from public.journal_entry where body = ${lit(body)}`))

function parisDay(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

async function openHub(page: Page, path: string) {
  await page.goto(path)
  await expect(page.getByTestId('hub-today-root')).toBeVisible({ timeout: 60_000 })
}

async function writeLine(page: Page, body: string) {
  await page.getByTestId('phone-bar-write').click({ position: { x: 28, y: 8 } })
  await expect(page.getByTestId('day-write-sheet')).toBeVisible({ timeout: 45_000 })
  const box = page.getByTestId('day-write-body')
  await expect(async () => {
    await box.fill(body)
    await expect(box).toHaveValue(body)
  }).toPass({ timeout: 20_000 })
  await page.getByTestId('day-write-save').click()
  await expect(page.getByTestId('day-write-sheet')).toHaveCount(0, { timeout: 20_000 })
}

test.describe('Phone outbox @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('held while the switch is on, sent once on « Envoyer », a forced resend writes nothing more', async ({ page }) => {
    const body = `outbox today ${stamp}`
    await openHub(page, `/hub?day=${parisDay(0)}`)

    // The switch, from ☰ (≥44 px row).
    await page.getByTestId('phone-menu-open').click()
    const sw = page.getByTestId('outbox-hold')
    await expect(sw).toBeVisible({ timeout: 45_000 })
    expect((await sw.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    await page.getByTestId('outbox-hold-input').check()
    await page.getByTestId('phone-menu-close').click()
    await expect(page.getByTestId('outbox-bar')).toBeVisible()

    await writeLine(page, body)
    await expect(page.getByTestId('outbox-count')).toHaveText(/1 en attente|1 waiting/, { timeout: 15_000 })
    // Nothing leaves on its own: the sender's open / online / minute runs all stop while held.
    await page.reload()
    await expect(page.getByTestId('outbox-count')).toHaveText(/1 en attente|1 waiting/, { timeout: 60_000 })
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await page.waitForTimeout(3000)
    expect(countBody(body)).toBe(0)

    // « Envoyer »: ≥44 px, sends once.
    const send = page.getByTestId('outbox-send')
    expect((await send.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    await send.click()
    await expect.poll(() => countBody(body), { timeout: 30_000 }).toBe(1)
    await expect(page.getByTestId('outbox-count')).toHaveText(/gardés|held/, { timeout: 15_000 })
    const row = psql(`select client_id || '|' || event_on from public.journal_entry where body = ${lit(body)}`)
    const [clientId, day] = row.split('|')
    expect(clientId).toMatch(/^[0-9a-f-]{36}$/)
    expect(day).toBe(parisDay(0))

    // Forced resend: the same one-time id put back in the outbox (as after a lost answer), then « Envoyer » again.
    await page.evaluate(
      ({ id, body, day }) =>
        new Promise<void>((resolve, reject) => {
          const req = indexedDB.open('pem-capture-queue-v1', 1)
          req.onerror = () => reject(req.error)
          req.onsuccess = () => {
            const tx = req.result.transaction('captures', 'readwrite')
            tx.objectStore('captures').put({ id, kind: 'entry', fields: { day, kind: 'spark', body }, blob: null, blobName: '', createdAt: Date.now(), tries: 0, error: null })
            tx.oncomplete = () => {
              req.result.close()
              window.dispatchEvent(new Event('pem-capture-queue'))
              resolve()
            }
            tx.onerror = () => reject(tx.error)
          }
        }),
      { id: clientId, body, day },
    )
    await expect(page.getByTestId('outbox-count')).toHaveText(/1 en attente|1 waiting/, { timeout: 15_000 })
    await page.getByTestId('outbox-send').click()
    await expect(page.getByTestId('outbox-count')).toHaveText(/gardés|held/, { timeout: 30_000 })
    expect(countBody(body)).toBe(1)

    // No horizontal scroll at 375 px with the bar shown.
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)
  })

  test('a line written for yesterday while held lands on yesterday when sent today', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('pem-outbox-hold', '1'))
    const yesterday = parisDay(-1)
    const body = `outbox yesterday ${stamp}`
    await openHub(page, `/hub?day=${yesterday}`)
    await expect(page.getByTestId('hub-today-date')).toHaveAttribute('data-day', yesterday)
    await writeLine(page, body)
    await expect(page.getByTestId('outbox-count')).toHaveText(/1 en attente|1 waiting/, { timeout: 15_000 })
    expect(countBody(body)).toBe(0)

    // Sent from today's page.
    await openHub(page, `/hub?day=${parisDay(0)}`)
    await page.getByTestId('outbox-send').click()
    await expect.poll(() => countBody(body), { timeout: 30_000 }).toBe(1)
    expect(psql(`select event_on from public.journal_entry where body = ${lit(body)}`)).toBe(yesterday)
  })

  test('switch off: a line is sent at once, nothing waits', async ({ page }) => {
    await page.addInitScript(() => localStorage.removeItem('pem-outbox-hold'))
    const body = `outbox direct ${stamp}`
    await openHub(page, `/hub?day=${parisDay(0)}`)
    await expect(page.getByTestId('outbox-bar')).toHaveCount(0)
    await writeLine(page, body)
    await expect.poll(() => countBody(body), { timeout: 30_000 }).toBe(1)
    await expect(page.getByTestId('outbox-bar')).toHaveCount(0)
  })
})
