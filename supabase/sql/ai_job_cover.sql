-- Book cover reader, slice 1 (docs/archive/design/2026-12-01/BookCover.scope.md §3; Pem 2026-12-01 « As recommended »).
-- THROWAWAY COPY FIRST (ai_job_cover.test.sql), then Pem's OK in the lead's conversation. NOT applied live by a side session.
--
-- The book form's « 📖 Couverture » queues one ai_job of kind 'cover' (door: sendBookCover, app/atelier/(portal)/library/
-- cover-actions.ts): target_id = the uuid in the photo's key, payload = { key: 'covers/<uuid>.avif' }. The PC agent
-- (scripts/ai-agent/cover.mjs) reads the photo with a local vision model → result = { title, subtitle, authors, publisher,
-- year, isbn, text, model, log }. The result is a SUGGESTION the form uses to fill EMPTY fields; the robot never writes a book.
--
-- Read live 2026-12-01 before writing (the files drift from live — ai_job_scan.sql / ai_job_equipment.sql list fewer kinds):
--   ai_job_kind_ck           embed, voice, describe, card, web, equipment, scan, stream
--   ai_job_team_card_insert  team, kind in (card, equipment, scan), waiting, requested_by = auth.uid(), no result, no decision
--   ai_job_team_equipment_select (team reads equipment jobs); ai_job_admin_all (admin, scan / stream only while open)
-- Changed here: the kind list + 'cover'; the team insert policy + 'cover' (and, for a cover only, a payload key that is a
-- covers/<uuid>.avif whose uuid is the job's target_id, so the robot can never be pointed outside `covers/` by a row the
-- team inserts); one new read policy (a team member reads ITS OWN cover jobs — the form asks, through RLS, for its reading).
-- The earlier files (ai_job.sql, ai_job_equipment.sql, ai_job_scan.sql, ai_job_web.sql, stream_mark.sql) stay as history.

alter table public.ai_job drop constraint if exists ai_job_kind_ck;
alter table public.ai_job add constraint ai_job_kind_ck
  check (kind in ('embed', 'voice', 'describe', 'card', 'web', 'equipment', 'scan', 'stream', 'cover'));

-- Team: queue a card, an equipment list, a scan or a cover reading for themselves, waiting, with no result.
drop policy if exists ai_job_team_card_insert on public.ai_job;
create policy ai_job_team_card_insert on public.ai_job
  for insert to authenticated
  with check (
    public.is_team() and status = 'waiting'
    and requested_by = auth.uid() and result is null and decision is null
    and (
      kind in ('card', 'equipment', 'scan')
      or (
        kind = 'cover'
        and payload->>'key' ~ '^covers/[0-9a-f-]{36}\.avif$'
        and target_id = substr(payload->>'key', 8, 36)
      )
    )
  );

-- Team: read the cover jobs YOU queued (never another person's, never another kind). Starts closed.
drop policy if exists ai_job_team_cover_select on public.ai_job;
create policy ai_job_team_cover_select on public.ai_job
  for select to authenticated
  using (public.is_team() and kind = 'cover' and requested_by = (select auth.uid()));
