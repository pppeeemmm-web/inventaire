import { test, expect } from '@playwright/test'
import { ADMIN, TEAM, VIEWPORTS, callAction, installFakeTray, linkFakeTray, mockPhotoDoor, newId, parisDay, psql, signIn, streamUrl, uidOf, wipe } from './helpers/journal-copy'

/**
 * @writes — the Kaizen bug batch of commit 4e3a2cc, on the throwaway copy only (npm run test:e2e:stress):
 *  #85  « Écarter la correction » puts the original text back (revertJournalCorrection, admin only; the door says
 *       « nothing » / « not_found » / « admin_only » and never « ok » when nothing changed)
 *  #86  the PC tray: « Tout cocher » / « Tout décocher », Shift + click ticks a range, « Envoi n / N… » while sending
 *  #88  a photo already in the Journal is not offered in the tray (trayAlreadyInJournal → remembered as sent)
 * The tray reads a PC folder through Chrome's folder picker: here it is replaced by an in-memory folder
 * (tests/helpers/journal-copy.ts — installFakeTray), and the photo door is answered by hand (mockPhotoDoor), so nothing
 * is uploaded. #85 / #88 write rows into the copy and take them out again.
 */
test.describe('Kaizen bug batch 4e3a2cc @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')

  const stamp = Date.now().toString(36)
  const entries: string[] = []
  const photos: string[] = []

  test.afterAll(() => {
    if (photos.length) wipe(`delete from public.inspiration_photo where id in ('${photos.join("','")}');`)
    if (entries.length) wipe(`delete from public.journal_entry_link where entry_id in (${entries.join(',')}); delete from public.journal_entry where id in (${entries.join(',')});`)
  })

  /** One line of mine on today, so the day has a section for the tray strip and the card to look at. */
  function seedLine(body: string, provenance = 'typed', verification = 'verified'): string {
    const id = psql(`insert into public.journal_entry (kind, body, provenance, verification, visibility, author_id) values ('note', '${body}', '${provenance}', '${verification}', 'team', '${uidOf(ADMIN.email)}') returning id;`).split('\n')[0]
    entries.push(id)
    return id
  }
  function seedCorrection(root: string, body: string): string {
    const id = psql(`insert into public.journal_entry (kind, body, corrects_id, provenance, verification, visibility, author_id) values ('note', '${body}', ${root}, 'typed', 'verified', 'team', '${uidOf(ADMIN.email)}') returning id;`).split('\n')[0]
    entries.push(id)
    return id
  }

  /* ── #85 ─────────────────────────────────────────────────────────────────────────────────────────── */
  for (const vp of VIEWPORTS) {
    test(`#85 « Écarter la correction » puts the original text back — ${vp.name}`, async ({ browser }) => {
      test.setTimeout(240_000)
      const original = `Texte d’origine zz${stamp}${vp.name}`
      const fixed = `Texte corrigé zz${stamp}${vp.name}`
      const root = seedLine(original, 'import', 'unverified')
      const fix = seedCorrection(root, fixed)
      const page = await signIn(browser, vp)
      await page.goto(streamUrl(vp.width))

      const card = page.getByTestId(`js-entry-${root}`)
      await expect(card).toBeVisible({ timeout: 60_000 })
      // The correction is what the card shows; the first text is only in the « original » fold.
      await expect(page.getByTestId(`js-text-${root}`)).toContainText(fixed)

      await page.getByTestId(`js-more-entry-${root}`).click()
      await page.getByRole('menuitem', { name: /Vérifier · corriger|Check · correct/ }).click()
      // The menu opens the card's correction block: its button opens the editor (the one with « Écarter la correction »).
      await page.getByTestId(`journal-entry-fix-${root}`).click()
      const editor = page.getByTestId(`journal-entry-fix-editor-${root}`)
      await expect(editor).toBeVisible()
      const revert = page.getByTestId(`journal-entry-revert-${root}`)
      await expect(revert).toContainText(/Écarter la correction|Discard the correction/)
      expect((await revert.boundingBox())!.height).toBeGreaterThanOrEqual(44)
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
      await editor.scrollIntoViewIfNeeded()
      await page.screenshot({ path: test.info().outputPath(`revert-${vp.name}.png`) })

      await revert.click()
      // The first text shows again; the correction is hidden (kept in the table, out of the stream) and settled.
      await expect(page.getByTestId(`js-text-${root}`)).toContainText(original, { timeout: 30_000 })
      await expect(page.getByTestId(`js-text-${root}`)).not.toContainText(fixed)
      expect(psql(`select (hidden_at is not null) || ',' || verification || ',' || coalesce(hidden_by::text, 'none') from public.journal_entry where id = ${fix};`)).toBe('true,verified,none')
      // The line itself is untouched.
      expect(psql(`select (hidden_at is null) || ',' || body from public.journal_entry where id = ${root};`)).toBe(`true,${original}`)
    })
  }

  test('#85 the door tells the truth: nothing to discard / not an original / not an admin', async ({ browser }) => {
    test.setTimeout(240_000)
    const root = seedLine(`Rien à écarter zz${stamp}`)
    const withFix = seedLine(`Avec correction zz${stamp}`, 'import', 'unverified')
    const fix = seedCorrection(withFix, `Corrigée zz${stamp}`)
    const admin = await signIn(browser, VIEWPORTS[0])
    await admin.goto('/atelier/journal')
    await expect(admin.getByTestId('journal-stream')).toBeVisible({ timeout: 60_000 })
    // Not all the doors the page imports are in the dev manifest before the first card renders: wait for a card.
    await expect(admin.getByTestId(`js-entry-${root}`)).toBeVisible({ timeout: 60_000 })

    // A line with no correction: « nothing », never « ok ».
    expect(await callAction(admin, 'revertJournalCorrection', [Number(root)])).toContain('"error":"nothing"')
    // A correction's own id is not an original.
    expect(await callAction(admin, 'revertJournalCorrection', [Number(fix)])).toContain('"error":"not_found"')
    expect(await callAction(admin, 'revertJournalCorrection', [-3])).toContain('"error":"not_found"')

    // A team member (not admin) is refused and nothing changes.
    const team = await signIn(admin.context().browser()!, VIEWPORTS[0], TEAM)
    await team.goto('/atelier/journal')
    await expect(team.getByTestId('journal-stream')).toBeVisible({ timeout: 60_000 })
    expect(await callAction(team, 'revertJournalCorrection', [Number(withFix)])).toContain('"error":"admin_only"')
    expect(psql(`select hidden_at is null from public.journal_entry where id = ${fix};`)).toBe('t')

    // The admin's revert works once, then says « nothing » (the second click changes no row).
    expect(await callAction(admin, 'revertJournalCorrection', [Number(withFix)])).toContain('"hidden":1')
    expect(psql(`select hidden_at is not null from public.journal_entry where id = ${fix};`)).toBe('t')
    expect(await callAction(admin, 'revertJournalCorrection', [Number(withFix)])).toContain('"error":"nothing"')
  })

  /* ── #86 ─────────────────────────────────────────────────────────────────────────────────────────── */
  test('#86 PC tray: Tout cocher / Tout décocher, Shift + clic = a range, « Envoi n / N… » — desk', async ({ browser }) => {
    test.setTimeout(240_000)
    const today = parisDay()
    seedLine(`Ligne du jour tray86 zz${stamp}`)
    const items = ['a', 'b', 'c', 'd'].map((n) => ({ id: newId(), name: `IMG_86${n}${stamp}`, day: today }))
    const page = await signIn(browser, VIEWPORTS[0])
    await installFakeTray(page, items, parisDay(-10))
    const door = await mockPhotoDoor(page, [{ ok: true, id: newId(), day: today }], 900)
    await page.goto('/atelier/journal')
    await linkFakeTray(page)
    await page.getByTestId(`jt-chip-${today}`).click()
    const put = page.getByTestId(`jt-put-${today}`)
    const tile = (i: number) => page.getByTestId(`jt-tile-${items[i].id}`)
    const states = async () => Promise.all(items.map((_, i) => tile(i).getAttribute('aria-pressed')))

    // Nothing ticked: the send button is off and says 0.
    await expect(put).toBeDisabled()
    await expect(put).toContainText('(0)')
    await expect(page.getByTestId(`jt-none-${today}`)).toBeDisabled()

    // Tout cocher / Tout décocher
    await page.getByTestId(`jt-all-${today}`).click()
    expect(await states()).toEqual(['true', 'true', 'true', 'true'])
    await expect(put).toContainText('(4)')
    await page.getByTestId(`jt-none-${today}`).click()
    expect(await states()).toEqual(['false', 'false', 'false', 'false'])
    await expect(put).toContainText('(0)')

    // Shift + click ticks the series between the last click and this one …
    await tile(0).click()
    await tile(2).click({ modifiers: ['Shift'] })
    expect(await states()).toEqual(['true', 'true', 'true', 'false'])
    await expect(put).toContainText('(3)')
    // … and unticks a series the same way: the state the clicked tile is about to get (anchor = tile 2, click on tile 1 = off).
    await tile(1).click({ modifiers: ['Shift'] })
    expect(await states()).toEqual(['true', 'false', 'false', 'false'])
    await expect(put).toContainText('(1)')
    // A plain click after a range still toggles one tile.
    await tile(3).click()
    expect(await states()).toEqual(['true', 'false', 'false', 'true'])

    // Send them all: progress « Envoi n / N… » (the door is held 0.9 s per photo, so each step can be seen).
    await page.getByTestId(`jt-all-${today}`).click()
    await expect(put).toContainText('(4)')
    await put.click()
    await expect(put).toContainText('Envoi 0 / 4…', { timeout: 5_000 })
    await expect(put).toContainText('Envoi 1 / 4…', { timeout: 10_000 })
    await expect(put).toContainText('Envoi 3 / 4…', { timeout: 10_000 })
    // While sending, the strip cannot be changed under it.
    await expect(page.getByTestId(`jt-all-${today}`)).toBeDisabled()
    await expect(page.getByTestId(`jt-put-result-${today}`)).toContainText('4 photo', { timeout: 30_000 })
    expect(door.count).toBe(4)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })

  /* ── #88 ─────────────────────────────────────────────────────────────────────────────────────────── */
  test('#88 PC tray: a photo already in the Journal is not offered — desk', async ({ browser }) => {
    test.setTimeout(240_000)
    const today = parisDay()
    seedLine(`Ligne du jour tray88 zz${stamp}`)
    const items = ['a', 'b', 'c'].map((n) => ({ id: newId(), name: `IMG_88${n}${stamp}`, day: today }))
    // The middle one is a Journal photo already (put from the phone, say): same one-time id as the tray's id.
    psql(`insert into public.inspiration_photo (id, day, author_id, image_key) values ('${items[1].id}', date '2000-01-01', '${uidOf(ADMIN.email)}', 'inspiration/zz-tray88-${stamp}.jpg');`)
    photos.push(items[1].id)

    const page = await signIn(browser, VIEWPORTS[0])
    await installFakeTray(page, items, parisDay(-10))
    await page.goto('/atelier/journal')
    await linkFakeTray(page)
    // Two on offer, not three: the chip, the top button and the strip agree.
    await expect(page.getByTestId(`jt-chip-${today}`)).toContainText('2', { timeout: 30_000 })
    await expect(page.getByTestId('jt-open')).toContainText('2')
    await page.getByTestId(`jt-chip-${today}`).click()
    await expect(page.getByTestId(`jt-tile-${items[0].id}`)).toBeVisible()
    await expect(page.getByTestId(`jt-tile-${items[2].id}`)).toBeVisible()
    await expect(page.getByTestId(`jt-tile-${items[1].id}`)).toHaveCount(0)
    // It is remembered on this PC as sent (not as « écartée »), so it does not come back on the next read.
    const readSent = () =>
      page.evaluate(
        () =>
          new Promise<string[]>((resolve, reject) => {
            const open = indexedDB.open('pem-pc-tray-v1', 1)
            open.onerror = () => reject(open.error)
            open.onsuccess = () => {
              const get = open.result.transaction('kv', 'readonly').objectStore('kv').get('sent')
              get.onsuccess = () => resolve((get.result as string[]) ?? [])
              get.onerror = () => reject(get.error)
            }
          }),
      )
    await expect.poll(readSent, { timeout: 10_000 }).toContain(items[1].id)
    await expect(page.getByTestId('jt-dismissed-toggle')).toHaveCount(0)
  })
})
