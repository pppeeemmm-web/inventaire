import { test, expect, type BrowserContext, type Page } from '@playwright/test'

/**
 * T-181 / T-192 — a voice note cut mid-recording is offered back (phone width, Chromium with a fake microphone).
 * Nothing is saved: the note's upload (the only request that carries the sound) is held and never answered, every
 * recovered recording is thrown away at the end, and the browser profile is a fresh one.
 * What this cannot prove: iPhone Safari itself (its recorder, its storage, how it ends a killed app) — Pem's own check.
 */
test.use({
  viewport: { width: 375, height: 667 },
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
})

test.describe('voice note left on the phone is offered back', () => {
  test.skip(!process.env.ATELIER_E2E, 'Set ATELIER_E2E=1 with a logged-in app session to run atelier E2E.')
  test.setTimeout(180_000)

  /** Holds the note's upload for ever (the app was « killed » before the answer): nothing reaches the database. */
  async function holdVoiceUploads(context: BrowserContext): Promise<{ held: () => number }> {
    let held = 0
    await context.route('**/*', async (route) => {
      const req = route.request()
      if (req.method() !== 'POST') return route.continue()
      const body = req.postDataBuffer()
      if (body && body.includes('filename="note.')) {
        held++
        return // never answered
      }
      return route.continue()
    })
    return { held: () => held }
  }

  async function openHub(page: Page) {
    await page.goto('/hub')
    await expect(page.getByTestId('hub-today-root')).toBeVisible({ timeout: 60_000 })
  }

  async function recordFor(page: Page, ms: number) {
    await page.getByTestId('phone-bar-voice').click()
    await expect(page.getByTestId('ring-b-voice-sheet')).toHaveAttribute('data-phase', 'recording', { timeout: 30_000 })
    await page.waitForTimeout(ms)
  }

  async function throwAway(page: Page) {
    await page.getByTestId('voice-recover-discard').click()
    await page.getByTestId('voice-recover-discard-yes').click()
  }

  test('page closed with no warning mid-recording: offered when the app opens again, on the home screen', async ({ context }) => {
    await holdVoiceUploads(context)
    const first = await context.newPage()
    await openHub(first)
    await recordFor(first, 12_000)
    // The sheet says how much is already safe on the phone (two writes: 5 s and 10 s).
    await expect(first.getByTestId('voice-kept')).toBeVisible()
    expect(Number(await first.getByTestId('voice-kept').getAttribute('data-kept-ms'))).toBeGreaterThan(8000)
    await first.close() // no unload handlers run: the nearest a desk gets to a killed app

    const second = await context.newPage()
    await openHub(second)
    // Offered without touching the voice button.
    await expect(second.getByTestId('voice-recover')).toBeVisible({ timeout: 30_000 })
    // The glued rows are a playable recording of about what was kept (10 s written at 5 s and 10 s).
    const dur = await second.getByTestId('voice-recover').locator('audio').evaluate(
      (a) =>
        new Promise<number>((resolve) => {
          const el = a as HTMLAudioElement
          const done = () => resolve(Number.isFinite(el.duration) ? el.duration : -1)
          if (el.readyState >= 1 && Number.isFinite(el.duration)) return done()
          el.addEventListener('durationchange', () => Number.isFinite(el.duration) && done())
          el.addEventListener('error', () => resolve(-2))
          // A recording never closed has no length in its header: seeking far makes the browser work it out.
          el.currentTime = 1e6
          setTimeout(done, 8000)
        }),
    )
    expect(dur).toBeGreaterThan(5)
    await throwAway(second)
    // Thrown away: the sheet closes and the microphone is not started; nothing is offered at the next opening.
    await expect(second.getByTestId('ring-b-voice-sheet')).toHaveCount(0)
    await second.reload()
    await expect(second.getByTestId('hub-today-root')).toBeVisible({ timeout: 60_000 })
    await second.waitForTimeout(3000)
    await expect(second.getByTestId('ring-b-voice-sheet')).toHaveCount(0)
  })

  test('app sent to the background then killed while the note is being sent: offered again, same note', async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true, permissions: ['microphone'] })
    const uploads = await holdVoiceUploads(context)
    const first = await context.newPage()
    await openHub(first)
    await recordFor(first, 8_000)
    // What the phone does first when Pem swipes up to the app switcher: the page is hidden.
    await first.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect.poll(() => uploads.held(), { timeout: 30_000 }).toBeGreaterThan(0)
    await first.close()

    const second = await context.newPage()
    await openHub(second)
    await expect(second.getByTestId('voice-recover')).toBeVisible({ timeout: 30_000 })
    await throwAway(second)
    await context.close()
  })
})
