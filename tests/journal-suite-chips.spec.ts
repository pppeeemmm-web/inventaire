import { test, expect, type Page } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — a suite drawn under its line (Pem 30/11, the suite under « Lettre à Monsieur Traquandi »):
 * - it shows its own `#` / `@` chips, as a line does (« hover doesn't work for either »): the work (thumbnail, large
 *   preview on hover on the desk, on hold on the phone) and the person chip opening the card; a « Privé » card is left
 *   out for the team, as on a line;
 * - written the same day as its line, it shows once, under the line (« Yes, once only »); on a later day it keeps its
 *   own card on that day and is quoted under its line too; a suite of a suite keeps its card (its quote sits in a card
 *   that is no longer drawn).
 * Throwaway copy only: lines and suites are written straight in the copy's database; the suites link work 1, contact
 * 101 and the private contact 1074; the text names them as Pem types them (« @Name #Title »). Signed in as the team member (the stress e2e login). Desk 1440 and phone 375.
 */
const psql = (sql: string): string => {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`)
  return r.stdout.trim()
}

/** A line `daysAgo` days back and its suite today, the suite linked to work 1, contacts 101 and 1074. */
function lineAndSuite(stamp: string, daysAgo: number): [string, string] {
  const [line, suite] = psql(
    `insert into public.journal_entry (kind, body, event_on, created_at) values
       ('note', 'Lettre ${stamp}', (now() at time zone 'Europe/Paris')::date - ${daysAgo}, now() - interval '10 minutes'),
       ('note', 'Suite ${stamp} @Collector02 #Œuvre test 1', (now() at time zone 'Europe/Paris')::date, now())
     returning id;`,
  ).split('\n').filter(Boolean)
  psql(
    `insert into public.journal_entry_link (entry_id, target_entry_id, relation, proposed_by, validated_at) values (${suite}, ${line}, 'suite', 'pem', now());
     insert into public.journal_entry_link (entry_id, oeuvre_id, relation, proposed_by, validated_at) values (${suite}, 1, 'about', 'pem', now());
     insert into public.journal_entry_link (entry_id, contact_id, relation, proposed_by, validated_at) values (${suite}, 101, 'about', 'pem', now()), (${suite}, 1074, 'about', 'pem', now());`,
  )
  return [line, suite]
}

test.describe('Suites under their line @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.describe.configure({ mode: 'serial' })

  let earlier: [string, string] = ['', '']
  let sameDay: [string, string] = ['', '']
  let chain: [string, string] = ['', '']
  let chainNext = ''

  test.beforeAll(() => {
    expect(psql('select is_private from public."Contact" where "ContactID" = 1074;')).toBe('t') // the « Privé » case is real
    const stamp = `suite-chips-${Date.now().toString(36)}`
    earlier = lineAndSuite(`${stamp}-a`, 2)
    sameDay = lineAndSuite(`${stamp}-b`, 0)
    chain = lineAndSuite(`${stamp}-c`, 0)
    chainNext = psql(`insert into public.journal_entry (kind, body, event_on, created_at) values ('note', 'Suite de suite ${stamp}', (now() at time zone 'Europe/Paris')::date, now() + interval '1 second') returning id;`)
    psql(`insert into public.journal_entry_link (entry_id, target_entry_id, relation, proposed_by, validated_at) values (${chainNext}, ${chain[1]}, 'suite', 'pem', now());`)
  })

  test.afterAll(() => {
    const ids = [...earlier, ...sameDay, ...chain, chainNext].filter(Boolean).join(', ')
    if (!ids) return
    // Past the Journal's append-only guards, copy only (as journal-refresh-on-return.spec.ts).
    psql(`begin; set local session_replication_role = replica; delete from public.journal_entry_link where entry_id in (${ids}); delete from public.journal_entry where id in (${ids}); commit;`)
  })

  async function suiteUnderLine(page: Page, [line, suite]: [string, string]) {
    const card = page.getByTestId(`js-entry-${line}`)
    await expect(card).toBeVisible({ timeout: 45_000 })
    const under = card.getByTestId(`js-suite-under-${suite}`)
    await expect(under).toBeVisible()
    return under
  }

  test('desk: chips under the suite, hover preview; same day once, later day twice', async ({ page }) => {
    test.setTimeout(150_000)
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/atelier/journal')
    for (const pair of [earlier, sameDay]) {
      const under = await suiteUnderLine(page, pair)
      const person = under.getByTestId('js-person-101')
      await expect(person).toBeVisible()
      await expect(person).toHaveAttribute('href', '/atelier/contacts?contact=101')
      await expect(under.getByTestId('js-person-1074')).toHaveCount(0) // « Privé »: not for the team
      await expect(under.locator('a').filter({ has: page.locator('img') })).toHaveCount(1) // the work chip
    }
    // Later day: the suite keeps its own card today. Same day: only under its line.
    await expect(page.getByTestId(`js-entry-${earlier[1]}`)).toBeVisible()
    await expect(page.getByTestId(`js-entry-${sameDay[1]}`)).toHaveCount(0)
    // A chain on one day: the first suite folds under its line, the suite of that suite keeps its own card.
    await expect(page.getByTestId(`js-entry-${chain[0]}`).getByTestId(`js-suite-under-${chain[1]}`)).toBeVisible()
    await expect(page.getByTestId(`js-entry-${chain[1]}`)).toHaveCount(0)
    await expect(page.getByTestId(`js-entry-${chainNext}`)).toBeVisible()

    const under = await suiteUnderLine(page, sameDay)
    const work = under.locator('a').filter({ has: page.locator('img') }).first()
    await work.hover()
    await expect(page.getByTestId('image-loupe')).toBeVisible({ timeout: 5_000 })
    await page.mouse.move(5, 5)
    await expect(page.getByTestId('image-loupe')).toHaveCount(0, { timeout: 5_000 })
  })

  test.describe('phone', () => {
    test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })
    test('375: chips show, the work previews on hold, the same-day suite once, nothing scrolls sideways', async ({ page }) => {
      test.setTimeout(150_000)
      await page.goto('/atelier/journal')
      const under = await suiteUnderLine(page, sameDay)
      await expect(under.getByTestId('js-person-101')).toBeVisible()
      await expect(under.getByTestId('js-person-1074')).toHaveCount(0)
      await expect(page.getByTestId(`js-entry-${sameDay[1]}`)).toHaveCount(0)
      await expect(page.getByTestId(`js-entry-${earlier[1]}`)).toBeVisible()
      const work = under.locator('a').filter({ has: page.locator('img') }).first()
      await expect(work).toBeVisible()
      await under.scrollIntoViewIfNeeded()
      await under.screenshot({ path: test.info().outputPath('suite-375.png') })
      await work.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true, button: 0 })
      await expect(page.getByTestId('image-loupe')).toBeVisible({ timeout: 5_000 })
      await work.dispatchEvent('pointerup', { pointerType: 'touch', isPrimary: true, button: 0 })
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(sideways).toBeLessThanOrEqual(0)
    })
  })
})
