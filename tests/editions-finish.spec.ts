import { execFileSync } from 'node:child_process'
import zlib from 'node:zlib'
import { test, expect, type Browser, type Page } from '@playwright/test'

/**
 * @writes — Editions, what was left (docs/archive/design/2026-11-28/Editions.md §7, Pem 29/11 « finish them »).
 * Runs only on the throwaway copy: `npm run test:e2e:stress -- tests/editions-finish.spec.ts`.
 *
 * A limited edition of 30 + 5 EA printed in two runs (20 + 3 EA, then 10 + 2 EA). Numbering runs across the whole
 * edition: copy 25 lives in run 2. Through the screens, as the copy's admin:
 *   1. the order form opened from an event / Pipeline link (« ?new=sale&works=… ») carries copies 7 and 25;
 *   2. the sale paid → certificates and invoice name « 7/30 » and « 25/30 » (text read out of the PDFs);
 *   3. the shipment box: one row for the edition, its copies listed;
 *   4. the card's « Édition » block at 390 px: run 1 holds n° 1–20, run 2 n° 21–30, no sideways scroll;
 * The Pipeline's new « Vente » process with an edition (same picker, same door) was checked by hand on the copy
 * 29/11 (draft V-2026-003, copy n° 26): its works list is the Atelier's loaded works, not stable enough for a spec.
 */
const stamp = Date.now().toString(36)
const ADMIN = { email: 'pem.stress@example.test', password: 'stress-admin-2026' }
const WORK = 990000 + (Date.now() % 9000)

/** SQL on the throwaway copy only (its Docker database): setup rows and checks. */
function copySql(sql: string): string {
  return execFileSync('docker', ['exec', '-i', 'supabase_db_stress', 'psql', '-U', 'postgres', '-qtA', '-v', 'ON_ERROR_STOP=1'], {
    input: sql, encoding: 'utf8', env: { ...process.env, MSYS_NO_PATHCONV: '1' },
  }).trim()
}

/** A file the app stored in the copy's fake R2 (S3 stub on :9443, self-signed, no auth). */
async function stubFile(bucket: string, key: string): Promise<Buffer> {
  const prev = process.env.NODE_TLS_REJECT_UNAUTHORIZED
  process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'
  try {
    const r = await fetch(`https://localhost:9443/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`)
    if (!r.ok) throw new Error(`stub ${r.status} for ${bucket}/${key}`)
    return Buffer.from(await r.arrayBuffer())
  } finally {
    process.env.NODE_TLS_REJECT_UNAUTHORIZED = prev
  }
}

/** Does a PDF (pdfkit, Flate streams) show this text — as a literal string or as hex glyph codes? */
function pdfHas(pdf: Buffer, text: string): boolean {
  const chunks: string[] = [pdf.toString('latin1')]
  const raw = pdf.toString('latin1')
  const re = /stream\r?\n/g
  let m: RegExpExecArray | null
  while ((m = re.exec(raw))) {
    const start = m.index + m[0].length
    const end = raw.indexOf('endstream', start)
    if (end < 0) break
    // eslint-disable-next-line pem-i18n/no-silent-catch -- a stream that is not Flate (an image) is simply skipped
    try { chunks.push(zlib.inflateSync(pdf.subarray(start, end)).toString('latin1')) } catch { /* not Flate */ }
  }
  const all = chunks.join('\n')
  // Text operators split a line into pieces ([<..> 120 <..>] TJ): compare with the kerning numbers taken out.
  const hexRuns = [...all.matchAll(/\[((?:<[0-9a-fA-F]*>\s*-?[\d.]*\s*)+)\]\s*TJ|<([0-9a-fA-F]+)>\s*Tj/g)]
    .map((x) => (x[1] ? [...x[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => h[1]).join('') : x[2]).toLowerCase())
  const hex = Buffer.from(text, 'latin1').toString('hex')
  return all.includes(text) || hexRuns.some((h) => h.includes(hex))
}

async function adminPage(browser: Browser, baseURL: string | undefined, viewport = { width: 1280, height: 900 }): Promise<Page> {
  const ctx = await browser.newContext({ baseURL, viewport, ...(viewport.width < 768 ? { isMobile: true, hasTouch: true } : {}) })
  const host = new URL(baseURL ?? 'http://127.0.0.1:3077').hostname
  await ctx.addCookies([{ name: 'pem_signed_out', value: '1', domain: host, path: '/' }])
  const page = await ctx.newPage()
  await page.goto('/login?next=/atelier', { waitUntil: 'networkidle' })
  await expect(async () => {
    await page.getByTestId('login-email').fill(ADMIN.email)
    await page.getByTestId('login-password').fill(ADMIN.password)
    await page.waitForTimeout(500)
    await expect(page.getByTestId('login-email')).toHaveValue(ADMIN.email)
  }).toPass({ timeout: 30_000 })
  await page.getByTestId('login-email-submit').click()
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 })
  return page
}

test.describe('Editions finished @writes', () => {
  test.skip(!process.env.ATELIER_E2E || process.env.E2E_TARGET !== 'stress', 'Throwaway copy only (npm run test:e2e:stress).')
  test.describe.configure({ mode: 'serial', timeout: 240_000 })

  let buyer = 0
  let orderId = ''

  test.beforeAll(() => {
    buyer = Number(copySql(`insert into "Contact" ("NomInstitution", "Type") values ('Acheteur éditions ${stamp}', 'Collectionneur') returning "ContactID";`))
    copySql(`
      insert into "Oeuvres" ("OeuvreID", "Titre", "statusId", "Catalogué", "NeedsPhotograph", "Prix", edition_kind, edition_size, edition_ea)
      values (${WORK}, 'Édition test ${stamp}', 2, true, false, 200, 'limited', 30, 5);
      insert into edition_run (oeuvre_id, run_no, made_on, prints, ea) values (${WORK}, 1, '2026-11-01', 20, 3), (${WORK}, 2, '2026-11-20', 10, 2);`)
  })

  test('order form from an event / Pipeline link: copies 7 and 25 (run 2), numbers across the edition', async ({ browser, baseURL }) => {
    const page = await adminPage(browser, baseURL)
    await page.goto(`/atelier/sales?new=sale&works=${WORK}&party=${buyer}`, { waitUntil: 'domcontentloaded' })
    const copies = page.getByTestId('order-edition-copies')
    await expect(copies).toBeVisible({ timeout: 90_000 })
    // Free numbers are counted over both runs: 1–30.
    await expect(copies.getByTestId('order-edition-free')).toContainText('1–30', { timeout: 30_000 })
    await copies.getByLabel('N°').first().fill('7')
    await copies.getByRole('button', { name: '+ Une autre épreuve' }).click()
    await copies.getByLabel('N°').nth(1).fill('25')
    await page.getByTestId('order-takeaway').uncheck()
    await page.getByRole('button', { name: 'Créer le brouillon' }).click()
    await expect.poll(() => copySql(`select string_agg(copy_n::text, ',' order by copy_n) from work_order_work where oeuvre_id = ${WORK}`), { timeout: 60_000 }).toBe('7,25')
    orderId = copySql(`select order_id from work_order_work where oeuvre_id = ${WORK} limit 1`)
    expect(copySql(`select kind || ':' || party_id from work_order where id = '${orderId}'`)).toBe(`sale:${buyer}`)
    // Copy 26 exists (run 2) and is free; copy 31 does not exist: the database's rule 2, across runs.
    expect(copySql(`select studio from edition_stock where oeuvre_id = ${WORK} and copy_set = 'num'`)).toBe('28')
  })

  test('paid sale: certificates and invoice name « 7/30 » and « 25/30 »; the box lists both copies', async ({ browser, baseURL }) => {
    test.skip(!orderId, 'needs the order of the first test')
    copySql(`update work_order set status = 'signed' where id = '${orderId}'; update work_order set status = 'paid', delivery_mode = 'ship', shipping_method = null where id = '${orderId}';`)
    const page = await adminPage(browser, baseURL)
    page.on('dialog', (d) => { void d.accept() })
    await page.goto(`/atelier/sales?order=${orderId}`, { waitUntil: 'domcontentloaded' })

    await page.getByRole('button', { name: 'Faire les certificats' }).click({ timeout: 90_000 })
    await expect.poll(() => copySql(`select count(*) from work_order_work where order_id = '${orderId}' and coa_document_id is not null`), { timeout: 120_000 }).toBe('2')
    const coaPaths = copySql(`select d.storage_path || '|' || l.copy_n from work_order_work l join document d on d.id = l.coa_document_id where l.order_id = '${orderId}' order by l.copy_n`).split('\n')
    for (const row of coaPaths) {
      const [p, n] = row.split('|')
      const pdf = await stubFile('vault', p)
      expect(pdfHas(pdf, `${n}/30`), `COA of copy ${n} shows « ${n}/30 » (${p})`).toBe(true)
    }

    await page.getByRole('button', { name: 'Émettre la facture' }).click({ timeout: 60_000 })
    const invSql = `select i.paper_path from invoice i join invoice_order io on io.invoice_id = i.id where io.order_id = '${orderId}' and i.paper_path is not null`
    await expect.poll(() => copySql(invSql), { timeout: 120_000 }).not.toBe('')
    const invPath = copySql(invSql)
    // The invoice's own lines (stored with it) name the copies too.
    expect(copySql(`select i.lines::text from invoice i join invoice_order io on io.invoice_id = i.id where io.order_id = '${orderId}'`)).toContain('25/30')
    const inv = await stubFile('vault', invPath)
    expect(pdfHas(inv, '7/30'), 'invoice shows 7/30').toBe(true)
    expect(pdfHas(inv, '25/30'), 'invoice shows 25/30').toBe(true)

    await page.getByRole('button', { name: 'Préparer l’envoi' }).click({ timeout: 60_000 })
    await expect(page.getByTestId('shipment-work-copies').first()).toContainText('7/30, 25/30', { timeout: 60_000 })
    expect(copySql(`select count(*) from shipment_work where oeuvre_id = ${WORK}`)).toBe('1')
    await page.getByTestId('shipment-work-copies').first().scrollIntoViewIfNeeded()
    await page.screenshot({ path: 'scripts/stress/dump/editions-shipment.png', fullPage: false })
  })

  test('card « Édition » at 390 px: run ranges across the edition, copies, nothing sideways', async ({ browser, baseURL }) => {
    const page = await adminPage(browser, baseURL, { width: 390, height: 844 })
    await page.goto(`/atelier/inventory?work=${WORK}`, { waitUntil: 'domcontentloaded' })
    const block = page.getByTestId('work-edition-block')
    // On the phone the card opens folded: the « Édition » block sits in « Objet ».
    await expect(block).toBeAttached({ timeout: 120_000 })
    await page.getByText('Objet', { exact: true }).first().click()
    await expect(block).toBeVisible({ timeout: 30_000 })
    await block.scrollIntoViewIfNeeded()
    const ranges = block.getByTestId('work-edition-run-range')
    await expect(ranges.nth(0)).toContainText('n° 1–20')
    await expect(ranges.nth(1)).toContainText('n° 21–30')
    await expect(ranges.nth(1)).toContainText('EA 4–5')
    await expect(block.getByTestId('work-edition-copy').first()).toContainText('/30')
    const box = await block.boundingBox()
    expect(box && box.x >= 0 && box.x + box.width <= 390 + 1, `block inside 390 px (${JSON.stringify(box)})`).toBe(true)
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect(sideways).toBeLessThanOrEqual(0)
    await block.screenshot({ path: 'scripts/stress/dump/editions-card-390.png' })
  })
})
