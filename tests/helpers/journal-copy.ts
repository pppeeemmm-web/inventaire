import { expect, type Browser, type Page, type Route } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/**
 * Shared pieces of the Journal specs that run on the throwaway copy (npm run test:e2e:stress; README in scripts/stress).
 * Nothing here talks to the live database: `psql` goes through `docker exec supabase_db_stress`, and the app the
 * specs open is the copy's server (x-stress-copy header, checked by scripts/run-atelier-e2e.mjs).
 *
 * Run the copy WITHOUT the runner's auto sign-in (no STRESS_E2E_LOGIN=1): `signIn` goes through /login as the fake admin, and
 * the auto-login (npm run test:e2e:stress) would send /login to /hub as the team account. Start the server with
 * `node scripts/stress/run-stress-dev.mjs`, then `node scripts/run-atelier-e2e.mjs --target stress <spec>` (STRESS_PORT if not 3077).
 * A spec using `mockPhotoDoor` asserts the number of calls it saw: 0 would mean the real door ran.
 */

export const psql = (sql: string): string => {
  const r = spawnSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-d', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`psql: ${r.stderr}`)
  return r.stdout.trim()
}

/** Delete past the append-only guards (copy only). */
export const wipe = (sql: string) => psql(`begin; set local session_replication_role = replica; ${sql} commit;`)

export const ADMIN = { email: 'pem.stress@example.test', password: 'stress-admin-2026' }
export const TEAM = { email: 'team.stress@example.test', password: 'stress-team-2026' }

export const VIEWPORTS = [
  { name: 'desk', width: 1440, height: 900 },
  { name: 'phone375', width: 375, height: 812 },
] as const

export async function signIn(browser: Browser, viewport: { width: number; height: number }, who: { email: string; password: string } = ADMIN): Promise<Page> {
  const ctx = await browser.newContext({ viewport, isMobile: viewport.width < 768, hasTouch: viewport.width < 768 })
  const page = await ctx.newPage()
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(who.email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(who.password)
  await page.getByRole('button', { name: 'Se connecter' }).click()
  await page.waitForURL(/atelier|hub/, { timeout: 60_000 })
  return page
}

/** The calendar day in Paris, `offset` days from today (the Journal's own « today »). */
export function parisDay(offset = 0): string {
  return new Date(Date.now() + offset * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' })
}

export const uidOf = (email: string): string => psql(`select id from auth.users where email = '${email}';`)

/** Where the Journal stream shows on this screen: the desk page, or the phone's « Aujourd'hui » on a phone. */
export const streamUrl = (width: number) => (width < 768 ? '/hub/today' : '/atelier/journal')

/* ── Server Actions, by their dev-manifest id (as tests/journal-voice-notes.spec.ts did) ── */
export function actionId(name: string): string | null {
  const file = path.join(process.cwd(), '.next/server/server-reference-manifest.json')
  if (!fs.existsSync(file)) return null
  const raw = decodeURIComponent(fs.readFileSync(file, 'utf8'))
  return raw.match(new RegExp(`"id":"([0-9a-f]+)","exportedName":"${name}"`))?.[1] ?? null
}
export const flight = (value: unknown) => `0:{"a":"$@1","f":"","b":"development"}\n1:${JSON.stringify(value)}\n`

/** Call a Server Action by hand from the page (the way the app does), as whoever is signed in there. */
export async function callAction(page: Page, name: string, args: unknown[], url = '/atelier/journal'): Promise<string> {
  const id = actionId(name)
  expect(id, `${name} is not in the dev manifest yet (open the page that imports it first)`).not.toBeNull()
  return page.evaluate(
    async ({ id, args, url }) => {
      const r = await fetch(url, { method: 'POST', headers: { 'Next-Action': id as string, 'Content-Type': 'text/plain;charset=UTF-8', Accept: 'text/x-component' }, body: JSON.stringify(args) })
      return r.text()
    },
    { id, args, url },
  )
}

/* ── « Sur ce PC » (the PC tray, components/journal/PcTray.tsx) without a real folder ──
 * The tray reads a folder through Chrome's showDirectoryPicker. No spec reached it before: here the picker is replaced
 * by an in-memory folder holding tray.json, tiny previews and send copies, so « Relier le dossier » works unattended. */
export type FakeTrayItem = { id: string; name: string; day: string }
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

export async function installFakeTray(page: Page, items: FakeTrayItem[], from: string) {
  const files: Record<string, { text?: string; b64?: string; type?: string }> = {}
  const list = items.map((it) => {
    const preview = `previews/${it.id}.jpg`
    const send = `send/${it.id}.jpg`
    files[preview] = { b64: PNG_1PX, type: 'image/png' }
    files[send] = { b64: PNG_1PX, type: 'image/png' }
    return { id: it.id, rel: `Sync all/${it.name}.heic`, name: `${it.name}.heic`, day: it.day, dayFrom: 'folder', preview, send, meta: null, w: 1, h: 1 }
  })
  files['tray.json'] = { text: JSON.stringify({ v: 1, from, updatedAt: new Date(Date.UTC(2026, 11, 1, 0, 0, items.length)).toISOString(), items: list }), type: 'application/json' }
  await page.addInitScript(({ files }) => {
    const make = (p: string) => {
      const f = files[p]
      const bytes = f.b64 ? Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0)) : new TextEncoder().encode(f.text ?? '')
      return new File([bytes], p.split('/').pop() as string, { type: f.type ?? 'application/octet-stream' })
    }
    // Only own data properties, so Chrome can keep the handle in IndexedDB like a real one (methods live on the prototype).
    class FakeDir {
      name: string
      prefix: string
      constructor(prefix: string) {
        this.prefix = prefix
        this.name = prefix ? prefix.replace(/\/$/, '') : 'PEM-Tray'
      }
      async getFileHandle(n: string) {
        const p = this.prefix + n
        if (!(p in files)) throw new DOMException(`${p} not found`, 'NotFoundError')
        return { getFile: async () => make(p) }
      }
      async getDirectoryHandle(n: string) {
        if (n === '.stfolder') throw new DOMException('not found', 'NotFoundError')
        return new FakeDir(`${this.prefix}${n}/`)
      }
      async queryPermission() {
        return 'granted'
      }
      async requestPermission() {
        return 'granted'
      }
    }
    ;(window as unknown as { showDirectoryPicker: unknown }).showDirectoryPicker = async () => new FakeDir('')
  }, { files })
}

/** Open the pane, link the (fake) folder: the tray is ready and its strips sit under the days. */
export async function linkFakeTray(page: Page) {
  const open = page.getByTestId('jt-open')
  await expect(open).toBeVisible({ timeout: 60_000 })
  await open.click()
  await page.getByTestId('jt-link').click()
  await expect(page.getByTestId('jt-pane')).toContainText(/Dernière préparation|Last prepared/, { timeout: 30_000 })
}

/** A new UUID the tray can use as an agent id (the door's `client_id`). */
export const newId = () => randomUUID()

/** `addInspirationPhoto` answered by hand: `answers[i]` for the i-th call, `delayMs` before each answer. Returns the calls seen. */
export async function mockPhotoDoor(page: Page, answers: Array<{ ok: true; id: string; day: string; already?: true } | { error: string }>, delayMs = 0): Promise<{ count: number }> {
  const seen = { count: 0 }
  await page.route('**/*', async (route: Route) => {
    const req = route.request()
    const id = req.headers()['next-action']
    if (req.method() !== 'POST' || !id || id !== actionId('addInspirationPhoto')) return route.continue()
    const answer = answers[Math.min(seen.count, answers.length - 1)]
    seen.count++
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs))
    return route.fulfill({ status: 200, contentType: 'text/x-component', body: flight(answer) })
  })
  return seen
}
