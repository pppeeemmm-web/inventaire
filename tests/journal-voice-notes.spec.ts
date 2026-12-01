import { test, expect } from '@playwright/test'
import { ADMIN, psql, signIn, streamUrl, uidOf, wipe } from './helpers/journal-copy'

/**
 * @writes — Voice notes inside the Journal (R1 step 7), rewritten for the Journal stream (JournalStream) on the
 * throwaway copy (npm run test:e2e:stress). The first version targeted the old day view (JournalDayExtras,
 * `journal-voice-*` ids) with Server Actions answered by hand; the stream now reads its days from /api/journal/stream and
 * draws a voice note as a card of its own (`js-voice-<id>`, a note no entry carries yet) or as its entry (`js-entry-<id>`,
 * a note with a transcript line), each with a ⋯ menu (« Relier à… », « Supprimer… »). Here the notes are real rows in the
 * copy and the links / deletions are checked in the database, which proves more than « the call was recorded ».
 *
 * Kept: a pending note sits among the entries with its subject and words; a carried note shows once, as its entry;
 * « Relier » links a work and an idea (the idea chosen by typing — Kaizen #81: accents and case off, every word anywhere);
 * « Supprimer » asks first, the carried note says its transcript is hidden, not erased; no « Notes » tab in the sidebar and
 * /atelier/notes opens the Journal; 44 px taps, nothing sideways.
 * Not kept: the duration « 0:42 » (the stream card does not show it), the old fold « journal-day-voices » (gone: nothing to
 * assert), and « the call is only recorded » (the copy is written for real, then cleaned).
 */
test.describe('Journal voice notes (R1 step 7) @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')

  const stamp = Date.now().toString(36)
  const q = (s: string) => `'${s.replace(/'/g, "''")}'`
  const created: { notes: string[]; entries: string[]; ideas: string[] } = { notes: [], entries: [], ideas: [] }
  let workId = 0

  test.beforeAll(() => {
    workId = Number(psql(`select min("OeuvreID") from public."Oeuvres" where deleted_at is null;`))
  })

  test.afterAll(() => {
    const { notes, entries, ideas } = created
    if (entries.length) wipe(`delete from public.journal_entry_link where entry_id in (${entries.join(',')}); delete from public.journal_entry where id in (${entries.join(',')});`)
    if (notes.length) wipe(`delete from public.voice_note where id in ('${notes.join("','")}');`)
    if (ideas.length) wipe(`delete from public.concept where id in ('${ideas.join("','")}');`)
  })

  /** A voice note of mine (and, when `transcript`, the Journal line that carries it). */
  function seed(tag: string, o: { subject: string; transcript: string; carried: boolean; workId?: number }) {
    const admin = uidOf(ADMIN.email)
    const note = psql(
      `insert into public.voice_note (user_id, subject, transcript, duration_ms, oeuvre_id) values ('${admin}', ${q(o.subject)}, ${q(o.carried ? '' : o.transcript)}, 42000, ${o.workId ?? 'null'}) returning id;`,
    ).split('\n')[0]
    created.notes.push(note)
    let entry: string | null = null
    if (o.carried) {
      entry = psql(`insert into public.journal_entry (kind, body, provenance, verification, visibility, author_id, voice_note_id) values ('note', ${q(o.transcript)}, 'voice', 'verified', 'team', '${admin}', '${note}') returning id;`).split('\n')[0]
      created.entries.push(entry)
    }
    return { note, entry, tag }
  }
  function idea(title: string, description: string | null): string {
    const id = psql(`insert into public.concept (titre, description, created_by) values (${q(title)}, ${description ? q(description) : 'null'}, '${uidOf(ADMIN.email)}') returning id;`).split('\n')[0]
    created.ideas.push(id)
    return id
  }

  test('375 px: a pending voice note sits among the entries; « Relier » links a work and an idea chosen by typing', async ({ browser }) => {
    test.setTimeout(240_000)
    const carried = seed('v1', { subject: `E2E carried note ${stamp}`, transcript: `E2E transcript of a voice note ${stamp}`, carried: true, workId })
    const pending = seed('v2', { subject: `E2E pending voice ${stamp}`, transcript: `Live words said in the field ${stamp}`, carried: false })
    const soutine = idea(`Zzchaïm${stamp} Soutine et l’oblique`, 'Une lumière rasante')
    const plain = idea(`Zz E2E idea ${stamp}`, null)

    const page = await signIn(browser, { width: 375, height: 812 })
    await page.goto(streamUrl(375))
    const voice = page.getByTestId(`js-voice-${pending.note}`)
    await expect(voice).toBeVisible({ timeout: 60_000 })
    await expect(voice).toContainText(`E2E pending voice ${stamp}`)
    await expect(voice).toContainText(`Live words said in the field ${stamp}`)
    // The carried note shows once, as its entry (subject as typed, transcript); no card of its own.
    const entry = page.getByTestId(`js-entry-${carried.entry}`)
    await expect(entry).toContainText(`E2E transcript of a voice note ${stamp}`)
    await expect(page.getByTestId(`js-voice-subject-${carried.entry}`)).toContainText(`E2E carried note ${stamp}`)
    await expect(page.getByTestId(`js-voice-${carried.note}`)).toHaveCount(0)

    // The carried note's « Relier à… » shows the linked work as a preview chip (a link to the work), never the bare number (R4).
    await page.getByTestId(`js-more-entry-${carried.entry}`).click()
    await page.getByRole('menuitem', { name: 'Relier à…' }).click()
    const carriedPanel = page.getByTestId(`voice-link-panel-${carried.note}`)
    await expect(carriedPanel.locator(`a[href*="work=${workId}"]`).first()).toBeVisible()
    await page.getByTestId(`js-link-close-${carried.entry}`).click()
    await expect(carriedPanel).toHaveCount(0)

    // The pending note: ⋯ → « Relier à… ».
    await page.getByTestId(`js-more-voice-${pending.note}`).click()
    await page.getByRole('menuitem', { name: 'Relier à…' }).click()
    const panel = page.getByTestId(`voice-link-panel-${pending.note}`)
    await expect(panel).toBeVisible()
    // The idea is chosen by typing (Kaizen #81): accents and case off, every word anywhere in the title.
    const ideaBox = page.getByTestId(`voice-link-idea-${pending.note}`)
    const ideaInput = page.getByTestId(`voice-link-idea-${pending.note}-input`)
    const rows = ideaBox.getByTestId(`voice-link-idea-${pending.note}-row`)
    await ideaInput.fill(`zzchaim${stamp}`)
    await expect(rows).toHaveCount(1)
    await expect(ideaBox).toContainText('Zzchaïm')
    await expect(ideaBox).toContainText('Une lumière rasante')
    await ideaInput.fill(`OBLIQUE zzchaim${stamp}`)
    await expect(rows).toHaveCount(1)
    await ideaInput.fill('zzzzzzz')
    await expect(ideaBox.getByTestId(`voice-link-idea-${pending.note}-none`)).toBeVisible()
    await expect(ideaBox.getByTestId(`voice-link-idea-${pending.note}-new`)).toBeVisible()
    await ideaInput.fill(`zz e2e idea ${stamp}`)
    await rows.click()
    await expect(ideaInput).toHaveValue(`Zz E2E idea ${stamp}`)
    expect((await ideaInput.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    // « Relier » (the idea one) keeps its door: only the idea is written, and the note's work stays empty.
    await panel.getByRole('button', { name: /^(Relier|Link)$/ }).nth(1).click()
    await expect.poll(() => psql(`select coalesce(concept_id::text, 'none') || ',' || coalesce(oeuvre_id::text, 'none') from public.voice_note where id = '${pending.note}';`), { timeout: 15_000 }).toBe(`${plain},none`)
    // The idea it is linked to shows on the card (Kaizen #82), not only in the panel.
    await expect(voice.getByTestId(`js-idea-${plain}`)).toBeVisible({ timeout: 15_000 })
    // Then the work by its number.
    await page.getByTestId(`voice-link-work-${pending.note}`).fill(String(workId))
    await panel.getByRole('button', { name: /^(Relier|Link)$/ }).first().click()
    await expect.poll(() => psql(`select coalesce(oeuvre_id::text, 'none') from public.voice_note where id = '${pending.note}';`), { timeout: 15_000 }).toBe(String(workId))
    // The idea chosen second was never linked.
    expect(psql(`select concept_id <> '${soutine}' from public.voice_note where id = '${pending.note}';`)).toBe('t')

    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
    await voice.scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('journal-voice-375.png') })
  })

  test('375 px: « Supprimer » asks first, then deletes; a carried note says its transcript is hidden, not erased', async ({ browser }) => {
    test.setTimeout(240_000)
    const carried = seed('v1', { subject: `E2E carried del ${stamp}`, transcript: `E2E carried transcript ${stamp}`, carried: true })
    const pending = seed('v2', { subject: `E2E pending del ${stamp}`, transcript: `Words to delete ${stamp}`, carried: false })
    const page = await signIn(browser, { width: 375, height: 812 })
    await page.goto(streamUrl(375))
    await expect(page.getByTestId(`js-voice-${pending.note}`)).toBeVisible({ timeout: 60_000 })

    await page.getByTestId(`js-more-voice-${pending.note}`).click()
    await page.getByRole('menuitem', { name: 'Supprimer…' }).click()
    const ask = page.getByRole('alertdialog').filter({ hasText: /corbeille/ })
    await expect(ask).toBeVisible()
    await expect(ask).toContainText('90 jours')
    await ask.scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('journal-voice-delete-375.png') })
    // Nothing is deleted until « Oui, supprimer »; « Annuler » is first and the tap targets are tall enough.
    expect(psql(`select count(*) from public.voice_note where id = '${pending.note}';`)).toBe('1')
    for (const b of await ask.getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
    await ask.getByRole('button', { name: 'Annuler' }).click()
    await expect(ask).toHaveCount(0)
    expect(psql(`select count(*) from public.voice_note where id = '${pending.note}';`)).toBe('1')
    await page.getByTestId(`js-more-voice-${pending.note}`).click()
    await page.getByRole('menuitem', { name: 'Supprimer…' }).click()
    await page.getByRole('button', { name: 'Oui, supprimer' }).click()
    await expect(page.getByTestId(`js-voice-${pending.note}`)).toHaveCount(0, { timeout: 15_000 })
    expect(psql(`select count(*) from public.voice_note where id = '${pending.note}';`)).toBe('0')

    // The carried note (a transcript line) says the Journal is never erased: its line is hidden, not deleted.
    await page.getByTestId(`js-more-entry-${carried.entry}`).click()
    await page.getByRole('menuitem', { name: 'Supprimer…' }).click()
    const ask2 = page.getByRole('alertdialog').filter({ hasText: /masquée/ })
    await expect(ask2).toBeVisible()
    await ask2.getByRole('button', { name: 'Annuler' }).click()
    expect(psql(`select (hidden_at is null) from public.journal_entry where id = ${carried.entry};`)).toBe('t')
    await page.getByTestId(`js-more-entry-${carried.entry}`).click()
    await page.getByRole('menuitem', { name: 'Supprimer…' }).click()
    await page.getByRole('button', { name: 'Oui, supprimer' }).click()
    await expect.poll(() => psql(`select (hidden_at is not null) from public.journal_entry where id = ${carried.entry};`), { timeout: 15_000 }).toBe('t')
    // The line is still in the table (append-only), and the note's subject / links are cleared.
    expect(psql(`select count(*) from public.journal_entry where id = ${carried.entry};`)).toBe('1')
    expect(psql(`select coalesce(subject, 'none') from public.voice_note where id = '${carried.note}';`)).toBe('none')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
  })

  test('desktop: no « Notes » in the sidebar; /atelier/notes opens the Journal; a linked work shows in « Relier à… »', async ({ browser }) => {
    test.setTimeout(240_000)
    const carried = seed('v1', { subject: `E2E carried desk ${stamp}`, transcript: `E2E desk transcript ${stamp}`, carried: true, workId })
    const page = await signIn(browser, { width: 1280, height: 800 })
    await page.goto(streamUrl(1280))
    await expect(page.getByTestId(`js-entry-${carried.entry}`)).toBeVisible({ timeout: 60_000 })
    await expect(page.locator('.pem-sidebar-tab').filter({ hasText: /^Journal/ }).first()).toBeVisible()
    await expect(page.locator('.pem-sidebar-tab').filter({ hasText: /^(Notes vocales|Voice notes)/ })).toHaveCount(0)
    await page.getByTestId(`js-more-entry-${carried.entry}`).click()
    await page.getByRole('menuitem', { name: 'Relier à…' }).click()
    const panel = page.getByTestId(`voice-link-panel-${carried.note}`)
    await expect(panel).toContainText(String(workId))
    await page.screenshot({ path: test.info().outputPath('journal-voice-desktop.png') })

    await page.goto('/atelier/notes')
    await expect(page).toHaveURL(/\/atelier\/journal/, { timeout: 60_000 })
  })
})
