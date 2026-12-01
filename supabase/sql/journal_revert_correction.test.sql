-- HISTORICAL for hide / un-hide: the two-statement model at the end of this file is the OLD setJournalEntryHidden (before
-- journal_hide.sql). It still proves the « Écarter » revert statement; hide / un-hide are proved by journal_hide.test.sql.
-- Kaizen #85 — proof on the throwaway copy (supabase_db_stress), nothing stays (rollback). It runs the door's own
-- statements (revertJournalCorrection, setJournalEntryHidden) on one line with a typed correction, a PC proposal
-- (hidden, unverified, engine « → proposition ») and checks: revert hides the correction and settles it; the PC
-- proposal is untouched; hide then un-hide brings back neither the discarded correction nor the proposal.
begin;
do $$
declare r bigint; c bigint; p bigint; n int; v record;
begin
  insert into journal_entry (kind, body, event_on, provenance, verification) values ('note', 'original', current_date, 'import', 'unverified') returning id into r;
  insert into journal_entry (kind, body, event_on, corrects_id, provenance, verification) values ('note', 'fixed', current_date, r, 'typed', 'verified') returning id into c;
  insert into journal_entry (kind, body, event_on, corrects_id, provenance, verification, engine, hidden_at) values ('note', 'proposal', current_date, r, 'ai', 'unverified', 'x → proposition', now()) returning id into p;

  -- revertJournalCorrection
  update journal_entry set hidden_at = now(), hidden_by = null, verification = 'verified' where corrects_id = r and hidden_at is null;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'revert hid % rows, expected 1 (the PC proposal was already hidden)', n; end if;
  if (select hidden_at from journal_entry where id = c) is null then raise exception 'correction not hidden'; end if;
  if (select verification from journal_entry where id = p) <> 'unverified' then raise exception 'PC proposal was touched'; end if;
  -- a second revert changes nothing (the door answers « nothing »)
  update journal_entry set hidden_at = now() where corrects_id = r and hidden_at is null;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'second revert touched % rows', n; end if;

  -- setJournalEntryHidden(true) then (false)
  update journal_entry set hidden_at = now(), hidden_by = '00000000-0000-0000-0000-000000000001' where id = r;
  update journal_entry set hidden_at = now(), hidden_by = '00000000-0000-0000-0000-000000000001' where corrects_id = r and hidden_at is null;
  update journal_entry set hidden_at = null, hidden_by = null where id = r;
  update journal_entry set hidden_at = null, hidden_by = null where corrects_id = r and hidden_by is not null;
  if (select hidden_at from journal_entry where id = c) is null then raise exception 'un-hide brought the discarded correction back'; end if;
  if (select hidden_at from journal_entry where id = p) is null then raise exception 'un-hide exposed the PC proposal'; end if;
  if (select hidden_at from journal_entry where id = r) is not null then raise exception 'root still hidden'; end if;
  raise notice 'OK: revert / hide / un-hide behave';
end $$;
rollback;
