-- Phone outbox (docs/archive/design/2026-11-29/PhoneOutbox.md). Applied on live 2026-11-29 on Pem's « Apply both » (migration phone_outbox), verified by a live re-read; then `npm run gen:types` and docs/ARCHITECTURE.md
-- `npm run gen:types` and docs/ARCHITECTURE.md (journal_entry row: `client_id` frozen, trigger journal_entry_client_id_fixed).
-- No switch in the code: until this is live, `createJournalEntry` sees the column missing and writes without it.
--
-- A written Journal entry held on the phone carries a one-time id made by the phone. `createJournalEntry` stores it in
-- `client_id`; a resend of the same item (answer lost, « Envoyer » pressed twice) meets the unique index and writes nothing
-- a second time. Voice notes and photos need nothing: their one-time id is already their own id.
--
-- No new grant: `journal_entry` keeps its grants and RLS (the column is read and written through the same rows).
-- `client_id` is fixed at insert, like the other provenance columns: a separate small trigger, so the existing
-- `journal_entry_guard` (append-only, live version differs from journal_entry_source.sql) is left untouched.

alter table public.journal_entry
  add column if not exists client_id uuid;

create unique index if not exists journal_entry_client_id_uq
  on public.journal_entry (client_id) where client_id is not null;

create or replace function public.journal_entry_client_id_fixed()
returns trigger
language plpgsql
set search_path to 'public'
as $$
begin
  if new.client_id is distinct from old.client_id then
    raise exception 'journal_append_only' using errcode = '23514',
      detail = 'The phone''s one-time id is fixed when the entry is written.';
  end if;
  return new;
end;
$$;

revoke execute on function public.journal_entry_client_id_fixed() from public, anon, authenticated;

drop trigger if exists journal_entry_client_id_fixed on public.journal_entry;
create trigger journal_entry_client_id_fixed
  before update on public.journal_entry
  for each row execute function public.journal_entry_client_id_fixed();

notify pgrst, 'reload schema';

-- Check after applying (read only):
--   select column_name from information_schema.columns where table_name = 'journal_entry' and column_name = 'client_id';
--   select indexname from pg_indexes where indexname = 'journal_entry_client_id_uq';
