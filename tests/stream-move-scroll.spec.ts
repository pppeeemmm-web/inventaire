import { test, expect } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — « Placer sur un autre jour » and the continuous stream, on the throwaway copy only (StreamTiers.md, 29/11):
 * the day field starts empty and « Placer » waits for it; a move to a day not shown opens the stream there and rings
 * the entry; the message names the day and stays until OK; scrolling up reads the newer days again, up to today.
 */
const psql = (sql: string): string => {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`)
  return r.stdout.trim()
}
const TEAM = "(select id from auth.users where email = 'team.stress@example.test')"

test.describe('Stream move and scroll @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('move to a day not shown → there, ringed, message kept → scroll up to today', async ({ page }) => {
    test.setTimeout(240_000)
    const stamp = Date.now().toString(36)
    const tag = `Flux ${stamp}`
    const today = psql(`select ((now() at time zone 'Europe/Paris')::date)::text;`)
    const ago = (n: number) => new Date(Date.parse(`${today}T12:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10)
    // One entry to move (today) and fillers on the days between its new place (50 days ago) and today.
    const fillers = [45, 30, 20, 12, 5]
    const ids = psql(`
      set session_replication_role = replica;
      insert into public.journal_entry (kind, body, event_on, author_id) values
        ('note', 'A placer ${tag}', '${today}', ${TEAM})
        ${fillers.map((n) => `, ('note', 'Jour ${n} ${tag}', '${ago(n)}', ${TEAM})`).join('')}
      returning id;
    `)
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => /^\d+$/.test(l))
    const movedId = ids[0]
    expect(ids).toHaveLength(1 + fillers.length)
    try {
      await page.goto('/hub')
      const card = page.getByTestId(`js-entry-${movedId}`)
      await expect(card).toBeVisible({ timeout: 60_000 })

      // The panel: one empty day field, « Placer » greyed until a day is chosen; no month / year choice.
      await page.getByTestId(`js-more-entry-${movedId}`).click()
      await page.getByRole('menuitem', { name: 'Placer sur un autre jour' }).click()
      const panel = page.getByTestId(`js-move-${movedId}`)
      await expect(panel.locator('select')).toHaveCount(0)
      const field = page.getByTestId(`js-move-day-${movedId}`)
      await expect(field).toHaveValue('')
      const go = page.getByTestId(`js-move-go-${movedId}`)
      await expect(go).toBeDisabled()
      await field.fill(ago(50))
      await expect(go).toBeEnabled()
      await go.click()

      // Stored on that day, precision day.
      await expect.poll(() => psql(`select event_on::text || '|' || event_precision from public.journal_entry where id = ${movedId};`), { timeout: 30_000 }).toBe(`${ago(50)}|day`)

      // The stream opens on that day and shows the entry there; the message names the day and is still up after 15 s.
      await expect(page.getByTestId(`js-day-${ago(50)}`).getByTestId(`js-entry-${movedId}`)).toBeVisible({ timeout: 45_000 })
      const msg = page.locator('.pem-toast').filter({ hasText: 'Placée le' })
      await expect(msg).toBeVisible()
      const longDay = new Date(`${ago(50)}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
      await expect(msg).toContainText(longDay)
      await page.waitForTimeout(15_000)
      await expect(msg).toBeVisible()
      await msg.getByRole('button', { name: 'OK' }).click()
      await expect(msg).toHaveCount(0)

      // Scrolling up reads the newer days again, without a gap, up to today. No pinch.
      for (const n of [...fillers].reverse()) {
        const day = page.getByTestId(`js-day-${ago(n)}`)
        for (let i = 0; i < 20 && !(await day.count()); i++) {
          await page.mouse.wheel(0, -1500)
          await page.waitForTimeout(400)
        }
        await expect(day).toHaveCount(1, { timeout: 30_000 })
        await expect(day).toContainText(`Jour ${n} ${tag}`)
      }
      for (let i = 0; i < 20 && (await page.getByTestId('js-newer').count()); i++) {
        await page.mouse.wheel(0, -1500)
        await page.waitForTimeout(400)
      }
      await expect(page.getByTestId('js-newer')).toHaveCount(0, { timeout: 30_000 })
      await expect(page.getByTestId(`js-day-${today}`)).toHaveCount(1)
      // The old day no longer holds the entry (today stays: it is always shown).
      await expect(page.getByTestId(`js-day-${today}`).getByTestId(`js-entry-${movedId}`)).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    } finally {
      psql(`
        set session_replication_role = replica;
        delete from public.journal_entry_day_change where entry_id in (${ids.join(',')});
        delete from public.journal_entry where id in (${ids.join(',')});
      `)
    }
  })
})
