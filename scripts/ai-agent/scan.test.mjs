// `node --test scripts/ai-agent/scan.test.mjs` — which keys a scan job may name (docs/archive/design/2026-11-30/ScanAvif.scope.md),
// and that the three copies of the page-1 pattern agree: lib/vault/scan-pages.ts (the app), scan.mjs (this PC agent)
// and scripts/storage-ledger-backfill.mjs (the ledger).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { SCAN_KEY_RE, SCAN_PAGE_ONE_RE, checkScanKey, scanPageKeys } from './scan.mjs'

const root = new URL('../../', import.meta.url)
const source = (rel) => readFileSync(new URL(rel, root), 'utf8')

test('a scan job may name a page-scan page 1 or an older scan PDF, nothing else', () => {
  for (const ok of [
    'scans/2026-11-30_Lettre___Traquandi__6_avril_2026_866b5ee1/p01.avif',
    'scans/2026-12-01__0123abcd/p01.avif',
    '2026-11-30_scan_Lettre___Traquandi__6_avril_2016_866b5ee1.pdf',
  ]) assert.ok(SCAN_KEY_RE.test(ok), ok)
  for (const no of [
    'scans/2026-11-30_Lettre_866b5ee1/p02.avif', // a later page is never a job's key
    'scans/2026-11-30_Lettre_866b5ee1/scan.pdf', // the PDF made on request
    'scans/2026-11-30_Lettre_866B5EE1/p01.avif', // the hex is lower case
    '2026-11-30_scan_share_12_letter_p01.avif', // the share inbox, kind « scan » too
    'recycle/2026-11-30/scans/2026-11-30_Lettre_866b5ee1/p01.avif',
    '../scans/2026-11-30_Lettre_866b5ee1/p01.avif',
    'scans/2026-11-30_Lettre_866b5ee1/p01.avif.pdf',
  ]) assert.ok(!SCAN_KEY_RE.test(no), no)
})

test('a page-scan key gives its pages in order; anything else gives none', () => {
  assert.deepEqual(scanPageKeys('scans/2026-11-30_L_866b5ee1/p01.avif', 3), [
    'scans/2026-11-30_L_866b5ee1/p01.avif',
    'scans/2026-11-30_L_866b5ee1/p02.avif',
    'scans/2026-11-30_L_866b5ee1/p03.avif',
  ])
  assert.equal(scanPageKeys('scans/2026-11-30_L_866b5ee1/p01.avif', 12)[11], 'scans/2026-11-30_L_866b5ee1/p12.avif')
  assert.deepEqual(scanPageKeys('2026-11-30_scan_L_866b5ee1.pdf', 2), [])
})

test('the page-1 pattern is the same in the app, the PC agent, the ledger backfill and the SQL check', () => {
  const lib = /SCAN_PAGE_ONE_RE = (\/.+\/)\s*$/m.exec(source('lib/vault/scan-pages.ts'))?.[1]
  const backfill = /const PAGE_ONE = (\/.+\/)\s*$/m.exec(source('scripts/storage-ledger-backfill.mjs'))?.[1]
  assert.equal(lib, String(SCAN_PAGE_ONE_RE))
  assert.equal(backfill, String(SCAN_PAGE_ONE_RE))
  // The SQL check spells the same pattern without the capture group and with [0-9] for \d.
  const sql = /storage_path ~ '([^']+)'/.exec(source('supabase/sql/scan_page_count.sql'))?.[1]
  const asSql = String(SCAN_PAGE_ONE_RE).slice(1, -1).replace(/\\d/g, '[0-9]').replace(/\\\//g, '/').replace('(', '').replace(')', '')
  assert.equal(sql, asSql)
})

test('a scan locked by its author is refused', async () => {
  const q = { select: () => q, eq: () => q, limit: () => q, then: (ok) => ok({ data: [{ id: 'd1', page_count: 2, private_by: 'u1' }], error: null }) }
  const r = await checkScanKey({ from: () => q }, 'scans/2026-01-01_x_0123abcd/p01.avif', null)
  assert.deepEqual(r, { refused: 'locked by its author' })
})
