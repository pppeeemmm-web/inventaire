// A scan's pages kept as AVIF images (docs/archive/design/2026-11-30/ScanAvif.scope.md; the lead's decisions 2026-11-30).
// One Vault folder per scan: `scans/<date>_<title40>_<8hex>/p01.avif` … `pNN.avif`, and `scan.pdf` beside them once
// someone asks for the PDF. `document.storage_path` = page 1 and `document.page_count` = N (supabase/sql/
// scan_page_count.sql holds the rule), so every key is derived, never listed.
//
// What makes a page-scan is its key, only — never `kind` (the share inbox files any shared file as « scan », the
// Vault « Modifier » rewrites kind) and never `mime_type`. Pure: used by the doors, the screens and (copied, with a
// test that compares them) the PC agent `scripts/ai-agent/scan.mjs`.

/** The page-1 key of a page-scan; the same pattern as the `document_page_scan_ck` check. */
export const SCAN_PAGE_ONE_RE = /^scans\/(\d{4}-\d{2}-\d{2}_[A-Za-z0-9_]{0,40}_[0-9a-f]{8})\/p01\.avif$/

/** The door's cap, and the check's (1–24). */
export const SCAN_MAX_PAGES = 24

export function isPageScanKey(storagePath: string | null | undefined): boolean {
  return !!storagePath && SCAN_PAGE_ONE_RE.test(storagePath)
}

/** The folder of a new scan: `scans/<date>_<title40>_<8hex>` (the title's characters other than A–Z a–z 0–9 → « _ »). */
export function newScanFolder(title: string, date: string, hex8: string): string {
  const safe = title.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 40)
  return `scans/${date}_${safe}_${hex8}`
}

/** Page n (1-based) of the scan whose folder is given. */
export function scanPageKeyIn(folder: string, n: number): string {
  return `${folder}/p${String(n).padStart(2, '0')}.avif`
}

/** The folder of a page-scan's page-1 key, or null when the key is not a page-scan. */
export function scanFolderOf(storagePath: string | null | undefined): string | null {
  const m = storagePath ? SCAN_PAGE_ONE_RE.exec(storagePath) : null
  return m ? `scans/${m[1]}` : null
}

/** Every page key of a page-scan, in order; [] when the key is not a page-scan or the count is not 1–24. */
export function scanPageKeys(storagePath: string | null | undefined, pageCount: number | null | undefined): string[] {
  const folder = scanFolderOf(storagePath)
  const n = Number(pageCount)
  if (!folder || !Number.isInteger(n) || n < 1 || n > SCAN_MAX_PAGES) return []
  return Array.from({ length: n }, (_, i) => scanPageKeyIn(folder, i + 1))
}

/** The kept PDF of a page-scan (made on request), or null. */
export function scanPdfKey(storagePath: string | null | undefined): string | null {
  const folder = scanFolderOf(storagePath)
  return folder ? `${folder}/scan.pdf` : null
}
