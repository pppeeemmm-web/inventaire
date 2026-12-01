import { test, expect, type Page } from '@playwright/test'
import fs from 'node:fs'
import { ADMIN, parisDay, psql, signIn, uidOf, wipe } from './helpers/journal-copy'

/**
 * @writes — ideas and works found by typing (commit 482248a, Kaizen #76 / #81; a8c106c for the work search), on the
 * throwaway copy only (npm run test:e2e:stress):
 *  - the Journal entry form's « Idée » field (IdeaCombobox, on the day's session page): « chaim » finds « Chaïm … »,
 *    a row says what the idea is about, Enter picks, × clears, a word with no match says so, Escape closes the list
 *  - an idea chip whose idea has no glimpse and no cover opens no card on hover (a title-only card repeats the chip), nor
 *    one whose only text is an import / origin line; an idea with a glimpse still does (control)
 *  - the `#` picker finds an idea by an accent-less word and a work by an accent-less word (search_work_titles — the
 *    copy lacks that SQL until it is applied: this spec applies supabase/sql/search_work_titles.sql first; it is
 *    `create or replace`, so it can run twice)
 * Desk 1440 for the hover card (a mouse gesture); the combobox and the `#` picker also at 375.
 */
test.describe('Ideas and works by typing @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')

  // The seeded ideas / work are shared by the tests: one worker runs the file (beforeAll / afterAll run once per worker).
  test.describe.configure({ mode: 'serial' })

  const stamp = Date.now().toString(36)
  const ideaTok = `zzchaim${stamp}` // typed, no accent
  const workTok = `zzeglise${stamp}`
  const ideas = {
    glimpse: { id: '', title: `Zzchaïm${stamp} Soutine et l’oblique`, description: 'Une lumière rasante sur la viande' },
    bare: { id: '', title: `Zznu${stamp} sans résumé`, description: null as string | null },
    origin: { id: '', title: `Zzorigine${stamp} venue d’ailleurs`, description: 'Venue d’un rappel du 12 novembre' },
  }
  const workId = 880_000 + Math.floor(Math.random() * 9_000)
  const workTitle = `Zzéglise${stamp} de nuit`
  const entries: string[] = []

  test.beforeAll(() => {
    // The copy lacks the work-search door until the SQL is applied (idempotent: create or replace + revoke / grant).
    psql(fs.readFileSync('supabase/sql/search_work_titles.sql', 'utf8'))
    expect(psql(`select to_regprocedure('public.search_work_titles(text,integer)') is not null;`)).toBe('t')
    const q = (s: string | null) => (s == null ? 'null' : `'${s.replace(/'/g, "''")}'`)
    for (const i of Object.values(ideas)) {
      i.id = psql(`insert into public.concept (titre, description, created_by) values (${q(i.title)}, ${q(i.description)}, '${uidOf(ADMIN.email)}') returning id;`).split('\n')[0]
    }
    wipe(`insert into public."Oeuvres" ("OeuvreID", "Titre", is_public) values (${workId}, ${q(workTitle)}, false);`)
  })

  test.afterAll(() => {
    const real = Object.values(ideas).map((i) => i.id).filter(Boolean)
    const ids = real.length ? real.map((id) => `'${id}'`).join(',') : "'00000000-0000-0000-0000-000000000000'"
    if (entries.length) wipe(`delete from public.journal_entry_link where entry_id in (${entries.join(',')}); delete from public.journal_entry where id in (${entries.join(',')});`)
    wipe(`delete from public.journal_entry_link where concept_id in (${ids}); delete from public.concept where id in (${ids}); delete from public."Oeuvres" where "OeuvreID" = ${workId} and "Titre" = '${workTitle.replace(/'/g, "''")}';`)
  })

  const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

  /* ── the entry form's « Idée » field ─────────────────────────────────────────────────────────────── */
  // The entry form with « Idée » is the day's session page (desk only: `?seance=` is not drawn on a phone). The phone's own
  // idea field is the « Capture inspiration » page (/atelier/capture?mode=inspiration): same IdeaCombobox.
  const FIELDS = [
    { name: 'desk — entry form', width: 1440, height: 900, testId: 'journal-entry-concept' },
    { name: 'phone375 — capture inspiration', width: 375, height: 812, testId: 'capture-inspiration-idea' },
  ]
  for (const vp of FIELDS) {
    test(`the « Idée » field is an IdeaCombobox: typing, Enter, × — ${vp.name}`, async ({ browser }) => {
      test.setTimeout(240_000)
      const page = await signIn(browser, vp)
      if (vp.width >= 768) {
        await page.goto(`/atelier/journal?seance=${parisDay()}`)
        await expect(page.getByTestId('session-journal-tab')).toBeVisible({ timeout: 60_000 })
        await page.getByTestId('journal-quick-write').click()
        await expect(page.getByTestId('journal-entry-form')).toBeVisible({ timeout: 30_000 })
      } else {
        await page.goto('/atelier/capture?mode=inspiration')
        await expect(page.getByTestId('capture-inspiration-root')).toBeVisible({ timeout: 60_000 })
      }
      const box = page.getByTestId(vp.testId)
      const input = page.getByTestId(`${vp.testId}-input`)
      const rows = box.getByTestId(`${vp.testId}-row`)
      expect((await input.boundingBox())!.height).toBeGreaterThanOrEqual(44)

      // « chaim » (no accent, any case) finds « Chaïm … »; the row says what the idea is about.
      await input.fill(ideaTok.toUpperCase())
      await expect(rows).toHaveCount(1)
      await expect(rows.first()).toContainText(ideas.glimpse.title)
      await expect(rows.first()).toContainText('Une lumière rasante')
      // Every word, anywhere in the title.
      await input.fill(`oblique ${ideaTok}`)
      await expect(rows).toHaveCount(1)
      // A word that matches nothing says so.
      await input.fill(`zzzzzz${stamp}`)
      await expect(box.getByTestId(`${vp.testId}-none`)).toBeVisible()
      await expect(rows).toHaveCount(0)
      await page.screenshot({ path: test.info().outputPath(`combobox-none-${vp.name}.png`) })

      // Enter picks the first match.
      await input.fill(ideaTok)
      await expect(rows).toHaveCount(1)
      await input.press('Enter')
      await expect(input).toHaveValue(ideas.glimpse.title)
      await expect(box.getByTestId(`${vp.testId}-list`)).toHaveCount(0)
      // × clears it (a tap-sized button) and the field is empty again.
      const clear = box.getByTestId(`${vp.testId}-clear`)
      expect((await clear.boundingBox())!.width).toBeGreaterThanOrEqual(44)
      await clear.click()
      await expect(input).toHaveValue('')
      await expect(clear).toHaveCount(0)
      // Escape closes an open list.
      await input.fill(ideaTok)
      await expect(box.getByTestId(`${vp.testId}-list`)).toBeVisible()
      await input.press('Escape')
      await expect(box.getByTestId(`${vp.testId}-list`)).toHaveCount(0)
      // A click on a row picks too.
      await input.fill(ideaTok)
      await rows.first().click()
      await expect(input).toHaveValue(ideas.glimpse.title)
      expect(await noSideways(page)).toBeLessThanOrEqual(0)
    })
  }

  /* ── the idea chip's card ────────────────────────────────────────────────────────────────────────── */
  test('an idea chip with no glimpse and no cover opens no card; one with a glimpse does — desk', async ({ browser }) => {
    test.setTimeout(240_000)
    const admin = uidOf(ADMIN.email)
    const entry = psql(`insert into public.journal_entry (kind, body, provenance, verification, visibility, author_id) values ('note', 'Ligne aux trois idées zz${stamp}', 'typed', 'verified', 'team', '${admin}') returning id;`).split('\n')[0]
    entries.push(entry)
    for (const i of Object.values(ideas)) psql(`insert into public.journal_entry_link (entry_id, concept_id, validated_at, proposed_by) values (${entry}, '${i.id}', now(), 'pem');`)

    const page = await signIn(browser, { width: 1440, height: 900 })
    await page.goto('/atelier/journal')
    await expect(page.getByTestId(`js-entry-${entry}`)).toBeVisible({ timeout: 60_000 })
    const chip = (id: string) => page.getByTestId(`js-idea-${id}`)
    await expect(chip(ideas.glimpse.id)).toContainText(ideas.glimpse.title)
    const card = page.getByTestId('idea-glimpse-card')

    // Control: an idea with a glimpse shows its card after the hover delay (~300 ms).
    await chip(ideas.glimpse.id).hover()
    await expect(card).toBeVisible({ timeout: 5_000 })
    await expect(page.getByTestId('idea-glimpse-text')).toContainText('Une lumière rasante')
    await page.mouse.move(5, 5)
    await expect(card).toHaveCount(0)

    // No text at all, and an import / origin line only: hover long enough, no card, the chip still opens the idea.
    for (const key of ['bare', 'origin'] as const) {
      await chip(ideas[key].id).hover()
      await page.waitForTimeout(900)
      await expect(card, `${key}: no card`).toHaveCount(0)
      await expect(chip(ideas[key].id)).toHaveAttribute('href', `/atelier/concepts?concept=${ideas[key].id}`)
      await page.mouse.move(5, 5)
    }
  })

  /* ── the `#` picker ──────────────────────────────────────────────────────────────────────────────── */
  for (const vp of FIELDS) {
    test(`the # picker finds an idea and a work by an accent-less word — ${vp.name}`, async ({ browser }) => {
      test.setTimeout(240_000)
      const page = await signIn(browser, vp)
      const desk = vp.width >= 768
      let body = page.locator('textarea').first()
      if (desk) {
        await page.goto(`/atelier/journal?seance=${parisDay()}`)
        await expect(page.getByTestId('session-journal-tab')).toBeVisible({ timeout: 60_000 })
        await page.getByTestId('journal-quick-write').click()
        body = page.getByTestId('journal-entry-body')
      } else {
        await page.goto('/atelier/capture?mode=inspiration')
        await expect(page.getByTestId('capture-inspiration-root')).toBeVisible({ timeout: 60_000 })
        body = page.getByTestId('capture-inspiration-root').locator('textarea').first()
      }
      await expect(body).toBeVisible({ timeout: 30_000 })
      const picker = page.getByTestId('link-picker')
      const rows = picker.getByTestId('link-picker-row')

      // An idea: « #zzchaim… » → « Zzchaïm… », with its glimpse.
      await body.fill('')
      await body.pressSequentially(`vu chez #${ideaTok}`)
      await expect(picker).toBeVisible({ timeout: 15_000 })
      await expect(rows.filter({ hasText: ideas.glimpse.title })).toHaveCount(1)
      await expect(picker.getByTestId('link-picker-idea-glimpse').first()).toContainText('Une lumière rasante')

      // A work: « #zzeglise… » → « Zzéglise… de nuit » (the old accent-sensitive substring read missed it).
      await body.fill('')
      await body.pressSequentially(`vu chez #${workTok}`)
      await expect(rows.filter({ hasText: workTitle })).toHaveCount(1, { timeout: 15_000 })
      // Upper case too.
      await body.fill('')
      await body.pressSequentially(`#${workTok.toUpperCase()}`)
      await expect(rows.filter({ hasText: workTitle })).toHaveCount(1, { timeout: 15_000 })
      await page.screenshot({ path: test.info().outputPath(`hash-picker-${vp.name}.png`) })
      // Picking it makes a real link chip, never only text.
      await rows.filter({ hasText: workTitle }).first().click()
      await expect(page.getByTestId('link-picker-chips').first()).toContainText(workTitle)
      expect(await noSideways(page)).toBeLessThanOrEqual(0)
    })
  }

  test('the search_work_titles door: accents and case off, every word, every word (first-word ordering is not covered: one work seeded)', async () => {
    const found = (q: string) => psql(`select string_agg("OeuvreID"::text, ',' order by "Titre") from public.search_work_titles('${q}', 20);`)
    expect(found(workTok)).toBe(String(workId))
    expect(found(workTok.toUpperCase())).toBe(String(workId))
    expect(found(`nuit ${workTok}`)).toBe(String(workId))
    expect(found(`${workTok} absent`)).toBe('')
    expect(found('')).toBe('')
  })
})
