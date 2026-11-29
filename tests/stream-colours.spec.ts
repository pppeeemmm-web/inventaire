import { test, expect } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — the three stream switches of the day's page (StreamColours.md, step 1), on the throwaway copy only:
 * each item carries its stream by kind, a switch hides only the items of that stream, an item with no stream stays,
 * and the choice is kept on the device. (Not covered here: the line shown on a day left with nothing.)
 */
const psql = (sql: string): string => {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`)
  return r.stdout.trim()
}
const TEAM = "(select id from auth.users where email = 'team.stress@example.test')"

test.describe('Stream colours @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('colour by kind, one switch hides one stream, the choice is kept', async ({ page }) => {
    const stamp = Date.now().toString(36)
    const spark = `Etincelle flux ${stamp}`
    const note = `Note flux ${stamp}`
    const research = `Recherche flux ${stamp}`
    const day = psql(`select ((now() at time zone 'Europe/Paris')::date)::text;`)
    psql(`
      set session_replication_role = replica;
      insert into public.journal_entry (kind, body, author_id) values ('spark', '${spark}', ${TEAM}), ('note', '${note}', ${TEAM});
      insert into public.document (kind, name, storage_path, doc_date, folder, source, mime_type) values
        ('recherche', '${research}', 'research/t-${stamp}.md', '${day}', 'Recherche', 'file', 'text/markdown');
    `)
    try {
      await page.goto('/hub')
      const sw = page.getByTestId('js-streams')
      await expect(sw).toBeVisible({ timeout: 60_000 })
      await expect(sw.getByRole('button')).toHaveCount(3)
      const item = (text: string) => page.getByTestId('js-stream-item').filter({ hasText: text })
      await expect(item(spark)).toHaveAttribute('data-stream', 'creation', { timeout: 45_000 })
      await expect(item(note)).toHaveAttribute('data-stream', 'none')
      await expect(item(research)).toHaveAttribute('data-stream', 'operations')
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)

      // Operations off: the research note goes, the spark and the uncoloured note stay.
      await page.getByTestId('js-stream-operations').click()
      await expect(page.getByTestId('js-stream-operations')).toHaveAttribute('aria-pressed', 'false')
      await expect(item(research)).toHaveCount(0)
      await expect(item(spark)).toHaveCount(1)
      await expect(item(note)).toHaveCount(1)

      // Creation off too: only the uncoloured note is left of the three.
      await page.getByTestId('js-stream-creation').click()
      await expect(item(spark)).toHaveCount(0)
      await expect(item(note)).toHaveCount(1)

      // Kept on the device.
      await page.reload()
      await expect(page.getByTestId('js-stream-operations')).toHaveAttribute('aria-pressed', 'false', { timeout: 60_000 })
      await expect(page.getByTestId('js-stream-creation')).toHaveAttribute('aria-pressed', 'false')
      await expect(item(note)).toHaveCount(1, { timeout: 45_000 })
      await expect(item(research)).toHaveCount(0)

      // Back on: everything returns.
      await page.getByTestId('js-stream-operations').click()
      await page.getByTestId('js-stream-creation').click()
      await expect(item(research)).toHaveCount(1)
      await expect(item(spark)).toHaveCount(1)
    } finally {
      try {
        psql(`set session_replication_role = replica; delete from public.journal_entry where body in ('${spark}', '${note}'); delete from public.document where name = '${research}';`)
      } catch (e) {
        console.warn('stream-colours: test rows left on the copy', e)
      }
    }
  })
})
