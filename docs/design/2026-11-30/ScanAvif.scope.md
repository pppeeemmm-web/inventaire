# Scope sheet — a scan's pages kept as AVIF images, the PDF made on request

_Built from `npm run scope -- buildScanPdf submitDocScanCapture scan_open_pdf openPdf mime_type scanDoc storagePath "kind', 'scan'"` on 2026-11-30 (57 places). The flow-reviewer's before-build pass added the places a second run names (`getSignedUrl deleteDocument listProcessPapers capture_doc_intro capture_doc_submit jd_scan_sub scan_err_pdf SCAN_KEY_RE vault_keys`). `mime_type` and `storagePath` are generic names: most places are other papers (orders, invoices, COA, portfolio, concept documents, shared files). The lines below are the ones that write, read, open, delete, back up or OCR **a scan from the Document screen**, checked by hand and against live. Each line: today → must → test. **Scope only — nothing built.**_

Pem 2026-11-30, about the Traquandi letter: « it's more an image than a PDF … if we keep PDFs for the sake of it, I'd rather keep an image. And the AVIF image, it takes way less space. » The lead's brief: pages stored as AVIF, the PDF made on request; existing PDF scans stay readable.

## Facts (live and code, 2026-11-30)

- **The phone / desk screen** (`components/atelier/capture/CaptureDocClient.tsx:16–36`) shrinks each picture to at most 1 600 px long side, JPEG 0.85, in the browser; the whole send is capped at 4.2 MB (`:108`, under Vercel's 4.5 MB request limit). Its fallback (`:103`) may send a raw photo.
- **The scan door** `submitDocScanCapture` (`app/atelier/capture/actions.ts:78`):
  - each picture → `sharp().rotate().jpeg({ quality: 88 })`, as sent;
  - all pages → one A4 PDF (pdfkit, `buildScanPdf` :62);
  - one Vault object `<date>_scan_<title40>_<8hex>.pdf` via `vaultR2Upload` (recorded in the storage ledger, `linkedRefs` `document.storage_path`, :46–56);
  - one `document` row: kind `scan`, `application/pdf`, `file_size`, notes « Field capture · N page(s) »;
  - a team member's scan also gets its held Journal entry (:129–152; a failed entry deletes the row, **the file stays**);
  - an `ai_job` `{ kind 'scan', payload: { key } }`.
- **Live:** 6 scans, all `application/pdf`, 4.0 MB (669 kB on average).
- **The PC** (`scripts/ai-agent/scan.mjs`):
  - `SCAN_KEY_RE` (:29) accepts `…_<8hex>.pdf` only;
  - `checkScanKey` (:172) wants a `document` of kind scan with that `storage_path`;
  - `readScan` (:354) cuts the JPEG pages out of the PDF (`pdfJpegPages` :200), then Tesseract (or the vision model);
  - `index.mjs` `--try-scan <key>` (:19, :283–289) goes through the same checks.
- **Who opens a scan** — all through `getSignedUrl(storage_path)` (`vault/actions.ts:586`), a new tab on the file:
  - the scan card « Ouvrir le PDF » (`JournalDayScans.tsx:56, 132`);
  - the scan's Journal card `ScanHead` (`EntryFold.tsx:70, 83`), drawn by `JournalStream.tsx:385`, `TodayClient.tsx:426` (phone), `JournalDayExtras.tsx:611`;
  - a team member's held scan (`TeamInputsDecide.tsx:111, 135`; read by `lib/journal/team-inputs.ts:182, 219`);
  - a dossier's « Papiers » (`ProcessPapers.tsx:41`; read by `listProcessPapers`, `pipeline/actions.ts:172–197`);
  - an idea's documents (`ConceptDocuments.tsx:160–168`; any Vault paper can be attached to an idea, `lib/ideas/read.ts:150`, `concepts/document-actions.ts:30, 57–77`);
  - the Vault: signed URL `Vault.tsx:284–292`, render `:838–872` (iframe for a PDF, `<Image>` for an image), « ↓ Télécharger » (`handleDownload` :255), the phone list (`VaultPhoneList.tsx:95`).
- **Who deletes a scan:**
  - `deleteDocument(id, storagePath)` (`vault/actions.ts:~300`) takes the path from the browser and deletes it; R2 errors are swallowed (:305); `deleteFolder` (:423–444) calls it once per paper;
  - the Test purge recycles the `vault_keys` its SQL returns (`test-purge-actions.ts:97`; `stream_mark.sql:507` returns `document.storage_path`).
- **Backups and checks:**
  - `scripts/archive-export.mjs` mirrors the whole Vault bucket (lists it): pages included, unchanged;
  - `scripts/storage-ledger-backfill.mjs` (:83–85, 187–194, 258) links objects only through `document.storage_path`;
  - `scripts/stress/r2-stub.mjs` (:41–71), the copy's stand-in for R2, answers PUT / GET / HEAD / DELETE / Copy, **not a listing**;
  - `scripts/stress/integrity.mjs` (:64–67, 81) checks only that `storage_path` exists;
  - `checks:live` has no Vault or ledger check.
- **Not affected** (they read the scan's text or row, never the file): search (`search/actions.ts:359–401`), `stream.mjs:207–211`, `lib/journal/scans.ts` (state from `ai_job`; page count from `notes`, :95), `lib/journal/stream.ts:297`, `ai/actions.ts:465`, AiDesk, the person page (`PersonPage.tsx:490–498`, links to the Vault), order papers, the portfolio CV.
- **Other papers of kind `scan`:** the share inbox (`share-triage/actions.ts:254–266, 358–372`) files any shared file as kind `scan` with its own mime and key (`…_scan_share_…`, `…_scan_<name>`). And the Vault « Modifier » door (`updateDocument` :279–289) can rewrite `kind` and `notes`. **So kind + mime cannot tell a page-scan apart.**

## Decisions (the lead, 2026-11-30)

1. **Where the pages live: their own folder, the count in the database (B).** `scans/<date>_<title40>_<8hex>/p01.avif` … `pNN.avif`, and `scan.pdf` once made. `document.storage_path` = page 1, `mime_type 'image/avif'`, `file_size` = all pages, and **`document.page_count`** = N (`supabase/sql/scan_page_count.sql`: 1–24, and set exactly when `storage_path` is a page-1 key — the database holds the rule). Every key is derived from the count; **nothing ever lists the bucket** (no list right needed on Vercel or the PC). What makes a page-scan is the key only — never `kind` (the share inbox files any file as « scan », the Vault « Modifier » rewrites kind), never `mime_type`. Shared helper `lib/vault/scan-pages.ts`; its pattern is copied in `scan.mjs` and the ledger backfill, and `scan.test.mjs` checks the copies and the SQL check agree. Live SQL waits for Pem's OK (asked by the lead).
2. **How a page is encoded:** `sharp().rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).avif({ quality: 60 })`, once at upload. The resize is for the raw-photo fallback; pages already arrive at 1 600 px. No Artist / Copyright EXIF: a letter is someone else's text.
   - **Measured on 2026-11-30**, read only: page 1 of three live scans, the stored 1 600 px JPEG vs AVIF made from it, each read by plain Tesseract (fra+eng).

     | scan | stored JPEG | AVIF q50 | AVIF q60 |
     |---|---|---|---|
     | Traquandi letter (1 169×1 600) | 410 kB · 434 words | 150 kB (37 %) · 96.5 % same words | 205 kB (50 %) · 96.3 % |
     | FT article p. 1 (1 600×1 200, small print) | 730 kB · 472 words | 328 kB (45 %) · 94.1 % | 461 kB (63 %) · 95.6 % |
     | Chardin p. 322 (1 200×1 600) | 282 kB · 189 words | 58 kB (21 %) · 99.5 % | 95 kB (34 %) · 99.5 % |

   - The differing words go both ways (accents, apostrophes, brackets, a few letters); no line or column lost. AVIF here is a second lossy encode of the phone's JPEG, and the PDF on request a third (pdfkit takes JPEG / PNG only).
   - **q60** recommended (small print gains 1.5 points); q50 if space matters more. The first build test re-runs this with the PC's own reader (upright, grey, 3 200 px, light evened).
   - **Time, measured 2026-11-30:** 24 heavy pages (the FT article, 1 600 px colour) encode in 9.3 s on the studio PC (387 ms a page, 11.5 MB); decoding them back for the PDF takes 2.2 s. The send cap (4.2 MB) stops at about 8–12 such pages, so a real save is a few seconds; `/atelier/capture` now sets `maxDuration = 60` for a slower server.
   - **Phone:** an AVIF in `<img>` needs iOS 16 or later. Pem's iPhone SE 2020: version to check.
3. **« Ouvrir » and the PDF.**
   - Every scan button becomes one **« Ouvrir »** → `ScanPages`, which asks the door `scanPages(docId)`. The door answers `{ pages: [signed URLs] }` for a page-scan or `{ pdf: signed URL }` for an old PDF scan. The readers change only their label, not their select (no `mimeType` to carry through `day-read`, `scans`, `team-inputs`, `entry-actions`, `listProcessPapers`).
   - « PDF » sits inside the viewer: the door `scanPdf(docId)` builds the A4 PDF from the pages as `buildScanPdf` does today, puts it at `scans/<…>/scan.pdf`, returns its signed URL (answering the PDF itself would hit Vercel's 4.5 MB response limit).
   - **Kept once made** (the lead): `scans/<…>/scan.pdf`, no expiry — the pages never change, so it never goes stale; two quick taps build it twice, harmless.
4. **Existing PDF scans (6, 4 MB)** stay as they are and open as before; the PC keeps `pdfJpegPages`. Converting them: not in this build, its own OK.

## Lines

- [ ] `app/atelier/capture/actions.ts` `submitDocScanCapture` (78–152)
  - must:
    - each page one AVIF (decision 2) at `scans/<…>/pNN.avif`;
    - the row (`storage_path` page 1, `image/avif`, `file_size` the sum; notes unchanged);
    - the ledger rows carry `row_id` = the document id and the label `scan_page`;
    - the job `{ key: page 1, pages: N }`;
    - **any failure after the first upload** (a page upload, the row insert, the team entry) recycles every page put so far, and no row stays.
  - test:
    - the copy through the door (stress dev server): 1 and 3 pages → keys, row, job and ledger as said;
    - forced failures at page 2 / row / team entry → no row, all pages under `recycle/`;
    - the size against today's PDF of the same pictures;
    - 24 pages timed.
- [ ] `tests/scan-to-journal.spec.ts` (43) — today: expects `payload->>'key' like '%_scan_Scan_flux_%.pdf'` → must: `scans/%/p01.avif` and `payload->>'pages' = '1'` → test: it is the door's end-to-end test, on the copy.
- [ ] `app/atelier/capture/actions.ts` `buildScanPdf` (62) — today: at upload → must: inside `scanPdf`, fed with the pages decoded from AVIF → test: a 3-page scan → 3 A4 pages, landscape kept.
- [ ] New door `scanPages(docId)` (`vault/actions.ts`, beside `getSignedUrl`)
  - must: team check; reads the row by id (its own rights); a page-scan key → the page keys from `page_count`, signed in order; else `{ file }` (an old PDF scan, any other paper).
  - test: copy; a visitor and a non-team user are refused.
- [ ] New door `scanPdf(docId)` — must: team; a page-scan → build or reuse `scans/<…>/scan.pdf`, ledger row (`row_id`, label `scan_pdf`), its signed URL; else its own URL → test: copy, 3 pages; a second call reuses the file (if kept).
- [ ] `components/journal/ScanPages.tsx` (new, shared)
  - must: asks `scanPages`; the pages one under the other, lazy, never wider than the screen; « PDF » and « Fermer » (44 px); a sheet on the phone (`PhoneSheet`), a panel on the desk; « Ouvrir » on an old PDF scan opens the PDF as today.
  - test: Chrome desk + 375 px on the copy; iPhone iOS version for AVIF.
- [ ] `components/journal/JournalDayScans.tsx` (56, 63, 132) — today: « Ouvrir le PDF » → signed URL → must: « Ouvrir » → `ScanPages` → test: desk.
- [ ] `components/journal/EntryFold.tsx` `ScanHead` (70, 74, 83), drawn in `JournalStream.tsx:385`, `TodayClient.tsx:426`, `JournalDayExtras.tsx:611` — must: the same → test: desk + `/hub` at 375 px on the copy.
- [ ] `components/journal/TeamInputsDecide.tsx` (111, 135) — today: opens `storage_path` → must: a scan opens `ScanPages` → test: code + copy with a team scan.
- [ ] `components/atelier/pipeline/ProcessPapers.tsx` (41) — today: opens `storage_path` → must: a page-scan key opens `ScanPages` → test: code.
- [ ] `components/atelier/concepts/ConceptDocuments.tsx` (160–168) — today: opens `storage_path` → must: a page-scan key opens `ScanPages` → test: code + copy.
- [ ] `app/atelier/(portal)/vault/_components/Vault.tsx` render (840–851), `handleDownload` (255), `VaultPhoneList.tsx` (95)
  - must: a page-scan shows page 1 + « N pages · Ouvrir » (→ `ScanPages`); Download takes `scanPdf`; other images and PDFs unchanged.
  - test: copy only (opening the Vault on live re-files papers).
- [ ] `app/atelier/(portal)/vault/actions.ts` `deleteDocument` (~300), and through it `deleteFolder` (423–444)
  - today: deletes the path the browser sent, R2 errors swallowed.
  - must: **the row first** (`.delete().select(...)`): a row the database keeps — a Journal entry still points at it (`journal_entry.document_id`, ON DELETE RESTRICT), or the rules refuse — keeps its files; 0 rows → `gone`. Then, from the deleted row (never the path the screen sent, for a page-scan): every page from `page_count` + the PDF (a plain delete, as for every paper).
  - test: `tests/scan-delete.spec.ts` on the copy — a 2-page team scan: refused while its held entry points at it (said; row + 2 pages kept), then with the entry gone: row and both pages deleted. **Pass.**
- [ ] `app/atelier/(portal)/journal/test-purge-actions.ts` (97) — today: recycles the `vault_keys` its SQL returns → must: the purge deletes the rows first, so the page counts of the scans the test entries carry are read before it; each page-scan key is expanded to its pages + PDF (a scan not found then falls back to the 24-page cap: a page that never existed is simply not there); no SQL change → test: copy: purge a stamped 2-page scan → 2 objects recycled.
- [ ] `scripts/ai-agent/scan.mjs` `SCAN_KEY_RE` (29), `checkScanKey` (172), `readScan` (354); `index.mjs` (19, 283–289)
  - must: the pattern also accepts the page-1 key (decision 1); the row check stays; `checkScanKey` also answers the row's `page_count` (a page-scan without one is refused); `readScan` derives the page keys from it, compares with `payload.pages` (a difference is logged; the row wins), gives each AVIF (sharp reads it) to the same reader, marks a missing page « not read »; a PDF still through `pdfJpegPages`; `--try-scan` help text.
  - test: a new `scripts/ai-agent/scan.test.mjs` (model `summary-lang.test.mjs`) for the pattern; decision 2's reading test; a job on the copy.
- [ ] `supabase/sql/scan_page_count.sql` (new) + `scan_page_count.test.sql` — must: `document.page_count smallint`, 1–24, set exactly on a page-1 key; no grant change → test: the copy, rolled back: accepted / refused cases, the Vault « Modifier » keeps a page-scan valid, every live row passes (live: 0 rows under `scans/`).
- [ ] `lib/vault/scan-pages.ts` (new) — the pattern, the folder, the page keys, the PDF key; `lib/vault/scan-pdf.ts` (new) — `buildScanPdf` moved here, decoding AVIF → JPEG for pdfkit → test: `scan.test.mjs` (copies agree).
- [ ] `app/atelier/capture/page.tsx` — `maxDuration = 60` (decision 2 timing).
- (`scripts/stress/r2-stub.mjs` needs no listing any more: decision 1 B.)
- [ ] `scripts/storage-ledger-backfill.mjs` (83–85, 187–194, 258) — today: links by `storage_path` only; `--write` would overwrite the door's linked rows as unidentified → must: pages 2..N (from `page_count`) and `scan.pdf` link to the document, with `row_id` and label `scan_page` / `scan_pdf`; the read is skipped (warned) while the column is not live → test: code + `scan.test.mjs` (pattern copy).
- [ ] `supabase/sql/ai_job_scan.sql` (6–8) — comment only (« PDF ») → must: updated; no SQL change under decision 1 → test: none.
- [ ] Copy (FR + EN; a `defineMessages` module, or the legacy dictionary where the key lives):
  - `scan_open_pdf` (`today.messages.ts:57`) → « Ouvrir »;
  - `scan_err_pdf` (`today.messages.ts:60`) → « Le scan n'a pas pu être ouvert »;
  - `capture_doc_intro` (`dictionary/fr.ts:1742`, `en.ts:1739`; `CaptureDocClient.tsx:147`) « regroupées en un PDF dans le coffre » → « gardées en images dans le Coffre (PDF sur demande) »;
  - `capture_doc_submit` (`fr.ts:1746`, `en.ts:1743`; `:236`) « Générer le PDF » → « Enregistrer le scan »;
  - `jd_scan_sub` (`journal-stream.messages.ts:104`; `JournalDesk.tsx:313`) « un PDF dans le Coffre » → « des images dans le Coffre »;
  - new: « PDF », « N pages », « Fermer », a missing-page error.
  - test: i18n:check.
- [ ] `app/atelier/(portal)/journal/entry-actions.ts` (49–50), `scan-actions.ts` (11) — comments say « Ouvrir le PDF » → updated → test: none.
- [ ] `docs/ARCHITECTURE.md` (123) — « PDF » → the pages, the doors, the folder → test: none.
- [ ] `next.config.ts` CSP `img-src` (found in part B on the copy) — today: `${r2Origin}` (public images) only, so an `<img>` on a signed Vault URL (`*.r2.cloudflarestorage.com`, the host `frame-src` and `connect-src` already list) is blocked — the pages could never be drawn, live included → must: `https://*.r2.cloudflarestorage.com` in `img-src` → test: copy, the viewer draws all 3 pages (natural widths 1100 / 1500 / 1100) at 375 px and desk.
- [ ] The lead's line: a document edited by hand never changes `storage_path` or `page_count` — `updateDocument` (`vault/actions.ts` ~283) writes only name, kind, notes, dates, works and folder; no other app writer of `document` touches a scan's key or count (portfolio CV, order papers, research notes, concept / order / expense links: their own rows or columns); the database check refuses a count without its page-1 key and a page-1 key without its count. Not guarded by the database: a team member's own API call could still change `page_count` within 1–24 or point a row at another page-scan's key (RLS `document_team_all`); a trigger making both immutable after insert would close it (its own SQL) → test: code.
- [ ] Follow-up, not a blocker: `scripts/stress/integrity.mjs` (64–67, 81) also checks pages 2..N exist.

## Not in this sheet

- Converting the 6 existing PDF scans (own OK).
- The share inbox's papers of kind `scan` (shared files, their own keys and mime).
- Order papers, invoices, COA, portfolio PDFs: documents to send, not scans.
- Opening the Vault re-files papers on live (TODO line already open).
- What's new (FR + EN): handed to the lead at the landing.
