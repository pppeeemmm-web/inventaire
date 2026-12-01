import { test, expect } from '@playwright/test'
import { ADMIN, VIEWPORTS, installFakeTray, linkFakeTray, mockPhotoDoor, newId, parisDay, psql, signIn, streamUrl, uidOf, wipe } from './helpers/journal-copy'

/**
 * @writes — on the throwaway copy only (npm run test:e2e:stress):
 *  #75  a line whose reminder is done folds to « ✓ Rappel fait » + its first line; a tap opens it, the fold survives a
 *       reload; a line with another reminder still open is not folded; ticking « ✓ Fait » in the reminder panel folds the
 *       line and « ↩ Annuler » (the toast) brings it back (Journal stream, desk and phone 375)
 *  #74  the tray's « Mettre sur ce jour » leaves its result on screen (not only a toast): the count, « Voir dans le
 *       jour », a close ×; a photo the door refused says so and stays ticked (#87) — door answered by hand
 *  #78  « Écartées » in the tray pane starts folded, opens on a tap, « Remettre » puts a photo back on offer
 * #75 writes lines + reminders into the copy and takes them out again; the tray folder is an in-memory fake
 * (tests/helpers/journal-copy.ts).
 */
test.describe('Reminder fold and tray result lines @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')

  const stamp = Date.now().toString(36)
  const entries: string[] = []

  test.afterAll(() => {
    if (!entries.length) return
    wipe(`delete from public.studio_task where journal_entry_id in (${entries.join(',')}); delete from public.journal_entry_link where entry_id in (${entries.join(',')}); delete from public.journal_entry where id in (${entries.join(',')});`)
  })

  function seedLine(body: string): string {
    const id = psql(`insert into public.journal_entry (kind, body, provenance, verification, visibility, author_id) values ('note', '${body}', 'typed', 'verified', 'team', '${uidOf(ADMIN.email)}') returning id;`).split('\n')[0]
    entries.push(id)
    return id
  }
  const reminder = (entry: string, text: string, done: boolean) =>
    psql(
      `insert into public.studio_task (kind, action, status, completed_at, author_id, journal_entry_id) values ('rappel', '${text}', '${done ? 'completed' : 'active'}', ${done ? 'now()' : 'null'}, '${uidOf(ADMIN.email)}', ${entry});`,
    )

  /* ── #75 ─────────────────────────────────────────────────────────────────────────────────────────── */
  for (const vp of VIEWPORTS) {
    test(`#75 a done reminder folds its line to « ✓ Rappel fait » — ${vp.name}`, async ({ browser }) => {
      test.setTimeout(240_000)
      const doneBody = `Appeler la fonderie zz${stamp}${vp.name}\nsecond paragraphe du rappel fait`
      const doneId = seedLine(doneBody)
      reminder(doneId, `Appeler la fonderie zz${stamp}`, true)
      const openId = seedLine(`Relancer la galerie zz${stamp}${vp.name}`)
      reminder(openId, `Relancer la galerie`, false)
      const bothId = seedLine(`Rappel refait zz${stamp}${vp.name}`)
      reminder(bothId, 'Premier rappel, fait', true)
      reminder(bothId, 'Second rappel, encore ouvert', false)
      const tickId = seedLine(`À cocher depuis la fiche zz${stamp}${vp.name}`)
      reminder(tickId, 'À cocher', false)

      const page = await signIn(browser, vp)
      await page.goto(streamUrl(vp.width))

      // A done reminder: one line — time, « ✓ Rappel fait », the first line of the text — and the rest is hidden.
      const folded = page.getByTestId(`js-entry-${doneId}`)
      await expect(folded).toHaveAttribute('data-folded', 'reminder-done', { timeout: 60_000 })
      const fold = page.getByTestId(`js-done-fold-${doneId}`)
      await expect(fold).toContainText('✓ Rappel fait')
      await expect(fold).toContainText(`Appeler la fonderie zz${stamp}${vp.name}`)
      await expect(fold).not.toContainText('second paragraphe')
      await expect(fold).toHaveAttribute('aria-expanded', 'false')
      expect((await fold.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      await expect(page.getByTestId(`js-text-${doneId}`)).toHaveCount(0)
      // An open reminder is not folded; nor a line that still has an open reminder besides a done one.
      await expect(page.getByTestId(`js-entry-${openId}`)).toBeVisible()
      await expect(page.getByTestId(`js-entry-${openId}`)).not.toHaveAttribute('data-folded', 'reminder-done')
      await expect(page.getByTestId(`js-entry-${bothId}`)).toBeVisible()
      await expect(page.getByTestId(`js-entry-${bothId}`)).not.toHaveAttribute('data-folded', 'reminder-done')
      await expect(page.getByTestId(`js-done-fold-${bothId}`)).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      await folded.scrollIntoViewIfNeeded()
      await page.screenshot({ path: test.info().outputPath(`reminder-folded-${vp.name}.png`) })

      // A tap opens it again (this screen only): the whole text is back.
      await fold.click()
      await expect(page.getByTestId(`js-text-${doneId}`)).toContainText('second paragraphe')
      await expect(folded).not.toHaveAttribute('data-folded', 'reminder-done')
      // After a reload it is folded again: the fold comes from the database, not from this screen.
      await page.reload()
      await expect(page.getByTestId(`js-entry-${doneId}`)).toHaveAttribute('data-folded', 'reminder-done', { timeout: 60_000 })

      // Ticking « ✓ Fait » in the reminder panel folds the line at once …
      const tick = page.getByTestId(`js-entry-${tickId}`)
      await expect(tick).not.toHaveAttribute('data-folded', 'reminder-done', { timeout: 60_000 })
      await tick.getByTestId('js-reminder-chip').click()
      await page.getByTestId(`js-reminder-${tickId}`).getByRole('button', { name: '✓ Fait' }).click()
      await expect(page.getByTestId(`js-entry-${tickId}`)).toHaveAttribute('data-folded', 'reminder-done', { timeout: 30_000 })
      expect(psql(`select count(*) from public.studio_task where journal_entry_id = ${tickId} and completed_at is not null;`)).toBe('1')
      // … and « ↩ Annuler » (in the toast) reopens the reminder: the line is whole again, with its chip.
      await page.getByRole('button', { name: '↩ Annuler' }).click()
      await expect(page.getByTestId(`js-entry-${tickId}`)).not.toHaveAttribute('data-folded', 'reminder-done', { timeout: 30_000 })
      await expect(page.getByTestId(`js-entry-${tickId}`).getByTestId('js-reminder-chip')).toBeVisible()
      expect(psql(`select count(*) from public.studio_task where journal_entry_id = ${tickId} and completed_at is null;`)).toBe('1')
    })
  }

  /* ── #74 / #87 ───────────────────────────────────────────────────────────────────────────────────── */
  test('#74 the tray’s result stays on screen; a refused photo says so and stays ticked — desk', async ({ browser }) => {
    test.setTimeout(240_000)
    const today = parisDay()
    seedLine(`Ligne du jour tray74 zz${stamp}`)
    const items = ['a', 'b', 'c'].map((n) => ({ id: newId(), name: `IMG_74${n}${stamp}`, day: today }))
    const page = await signIn(browser, VIEWPORTS[0])
    await installFakeTray(page, items, parisDay(-10))
    // 1st photo saved, 2nd refused (a format the door does not take), 3rd saved.
    const door = await mockPhotoDoor(page, [{ ok: true, id: newId(), day: today }, { error: 'invalid_format' }, { ok: true, id: newId(), day: today }])
    await page.goto('/atelier/journal')
    await linkFakeTray(page)
    await page.getByTestId(`jt-chip-${today}`).click()
    await page.getByTestId(`jt-all-${today}`).click()
    await page.getByTestId(`jt-put-${today}`).click()

    const result = page.getByTestId(`jt-put-result-${today}`)
    await expect(result).toBeVisible({ timeout: 30_000 })
    await expect(result).toContainText('2 photo')
    await expect(result).toContainText('1 photo(s) non envoyée(s)')
    await expect(result).toContainText('✓')
    await expect(result.getByRole('button', { name: 'Voir dans le jour' })).toBeVisible()
    expect(door.count).toBe(3)
    // The refused one is still on the strip and still ticked; the two sent are gone.
    const refused = page.getByTestId(`jt-tile-${items[1].id}`)
    await expect(refused).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId(`jt-tile-${items[0].id}`)).toHaveCount(0)
    await expect(page.getByTestId(`jt-tile-${items[2].id}`)).toHaveCount(0)
    await expect(page.getByTestId(`jt-put-${today}`)).toContainText('(1)')
    // The line is not a toast: it is still there after the toast time, until closed with ×.
    await page.waitForTimeout(6_000)
    await expect(result).toBeVisible()
    await result.getByRole('button', { name: 'Fermer' }).click()
    await expect(result).toHaveCount(0)
  })

  /* ── #78 ─────────────────────────────────────────────────────────────────────────────────────────── */
  test('#78 « Écartées » starts folded; a tap opens it; « Remettre » puts a photo back — desk', async ({ browser }) => {
    test.setTimeout(240_000)
    const today = parisDay()
    seedLine(`Ligne du jour tray78 zz${stamp}`)
    const items = ['a', 'b', 'c'].map((n) => ({ id: newId(), name: `IMG_78${n}${stamp}`, day: today }))
    const page = await signIn(browser, VIEWPORTS[0])
    await installFakeTray(page, items, parisDay(-10))
    await page.goto('/atelier/journal')
    await linkFakeTray(page)
    await page.getByTestId(`jt-chip-${today}`).click()
    // « Pas pour le Journal » with nothing ticked asks to tick first (nothing is set aside).
    await page.getByRole('button', { name: 'Pas pour le Journal' }).click()
    await expect(page.getByTestId('jt-dismissed-toggle')).toHaveCount(0)
    // Two ticked → set aside.
    await page.getByTestId(`jt-tile-${items[0].id}`).click()
    await page.getByTestId(`jt-tile-${items[1].id}`).click()
    await page.getByRole('button', { name: 'Pas pour le Journal' }).click()
    await expect(page.getByTestId(`jt-chip-${today}`)).toContainText('1')

    const toggle = page.getByTestId('jt-dismissed-toggle')
    await expect(toggle).toContainText('Écartées (2)')
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    // Folded: no thumbnails, no « Remettre » yet.
    const pane = page.getByTestId('jt-pane')
    await expect(pane.getByRole('button', { name: 'Remettre' })).toHaveCount(0)
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await expect(pane.getByRole('button', { name: 'Remettre' })).toHaveCount(2)
    await page.screenshot({ path: test.info().outputPath('dismissed-open.png') })
    // « Remettre » puts one back on offer (the strip grows to 2; one is still set aside).
    await pane.getByRole('button', { name: 'Remettre' }).first().click()
    await expect(page.getByTestId(`jt-chip-${today}`)).toContainText('2')
    await expect(toggle).toContainText('Écartées (1)')
    // Folds again on a tap.
    await toggle.click()
    await expect(pane.getByRole('button', { name: 'Remettre' })).toHaveCount(0)
  })
})
