import { test, expect, type Browser, type Page } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — stream colours, step 2 (docs/archive/design/2026-11-30/StreamDecide.md; scope StreamColours2.scope.md part 3), on the
 * throwaway copy only (stream_mark.sql applied there). A team member, on the phone (375, then 360 px): a colour guessed
 * by the PC shows with its hollow top end and is filtered like any colour; a voice note with no line and a scan carry
 * their own guessed edges (two scans, two edges); a long press opens the picker, their choice waits without moving the
 * colour, and the picker reopens on their waiting change. Pem, on the desk: he sees the waiting change, his click on
 * the edge sets the colour over a guess, a guessed research note is changed by hand, both kept after a reload; the
 * database agrees. Signs in through /login as the copy's fake accounts.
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
/** The PC's guess, as the agent writes it: a `stream` run, then the door (service role on live; the owner here). */
const guess = (target: string, args: string, streams: string) =>
  psql(`with j as (insert into public.ai_job (kind, target_id, status) values ('stream', '${target}', 'done') returning id)
        select public.guess_stream_mark(${args}, array[${streams}], (select id from j))->>'ok';`)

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

async function longPress(page: Page, text: string) {
  const card = page.getByTestId('js-stream-item').filter({ hasText: text }).first()
  await card.scrollIntoViewIfNeeded()
  const box = await card.boundingBox()
  if (!box) throw new Error(`no card for ${text}`)
  const at = { pointerType: 'touch', isPrimary: true, clientX: box.x + box.width / 2, clientY: box.y + 12, bubbles: true }
  await card.dispatchEvent('pointerdown', at)
  await page.waitForTimeout(700)
  await card.dispatchEvent('pointerup', at)
}

const noSideScroll = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test.describe('Stream marks @writes', () => {
  test.skip(!process.env.ATELIER_E2E || process.env.E2E_TARGET !== 'stress', 'Throwaway copy only (npm run test:e2e:stress).')
  test.setTimeout(300_000)

  test('guesses show and filter, a team change waits, Pem sets the colour', async ({ browser }) => {
    const stamp = Date.now().toString(36)
    const guessed = `Note devinée ${stamp}`
    const plain = `Note sans couleur ${stamp}`
    const research = `Recherche couleur ${stamp}`
    const voice = `Voix sans ligne ${stamp}`
    const scanA = `Scan un ${stamp}`
    const scanB = `Scan deux ${stamp}`
    const day = psql(`select ((now() at time zone 'Europe/Paris')::date)::text;`)
    const [aId, bId] = last(
      psql(`
        set session_replication_role = replica;
        with a as (insert into public.journal_entry (kind, body, author_id, event_on) values ('note', '${guessed}', ${uid(ADMIN.email)}, '${day}') returning id),
             b as (insert into public.journal_entry (kind, body, author_id, event_on) values ('note', '${plain}', ${uid(ADMIN.email)}, '${day}') returning id)
        select (select id from a) || ',' || (select id from b);`),
    ).split(',')
    const [rId, vId, sA, sB] = last(
      psql(`
        set session_replication_role = replica;
        with r as (insert into public.document (kind, name, storage_path, doc_date, folder, source, mime_type, notes)
                   values ('recherche', '${research}', 'research/c-${stamp}.md', '${day}', 'Recherche', 'file', 'text/markdown', 'extrait') returning id),
             v as (insert into public.voice_note (user_id, subject, transcript) values (${uid(TEAM.email)}, '${voice}', 'un cadre profond') returning id),
             s1 as (insert into public.document (kind, name) values ('scan', '${scanA}') returning id),
             s2 as (insert into public.document (kind, name) values ('scan', '${scanB}') returning id)
        select (select id from r) || ',' || (select id from v) || ',' || (select id from s1) || ',' || (select id from s2);`),
    ).split(',')
    expect(guess(`entry:${aId}`, `${aId}, null, null`, `'operations'`)).toBe('true')
    expect(guess(`voice:${vId}`, `null, '${vId}', null`, `'creation'`)).toBe('true')
    expect(guess(`document:${sA}`, `null, null, '${sA}'`, `'operations'`)).toBe('true')
    expect(guess(`document:${rId}`, `null, null, '${rId}'`, `'creation'`)).toBe('true')
    try {
      // ── A team member, on the phone ──
      const phone = await signIn(browser, TEAM, { width: 375, height: 812 })
      await phone.goto('/hub')
      const item = (p: Page, text: string) => p.getByTestId('js-stream-item').filter({ hasText: text }).first()
      await expect(item(phone, guessed)).toHaveAttribute('data-stream', 'operations', { timeout: 60_000 })
      await expect(item(phone, guessed)).toHaveAttribute('data-guessed', '1')
      await expect(item(phone, guessed).getByTestId('js-stream-guessed')).toBeVisible()
      await expect(item(phone, plain)).toHaveAttribute('data-stream', 'none')
      // A voice note with no line, and two scans: each its own edge.
      await expect(item(phone, voice)).toHaveAttribute('data-stream', 'creation')
      await expect(item(phone, voice)).toHaveAttribute('data-guessed', '1')
      await expect(item(phone, scanA)).toHaveAttribute('data-stream', 'operations')
      await expect(item(phone, scanB)).toHaveAttribute('data-stream', 'none')
      // A guess is filtered like any colour; an item with none stays.
      await phone.getByTestId('js-stream-operations').click()
      await expect(item(phone, guessed)).toHaveCount(0)
      await expect(item(phone, scanA)).toHaveCount(0)
      await expect(item(phone, scanB)).toHaveCount(1)
      await expect(item(phone, plain)).toHaveCount(1)
      await phone.getByTestId('js-stream-operations').click()
      await expect(item(phone, guessed)).toHaveCount(1)
      // The team member's change waits and leaves the colour alone.
      await longPress(phone, plain)
      await expect(phone.getByTestId('stream-picker')).toBeVisible()
      await expect(phone.getByTestId('stream-picker-none')).toHaveCount(0) // « Aucune couleur » is Pem's
      await phone.screenshot({ path: 'test-results/stream-marks-phone-picker.png' })
      // Kaizen #72: the tap saves at once; the box says it waits for Pem; « Fermer » closes it.
      await phone.getByTestId('stream-picker-business').click()
      await expect(phone.getByTestId('stream-saved')).toContainText(/En attente de Pem|Waiting for Pem/)
      await phone.getByTestId('stream-picker-close').click()
      await expect(phone.getByTestId('stream-picker')).toHaveCount(0)
      await expect(item(phone, plain).getByTestId('js-stream-waiting')).toBeVisible()
      await expect(item(phone, plain)).toHaveAttribute('data-stream', 'none')
      // The picker reopens on their waiting change; « Fermer » changes nothing.
      await longPress(phone, plain)
      await expect(phone.getByTestId('stream-picker-business')).toHaveAttribute('aria-pressed', 'true')
      await expect(phone.getByTestId('stream-saved')).toHaveCount(0)
      await phone.getByTestId('stream-picker-close').click()
      await expect(phone.getByTestId('stream-picker')).toHaveCount(0)
      expect(await noSideScroll(phone)).toBeLessThanOrEqual(1)
      await item(phone, guessed).screenshot({ path: 'test-results/stream-marks-phone-guessed.png' })
      await item(phone, plain).screenshot({ path: 'test-results/stream-marks-phone-waiting.png' })
      await phone.setViewportSize({ width: 360, height: 780 })
      await expect(item(phone, guessed)).toBeVisible()
      expect(await noSideScroll(phone)).toBeLessThanOrEqual(1)
      await phone.context().close()

      // ── Pem, on the desk ──
      const desk = await signIn(browser, ADMIN, { width: 1280, height: 860 })
      await desk.goto('/atelier/journal')
      // Pem sees the team member's waiting change (« proposé par … », the name from the copy's contact card).
      await expect(item(desk, plain).getByTestId('js-stream-waiting')).toBeVisible({ timeout: 60_000 })
      await expect(item(desk, guessed)).toHaveAttribute('data-guessed', '1')
      await item(desk, plain).screenshot({ path: 'test-results/stream-marks-desk-waiting.png' })
      await item(desk, guessed).getByTestId('js-stream-edge').click()
      await expect(desk.getByTestId('stream-picker')).toBeVisible()
      // Each tap saves at once (Kaizen #72); the last lit colour cannot be turned off by a tap.
      // The only one lit cannot be turned off by a tap: marked aria-disabled (and still lit).
      await expect(desk.getByTestId('stream-picker-operations')).toHaveAttribute('aria-disabled', 'true')
      await expect(desk.getByTestId('stream-picker-operations')).toHaveAttribute('aria-pressed', 'true')
      await desk.getByTestId('stream-picker-creation').click() // on
      await desk.getByTestId('stream-picker-operations').click() // off
      await expect(desk.getByTestId('stream-saved')).toContainText(/Création|Creation/)
      await expect(desk.getByTestId('stream-saved')).not.toContainText(/Opérations|Operations/)
      await desk.getByTestId('stream-picker-close').click()
      await expect(item(desk, guessed)).toHaveAttribute('data-stream', 'creation')
      await expect(item(desk, guessed)).not.toHaveAttribute('data-guessed', '1')
      // The research note: its own edge, guessed Création, Opérations added by hand.
      await expect(item(desk, research)).toHaveAttribute('data-stream', 'creation')
      await expect(item(desk, research)).toHaveAttribute('data-guessed', '1')
      await item(desk, research).getByTestId('js-stream-edge').click()
      await desk.getByTestId('stream-picker-operations').click()
      await expect(item(desk, research)).toHaveAttribute('data-stream', 'creation operations')
      // « Annuler » puts back what there was (as Pem's own colour: the guess look is not brought back), then on again.
      await desk.getByTestId('stream-saved-undo').click()
      await expect(item(desk, research)).toHaveAttribute('data-stream', 'creation')
      await expect(desk.getByTestId('stream-saved')).toHaveCount(0)
      await desk.getByTestId('stream-picker-operations').click()
      await desk.getByTestId('stream-picker-close').click()
      await expect(item(desk, research)).toHaveAttribute('data-stream', 'creation operations')
      // Kept: read again from the database. One timing of the stream's read with the colours in it.
      await desk.reload()
      await expect(item(desk, guessed)).toHaveAttribute('data-stream', 'creation', { timeout: 60_000 })
      await expect(item(desk, research)).toHaveAttribute('data-stream', 'creation operations')
      await expect(item(desk, research)).not.toHaveAttribute('data-guessed', '1')
      const t0 = Date.now()
      const res = await desk.request.get('/api/journal/stream?days=5')
      expect(res.ok()).toBe(true)
      console.log(`stream-marks: /api/journal/stream?days=5 answered in ${Date.now() - t0} ms on the copy (next dev)`)
      await item(desk, guessed).screenshot({ path: 'test-results/stream-marks-desk-set.png' })
      await item(desk, research).screenshot({ path: 'test-results/stream-marks-desk-research.png' })
      await desk.context().close()

      // The database agrees: Pem's colours are set, the guesses are history, the team change still waits.
      expect(psql(`select state || ':' || array_to_string(streams, '+') from public.stream_mark where entry_id = ${aId} and removed_at is null;`)).toBe('set:creation')
      expect(psql(`select count(*) from public.stream_mark where entry_id = ${aId} and state = 'guessed' and removed_at is not null;`)).toBe('1')
      expect(psql(`select state || ':' || array_to_string(streams, '+') from public.stream_mark where entry_id = ${bId} and removed_at is null;`)).toBe('waiting:business')
      expect(psql(`select state || ':' || array_to_string(streams, '+') from public.stream_mark where document_id = '${rId}' and removed_at is null;`)).toBe('set:creation+operations')
    } finally {
      try {
        psql(`
          set session_replication_role = replica;
          delete from public.stream_mark where entry_id in (${aId}, ${bId}) or document_id in ('${rId}', '${sA}', '${sB}') or voice_note_id = '${vId}';
          delete from public.ai_job where kind = 'stream' and target_id in ('entry:${aId}', 'document:${rId}', 'document:${sA}', 'voice:${vId}');
          delete from public.journal_entry where id in (${aId}, ${bId});
          delete from public.document where id in ('${rId}', '${sA}', '${sB}');
          delete from public.voice_note where id = '${vId}';
        `)
        // eslint-disable-next-line pem-i18n/no-silent-catch -- not silent: the test says which rows it left on the copy
      } catch (e) {
        console.warn('stream-marks: test rows left on the copy', e)
      }
    }
  })
})
