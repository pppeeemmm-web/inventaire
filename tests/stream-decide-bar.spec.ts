import { test, expect, type Browser, type Page } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — stream colours, step 2, parts 4–5 (scope StreamColours2.scope.md), on the throwaway copy only:
 * « À décider » holds a team member's colour change: the phone badge counts it, Pem accepts it, the edge turns for
 * everyone. Bureau IA lists the PC's guesses (folded), with why, and « Changer » sets the colour — once the AI desk places
 * the piece (second test).
 * The bar pinned at the top of the stream (Kaizen #44): desk — it stays while the pane scrolls, days stick under it,
 * « ↑ » returns to today (also after a jump to a past day), « + » opens today's writing box; phone — switches and
 * « ↑ » under the header, at 375 and 360 px, no sideways scroll.
 */
const psql = (sql: string): string => {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`)
  return r.stdout.trim()
}
const last = (out: string) => out.split('\n').pop() as string
const ADMIN = { email: 'pem.stress@example.test', password: 'stress-admin-2026' }
const TEAM = { email: 'team.stress@example.test', password: 'stress-team-2026' }
const uid = (email: string) => `(select id from auth.users where email = '${email}')`

async function signIn(browser: Browser, who: typeof ADMIN, viewport: { width: number; height: number }): Promise<Page> {
  const ctx = await browser.newContext({ viewport, isMobile: viewport.width < 768, hasTouch: viewport.width < 768 })
  const page = await ctx.newPage()
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(who.email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(who.password)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await page.waitForURL(/atelier|hub/, { timeout: 60_000 })
  return page
}
const noSideScroll = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const item = (p: Page, text: string) => p.getByTestId('js-stream-item').filter({ hasText: text }).first()

test.describe('Stream colours — À décider, Bureau IA, the bar @writes', () => {
  test.skip(!process.env.ATELIER_E2E || process.env.E2E_TARGET !== 'stress', 'Throwaway copy only (npm run test:e2e:stress).')
  test.setTimeout(300_000)

  test('a team colour is decided, the bar stays and goes back to today', async ({ browser }) => {
    const stamp = Date.now().toString(36)
    const asked = `Note proposée ${stamp}`
    const written = `Écrit depuis la barre ${stamp}`
    const day = psql(`select ((now() at time zone 'Europe/Paris')::date)::text;`)
    const aId = last(
      psql(`
        set session_replication_role = replica;
        insert into public.journal_entry (kind, body, author_id, event_on) values ('note', '${asked}', ${uid(ADMIN.email)}, '${day}') returning id;`),
    )
    // The team member's change, as their door writes it.
    psql(`insert into public.stream_mark (entry_id, streams, state, set_by) values (${aId}, array['business'], 'waiting', ${uid(TEAM.email)});`)
    try {
      // ── Pem on the phone: the badge counts the colour, « À décider » holds it, he accepts ──
      const phone = await signIn(browser, ADMIN, { width: 375, height: 812 })
      await phone.goto('/hub')
      await expect(phone.getByTestId('journal-phone-decide')).toBeVisible({ timeout: 60_000 })
      // The pinned row under the header: switches + « ↑ » fit; no sideways scroll at 375 and 360 px.
      await expect(phone.getByTestId('js-stream-bar')).toBeVisible()
      await expect(phone.getByTestId('js-stream-operations')).toContainText('Opér.')
      expect(await noSideScroll(phone)).toBeLessThanOrEqual(1)
      await phone.mouse.wheel(0, 1500)
      await expect(phone.getByTestId('js-bar-top')).toBeVisible({ timeout: 10_000 })
      const head = await phone.getByTestId('journal-phone-header').boundingBox()
      const bar = await phone.getByTestId('js-stream-bar').boundingBox()
      expect(bar && head ? Math.abs(bar.y - (head.y + head.height)) : 99).toBeLessThanOrEqual(2) // pinned right under the header
      await phone.setViewportSize({ width: 360, height: 780 })
      expect(await noSideScroll(phone)).toBeLessThanOrEqual(1)
      await phone.getByTestId('js-bar-top').click()
      await expect.poll(() => phone.evaluate(() => window.scrollY), { timeout: 10_000 }).toBeLessThan(50)
      await phone.setViewportSize({ width: 375, height: 812 })
      await phone.goto('/hub/fil')
      const fold = phone.getByTestId('ti-fold-colours')
      await expect(fold).toBeVisible({ timeout: 60_000 })
      const markId = psql(`select id from public.stream_mark where entry_id = ${aId} and state = 'waiting' and removed_at is null;`)
      const card = phone.getByTestId(`ti-colour-${markId}`)
      await expect(card).toContainText(asked)
      await card.screenshot({ path: 'test-results/stream-decide-colour.png' })
      await phone.getByTestId(`ti-colour-accept-${markId}`).click()
      await expect(card).toHaveCount(0, { timeout: 30_000 })
      expect(psql(`select state || ':' || array_to_string(streams, '+') from public.stream_mark where entry_id = ${aId} and removed_at is null;`)).toBe('set:business')
      await phone.context().close()

      // ── The team member sees the colour Pem accepted ──
      const team = await signIn(browser, TEAM, { width: 375, height: 812 })
      await team.goto('/hub')
      await expect(item(team, asked)).toHaveAttribute('data-stream', 'business', { timeout: 60_000 })
      await team.context().close()

      // ── Pem on the desk ──
      const desk = await signIn(browser, ADMIN, { width: 1280, height: 860 })

      // ── The desk bar (Kaizen #44) ──
      await desk.goto('/atelier/journal')
      const pane = desk.getByTestId('journal-desk-stream')
      const deskBar = desk.getByTestId('js-stream-bar')
      await expect(deskBar).toBeVisible({ timeout: 60_000 })
      await expect(desk.getByTestId('js-bar-today')).toBeVisible()
      const top0 = (await deskBar.boundingBox())?.y ?? 0
      await pane.evaluate((el) => el.scrollBy(0, 1600))
      await expect(desk.getByTestId('js-bar-top')).toBeVisible({ timeout: 10_000 })
      expect(Math.abs(((await deskBar.boundingBox())?.y ?? 0) - top0)).toBeLessThanOrEqual(2) // it stays
      // A day divider stuck at the top sits under the bar, never behind it.
      const stuck = await desk.evaluate(() => {
        const bar = document.querySelector('[data-testid="js-stream-bar"]')!.getBoundingClientRect()
        const ds = [...document.querySelectorAll('[data-testid^="js-divider-"]')].map((d) => d.getBoundingClientRect()).filter((r) => r.bottom > bar.top && r.top < bar.bottom + 4)
        return { barBottom: bar.bottom, tops: ds.map((r) => r.top) }
      })
      for (const t of stuck.tops) expect(t).toBeGreaterThanOrEqual(stuck.barBottom - 1)
      await desk.screenshot({ path: 'test-results/stream-bar-desk.png' })
      await desk.getByTestId('js-bar-top').click()
      await expect.poll(() => pane.evaluate((el) => el.scrollTop), { timeout: 10_000 }).toBeLessThan(50)
      // « + » opens today's writing box in the bar; a line written there lands on today.
      await desk.getByTestId('js-bar-add').click()
      const composer = desk.getByTestId('js-composer')
      await expect(composer).toBeVisible()
      await composer.locator('input, textarea').first().fill(written)
      // Closed with « × » and opened again: the text typed is still there.
      await desk.getByTestId('js-bar-add').click()
      await expect(composer).toBeHidden()
      await desk.getByTestId('js-bar-add').click()
      await expect(composer.locator('input, textarea').first()).toHaveValue(written)
      await composer.getByRole('button', { name: /^(Ajouter|Add)$/ }).click()
      await expect(desk.getByTestId(`js-day-${day}`)).toContainText(written, { timeout: 30_000 })
      // A jump to a past day: its divider shows below the bar; « ↑ » brings today back.
      const past = psql(`select ((now() at time zone 'Europe/Paris')::date - 40)::text;`)
      await desk.locator('input[type="date"]').fill(past)
      await expect(desk.getByTestId('js-newer').or(desk.getByTestId(`js-day-${past}`)).first()).toBeVisible({ timeout: 30_000 })
      await desk.getByTestId('js-bar-top').click()
      await expect(desk.getByTestId(`js-day-${day}`)).toBeVisible({ timeout: 30_000 })
      await expect(desk.getByTestId('js-newer')).toHaveCount(0)
      await desk.context().close()
    } finally {
      try {
        psql(`
          set session_replication_role = replica;
          delete from public.stream_mark where entry_id = ${aId};
          delete from public.journal_entry where id = ${aId} or body = '${written}';
        `)
        // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: the test says which rows it left on the copy
      } catch (e) {
        console.warn('stream-decide-bar: test rows left on the copy', e)
      }
    }
  })

  // The guesses' review (components/atelier/ai/StreamGuesses.tsx) is placed inside Bureau IA's « À vérifier » by the AI
  // desk rebuild (Kaizen #52); until it is there, this test says so and skips.
  test('Bureau IA: the guesses fold, why, colours changed inline (then it leaves the list), « Vu », « Tout est vu »', async ({ browser }) => {
    const stamp = Date.now().toString(36)
    const guessed = `Note devinée bureau ${stamp}`
    const day = psql(`select ((now() at time zone 'Europe/Paris')::date)::text;`)
    const gId = last(psql(`set session_replication_role = replica;
      insert into public.journal_entry (kind, body, author_id, event_on) values ('note', '${guessed}', ${uid(ADMIN.email)}, '${day}') returning id;`))
    const job = last(psql(`insert into public.ai_job (kind, target_id, status, done_at, result) values ('stream', 'entry:${gId}', 'done', now(),
      '{"streams":["operations"],"sure":0.9,"why":"words about the app","by":"model","mark":"written"}'::jsonb) returning id;`))
    expect(psql(`select public.guess_stream_mark(${gId}, null, null, array['operations'], ${job})->>'ok';`)).toBe('true')
    // Two more guesses for « Vu » and « Tout est vu »: [entry id, job id].
    const extra: Array<[string, string]> = [1, 2].map((n) => {
      const e = last(psql(`set session_replication_role = replica;
        insert into public.journal_entry (kind, body, author_id, event_on) values ('note', 'Note devinée ${n} ${stamp}', ${uid(ADMIN.email)}, '${day}') returning id;`))
      const j = last(psql(`insert into public.ai_job (kind, target_id, status, done_at, result) values ('stream', 'entry:${e}', 'done', now(),
        '{"streams":["creation"],"sure":0.9,"why":"words about painting","by":"model","mark":"written"}'::jsonb) returning id;`))
      expect(psql(`select public.guess_stream_mark(${e}, null, null, array['creation'], ${j})->>'ok';`)).toBe('true')
      return [e, j]
    })
    try {
      const desk = await signIn(browser, ADMIN, { width: 1280, height: 860 })
      await desk.goto('/atelier/ai')
      const guesses = desk.getByTestId('ai-desk-guesses')
      const placed = await guesses.waitFor({ timeout: 20_000 }).then(() => true, () => false)
      test.skip(!placed, 'StreamGuesses is not placed in Bureau IA yet (the AI desk rebuild places it).')
      expect(await guesses.evaluate((d) => (d as HTMLDetailsElement).open)).toBe(false) // starts folded
      await guesses.locator('summary').click()
      const row = desk.getByTestId(`ai-guess-${job}`)
      await expect(row).toContainText(guessed)
      await expect(row).toContainText('words about the app')
      // Kaizen #72: the colours on the row are the control; each tap saves at once. The last lit colour cannot be
      // turned off by a tap (« Aucune couleur » is its own button).
      await expect(desk.getByTestId(`ai-guess-chip-${job}-operations`)).toHaveAttribute('aria-disabled', 'true')
      await expect(desk.getByTestId(`ai-guess-chip-${job}-operations`)).toHaveAttribute('aria-pressed', 'true')
      await desk.getByTestId(`ai-guess-chip-${job}-creation`).click()
      await expect(desk.getByTestId(`ai-guess-saved-${job}`)).toContainText(/Création \+ Opérations|Creation \+ Operations/)
      await desk.getByTestId(`ai-guess-chip-${job}-operations`).click()
      await expect(desk.getByTestId(`ai-guess-saved-${job}`)).toContainText(/Création|Creation/)
      await expect(desk.getByTestId(`ai-guess-saved-${job}`)).not.toContainText(/Opérations|Operations/)
      await expect(desk.getByTestId(`ai-guess-changed-${job}`)).toBeVisible() // « deviné : Opérations »
      // A change counts as reviewed (Kaizen #70): the row leaves a few seconds after the last tap, the colour is Pem's.
      await expect(row).toBeHidden({ timeout: 30_000 })
      expect(psql(`select state || ':' || array_to_string(streams, '+') from public.stream_mark where entry_id = ${gId} and removed_at is null;`)).toBe('set:creation')
      expect(psql(`select decision from public.ai_job where id = ${job};`)).toBe('accepted')
      // « Vu » on one more guess, then « Tout est vu » on the rest shown: both leave the list, their colours stay.
      for (const [, j] of extra) await expect(desk.getByTestId(`ai-guess-${j}`)).toBeVisible()
      await desk.getByTestId(`ai-guess-seen-${extra[0][1]}`).click()
      await expect(desk.getByTestId(`ai-guess-${extra[0][1]}`)).toBeHidden({ timeout: 30_000 })
      await desk.getByTestId('ai-guess-all-seen').click()
      await expect(desk.getByTestId(`ai-guess-${extra[1][1]}`)).toBeHidden({ timeout: 30_000 })
      expect(psql(`select count(*) from public.ai_job where id in (${extra.map((x) => x[1]).join(',')}) and decision = 'accepted';`)).toBe('2')
      expect(psql(`select count(*) from public.stream_mark where entry_id in (${extra.map((x) => x[0]).join(',')}) and removed_at is null;`)).toBe('2')
      await desk.context().close()
    } finally {
      try {
        psql(`set session_replication_role = replica;
          delete from public.stream_mark where entry_id = ${gId}; delete from public.ai_job where id = ${job}; delete from public.journal_entry where id = ${gId};
          delete from public.stream_mark where entry_id in (${extra.map((x) => x[0]).join(',')});
          delete from public.ai_job where id in (${extra.map((x) => x[1]).join(',')});
          delete from public.journal_entry where id in (${extra.map((x) => x[0]).join(',')});`)
        // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: the test says which rows it left on the copy
      } catch (e) {
        console.warn('stream-decide-bar: test rows left on the copy', e)
      }
    }
  })
})
