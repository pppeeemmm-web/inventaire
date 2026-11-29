import { test, expect } from '@playwright/test'
import { spawnSync } from 'node:child_process'

/**
 * @writes — the `#` picker in a voice note's « Sujet » (principle 13, Pem 2026-11-29), on the throwaway copy only.
 * The phone has no microphone here, so the voice sheet offers « Écrire plutôt »: a typed note through the same sheet,
 * the same fields and the same door (createVoiceNote). `#` + a work's number opens the shared list;
 * choosing the work puts `#Titre` in the subject and, once saved, a real link row on the note's Journal entry.
 */
const psql = (sql: string): string => {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`)
  return r.stdout.trim()
}

test.describe('Voice subject # picker @writes', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true })

  test('# in the subject → pick a work → saved as a link of the note', async ({ page }) => {
    const stamp = `sujet-${Date.now().toString(36)}`
    // A work whose title starts with 4+ letters (accents count: the copy's works are « Œuvre test n ») to search by.
    const [workId, title] = psql(
      `select "OeuvreID" || '|' || "Titre" from public."Oeuvres" where "Titre" ~ '^[[:alpha:]]{4}' and deleted_at is null order by "OeuvreID" limit 1;`,
    ).split('|')
    expect(workId).toMatch(/^\d+$/)

    await page.goto('/hub')
    await page.getByTestId('phone-bar-voice').click()
    // No microphone on the copy: the sheet says so and offers to write instead.
    await page.getByTestId('ring-b-voice-write').click({ timeout: 45_000 })

    const subject = page.locator('#voice-note-subject')
    await subject.click()
    // By number: the copy's titles all start « Œuvre test », and the picker's word stops at the first space.
    await subject.pressSequentially(`#${workId}`, { delay: 40 })
    const list = page.getByTestId('link-picker')
    await expect(list).toBeVisible({ timeout: 20_000 })
    // The row carries « #id · »: a title match alone would also take « Œuvre test 16 » for « Œuvre test 1 ».
    await list.getByRole('option').filter({ hasText: `#${workId} ·` }).click()
    const titleRe = new RegExp(`#${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\d)`)
    await expect(subject).toHaveValue(titleRe)
    await expect(page.getByTestId('link-picker-chips')).toBeVisible()

    await page.locator('#voice-note-transcript').fill(`Texte ${stamp}`)
    await page.getByTestId('ring-b-voice-save').click()
    await expect(page.getByTestId('ring-b-voice-saved')).toBeVisible({ timeout: 45_000 })

    // The note, its Journal entry, and the picked work as a link row of that entry.
    const row = psql(
      `select e.id || '|' || coalesce(v.subject, '') from public.journal_entry e join public.voice_note v on v.id = e.voice_note_id
        where e.corrects_id is null and e.body like '%${stamp}%';`,
    )
    const [entryId, savedSubject] = row.split('|')
    expect(entryId).toMatch(/^\d+$/)
    expect(savedSubject).toMatch(titleRe)
    expect(psql(`select count(*) from public.journal_entry_link where entry_id = ${entryId} and oeuvre_id = ${workId};`)).toBe('1')
  })
})
