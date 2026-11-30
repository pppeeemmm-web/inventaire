-- Document scan → its text, read on the studio PC (Pem 2026-11-29: « I mostly need the text … I need that scan
-- function to be working seamlessly »; « OK » on this change the same day).
-- Rebuilt from the live definitions read on 2026-11-29 (constraint: embed, voice, describe, card, web, equipment;
-- team insert policy: card, equipment) — only the kind 'scan' is added to each.
--
-- The phone's Document screen (submitDocScanCapture) files the scan in the Vault, then queues an ai_job of kind 'scan':
--   target_id = the Vault document's id (a scan is queued once — ai_job_one_open),
--   payload   = { key } — the PDF's storage key; since 2026-11-30 (scan_page_count.sql, ScanAvif.scope.md)
--               { key, pages } — page 1 of its AVIF pages `scans/<…>/p01.avif` and their count (the row's
--               `page_count` is the truth). Comment only: nothing here changes.
-- The PC agent (scripts/ai-agent/scan.mjs) checks the key against the `document` row, reads each page with the
-- installed vision model → result = { title, markdown, text, pages: [{ n, words, seconds, failed }], model }.
-- The result is a SUGGESTION: Pem accepts it on Bureau IA (→ a Journal entry through its own door), or rejects it.
-- Readers of ai_job: Bureau IA (admin, all kinds, now « Scans lus »), the badge, getCardSuggestion (card only),
-- Équipement (equipment only), the scan card of the Journal stream (state and text, any team member, server side after the team check).

alter table public.ai_job drop constraint if exists ai_job_kind_ck;
alter table public.ai_job add constraint ai_job_kind_ck
  check (kind in ('embed', 'voice', 'describe', 'card', 'web', 'equipment', 'scan'));

-- Team: queue a card, an equipment list or a scan for themselves, waiting, with no result.
drop policy if exists ai_job_team_card_insert on public.ai_job;
create policy ai_job_team_card_insert on public.ai_job
  for insert to authenticated
  with check (
    public.is_team() and kind in ('card', 'equipment', 'scan') and status = 'waiting'
    and requested_by = auth.uid() and result is null and decision is null
  );
