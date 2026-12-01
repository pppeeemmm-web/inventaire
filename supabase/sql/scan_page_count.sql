-- A scan's pages kept as AVIF images (docs/archive/design/2026-11-30/ScanAvif.scope.md, decision 1 B — the lead, 2026-11-30).
--
-- The Document screen's scan door (`submitDocScanCapture`, app/atelier/capture/actions.ts) stores each page as its own
-- Vault object `scans/<date>_<title40>_<8hex>/p01.avif` … `pNN.avif` (and, on request, `scan.pdf` beside them) and
-- writes ONE `document` row whose `storage_path` is page 1. The page count lives here, so nothing ever lists the
-- bucket: the viewer, delete, the Test purge and the PC derive the keys from it (principle 7: counts come from the
-- database).
--
-- The rule held here: a row is a page-scan exactly when its `storage_path` is a page-1 key, and then it has its page
-- count (1–24, the door's cap). Any other paper (old PDF scans, shared files of kind « scan », invoices…) has none.
-- No new grant: the column follows `document`'s table grants and RLS (`document_team_all`).
-- Throwaway copy first (scan_page_count.test.sql); live only on Pem's OK in the lead's conversation.

alter table public.document add column if not exists page_count smallint;

comment on column public.document.page_count is
  'Pages of a page-scan (scans/<…>/p01.avif … pNN.avif, ScanAvif.scope.md); null for every other paper.';

alter table public.document drop constraint if exists document_page_count_ck;
alter table public.document add constraint document_page_count_ck
  check (page_count is null or page_count between 1 and 24);

alter table public.document drop constraint if exists document_page_scan_ck;
alter table public.document add constraint document_page_scan_ck
  check (
    coalesce(storage_path ~ '^scans/[0-9]{4}-[0-9]{2}-[0-9]{2}_[A-Za-z0-9_]{0,40}_[0-9a-f]{8}/p01\.avif$', false)
    = (page_count is not null)
  );
