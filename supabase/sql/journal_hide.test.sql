-- Test for journal_hide.sql — on the THROWAWAY Docker copy only, NEVER live:
--   Get-Content supabase/sql/journal_hide.sql      | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
--   Get-Content supabase/sql/journal_hide.test.sql | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
-- Accounts: pem.stress = admin (A), team.stress = team member (T). One transaction, ROLLED BACK.
-- Last line: « journal_hide test: all passed ».
-- Models (the copy lacks the stream_private slices): « another author's private line is unreadable even to the admin »
-- = a restrictive select policy created inside the transaction; « a locked photo of another author makes the photo sync
-- raise » = a temporary trigger that raises (same mechanism as media_private_guard through trg_journal_entry_photo_hidden_sync).

begin;

select set_config('t.a', (select id::text from auth.users where email = 'pem.stress@example.test'), true);
select set_config('t.t', (select id::text from auth.users where email = 'team.stress@example.test'), true);

-- Lines, written as the owner (auth.uid() is null: the guard lets it through). Nothing here goes through the door.
--   r1 root + c1a visible correction + c1b « Écarter » (hidden, hidden_by null, own stamp) + c1c PC proposal (hidden, own stamp)
--   r2 root + c2a visible + c2b hidden by a voice-note-style act ALONE (own stamp, hidden_by = A)
--   r3 root + c3 : both hidden by the OLD action (same value, hidden_by = A)
--   r4 root + c4 : both hidden by ONE voice-note-style UPDATE (case f)
--   r5 service-key line: root + c5 visible
--   r6 a line of T that is hidden by inspiration_photo_remove-style act, with its photo row (case g)
--   r7 T's line (private model), r8 all-or-nothing line
do $$
declare
  a uuid := current_setting('t.a')::uuid; t uuid := current_setting('t.t')::uuid; id bigint; pid uuid;
begin
  insert into public.journal_entry (kind, body, author_id) values ('note', 'r1', a) returning journal_entry.id into id; perform set_config('t.r1', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id) values ('note', 'c1a', a, id) returning journal_entry.id into id; perform set_config('t.c1a', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id, hidden_at, hidden_by) values ('note', 'c1b', a, current_setting('t.r1')::bigint, '2026-11-20 10:00:00.111+00', null) returning journal_entry.id into id; perform set_config('t.c1b', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id, hidden_at, engine, verification) values ('note', 'c1c', a, current_setting('t.r1')::bigint, '2026-11-20 11:00:00+00', 'x → proposition', 'unverified') returning journal_entry.id into id; perform set_config('t.c1c', id::text, true);

  insert into public.journal_entry (kind, body, author_id) values ('note', 'r2', a) returning journal_entry.id into id; perform set_config('t.r2', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id) values ('note', 'c2a', a, id) returning journal_entry.id into id; perform set_config('t.c2a', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id, hidden_at, hidden_by) values ('note', 'c2b', a, current_setting('t.r2')::bigint, '2026-11-21 09:00:00.222+00', a) returning journal_entry.id into id; perform set_config('t.c2b', id::text, true);

  insert into public.journal_entry (kind, body, author_id, hidden_at, hidden_by) values ('note', 'r3', a, '2026-11-01 10:00:00.123+00', a) returning journal_entry.id into id; perform set_config('t.r3', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id, hidden_at, hidden_by) values ('note', 'c3', a, id, '2026-11-01 10:00:00.123+00', a) returning journal_entry.id into id; perform set_config('t.c3', id::text, true);

  insert into public.journal_entry (kind, body, author_id) values ('note', 'r4', a) returning journal_entry.id into id; perform set_config('t.r4', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id) values ('note', 'c4', a, id) returning journal_entry.id into id; perform set_config('t.c4', id::text, true);
  update public.journal_entry set hidden_at = '2026-11-22 12:00:00.333+00', hidden_by = a where journal_entry.id in (current_setting('t.r4')::bigint, current_setting('t.c4')::bigint);

  insert into public.journal_entry (kind, body, author_id) values ('note', 'r5', a) returning journal_entry.id into id; perform set_config('t.r5', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id) values ('note', 'c5', a, id) returning journal_entry.id into id; perform set_config('t.c5', id::text, true);

  insert into public.inspiration_photo (day, author_id, image_key) values (current_date, t, 'inspiration/test-r6.avif') returning inspiration_photo.id into pid;
  insert into public.journal_entry (kind, body, author_id, photo_id) values ('note', 'r6 photo', t, pid) returning journal_entry.id into id; perform set_config('t.r6', id::text, true);
  perform set_config('t.pid', pid::text, true);

  insert into public.journal_entry (kind, body, author_id) values ('note', 'r7 T line', t) returning journal_entry.id into id; perform set_config('t.r7', id::text, true);
  insert into public.journal_entry (kind, body, author_id) values ('note', 'r8', a) returning journal_entry.id into id; perform set_config('t.r8', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id) values ('note', 'c8a', a, id) returning journal_entry.id into id; perform set_config('t.c8a', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id) values ('note', 'c8b', a, current_setting('t.r8')::bigint) returning journal_entry.id into id; perform set_config('t.c8b', id::text, true);
end $$;
-- r6 hidden as inspiration_photo_remove does it (the photo sync trigger hides the photo row):
update public.journal_entry set hidden_at = now(), hidden_by = current_setting('t.a')::uuid where id = current_setting('t.r6')::bigint;

-- ── 0. Grants ──
do $$ begin
  assert not has_function_privilege('anon', 'public.set_journal_entry_hidden(bigint, boolean)', 'execute'), 'visitor cannot reach the door';
  assert has_function_privilege('authenticated', 'public.set_journal_entry_hidden(bigint, boolean)', 'execute'), 'signed-in reaches the door';
  assert (select prosecdef from pg_proc where oid = 'public.set_journal_entry_hidden(bigint, boolean)'::regprocedure) = false, 'the door is SECURITY INVOKER';
end $$;

-- ── 1. Pem (admin): hide → un-hide, with a discarded correction and a PC proposal on the line ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb; r1 bigint := current_setting('t.r1')::bigint; stamp timestamptz;
begin
  assert public.is_admin(), 'acting as the admin';
  r := public.set_journal_entry_hidden(r1, true);
  assert r->>'ok' = 'true' and (r->>'lines')::int = 2, 'hide: root + the one visible correction: ' || r::text;
  select hidden_at into stamp from public.journal_entry where id = r1;
  assert stamp is not null and (select hidden_by from public.journal_entry where id = r1) = current_setting('t.a')::uuid, 'root stamped, by the admin';
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c1a')::bigint) = stamp, 'the correction carries the root''s stamp';
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c1b')::bigint) = '2026-11-20 10:00:00.111+00', 'Écarter stamp untouched';
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c1c')::bigint) = '2026-11-20 11:00:00+00', 'PC proposal stamp untouched';
  r := public.set_journal_entry_hidden(r1, true);
  assert r->>'unchanged' = 'true' and (select hidden_at from public.journal_entry where id = r1) = stamp, 'second hide: unchanged, the stamp did not move: ' || r::text;
  r := public.set_journal_entry_hidden(r1, false);
  assert r->>'ok' = 'true' and (r->>'lines')::int = 2, 'un-hide: root + its own correction: ' || r::text;
  assert (select hidden_at from public.journal_entry where id = r1) is null, 'root back';
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c1a')::bigint) is null, 'its correction back';
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c1b')::bigint) is not null, '« Écarter » correction stays hidden (#85)';
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c1c')::bigint) is not null, 'PC proposal stays hidden';
  assert (select hidden_by from public.journal_entry where id = current_setting('t.c1b')::bigint) is null, 'and its hidden_by is still empty';
  r := public.set_journal_entry_hidden(r1, false);
  assert r->>'unchanged' = 'true', 'un-hide of a visible line: unchanged: ' || r::text;
end $$;

-- ── 2. Bug B: a correction hidden by a voice-note-style act ALONE stays hidden through hide → un-hide ──
do $$
declare r jsonb; r2 bigint := current_setting('t.r2')::bigint;
begin
  r := public.set_journal_entry_hidden(r2, true);
  assert (r->>'lines')::int = 2, 'hide: root + c2a only (c2b was already hidden): ' || r::text;
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c2b')::bigint) = '2026-11-21 09:00:00.222+00', 'c2b keeps its own stamp';
  r := public.set_journal_entry_hidden(r2, false);
  assert (r->>'lines')::int = 2, 'un-hide: root + c2a only: ' || r::text;
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c2a')::bigint) is null, 'c2a back';
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c2b')::bigint) = '2026-11-21 09:00:00.222+00', 'c2b (hidden by the voice-note delete) still hidden: Bug B';
  assert (select hidden_at from public.journal_entry where id = r2) is null, 'root back';
end $$;

-- ── 3. Data hidden by the old action (one value for root and correction) comes back whole ──
do $$
declare r jsonb;
begin
  r := public.set_journal_entry_hidden(current_setting('t.r3')::bigint, false);
  assert (r->>'lines')::int = 2, 'legacy pair restored: ' || r::text;
  assert (select count(*) from public.journal_entry where id in (current_setting('t.r3')::bigint, current_setting('t.c3')::bigint) and hidden_at is null) = 2, 'both visible';
end $$;

-- ── 4. Case (f), intended: a voice-note delete hid the line and its corrections in ONE act; un-hiding the line restores that act ──
do $$
declare r jsonb;
begin
  r := public.set_journal_entry_hidden(current_setting('t.r4')::bigint, false);
  assert (r->>'lines')::int = 2, 'one act, one stamp: the line and its correction come back together: ' || r::text;
  assert (select count(*) from public.journal_entry where id in (current_setting('t.r4')::bigint, current_setting('t.c4')::bigint) and hidden_at is null) = 2, 'both visible';
end $$;

-- ── 5. Case (g): a line hidden by inspiration_photo_remove (no corrections) comes back, and its photo with it (real trigger) ──
reset role;
update public.inspiration_photo set hidden_at = now() where id = current_setting('t.pid')::uuid; -- what the remove function does with the line
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb;
begin
  assert (select hidden_at from public.journal_entry where id = current_setting('t.r6')::bigint) is not null, 'the photo line is hidden';
  r := public.set_journal_entry_hidden(current_setting('t.r6')::bigint, false);
  assert r->>'ok' = 'true' and (r->>'lines')::int = 1, 'photo line un-hidden: ' || r::text;
  assert (select hidden_at from public.inspiration_photo where id = current_setting('t.pid')::uuid) is null, 'the photo row is restored by trg_journal_entry_photo_hidden_sync';
end $$;

-- ── 6. Service role (auth.uid() null): hide stamps hidden_by null, un-hide still restores its own ──
reset role;
select set_config('request.jwt.claims', '', true);
do $$
declare r jsonb; r5 bigint := current_setting('t.r5')::bigint;
begin
  assert auth.uid() is null, 'no signed-in user';
  r := public.set_journal_entry_hidden(r5, true);
  assert (r->>'lines')::int = 2 and (select hidden_by from public.journal_entry where id = r5) is null, 'service hide: hidden_by empty: ' || r::text;
  r := public.set_journal_entry_hidden(r5, false);
  assert (r->>'lines')::int = 2, 'service un-hide restores its own (is not distinct from): ' || r::text;
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c5')::bigint) is null, 'c5 visible';
end $$;

-- ── 7. A team member's rights are unchanged: the door refuses, a direct write still raises, nothing is written ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb;
begin
  assert public.is_team() and not public.is_admin(), 'acting as the team member';
  r := public.set_journal_entry_hidden(current_setting('t.r7')::bigint, true);
  assert r->>'refused' = 'admin_only', 'T cannot hide, even their own line: ' || r::text;
  r := public.set_journal_entry_hidden(current_setting('t.r1')::bigint, true);
  assert r->>'refused' = 'admin_only', 'T cannot hide: ' || r::text;
  assert (select hidden_at from public.journal_entry where id in (current_setting('t.r7')::bigint, current_setting('t.r1')::bigint) and hidden_at is not null limit 1) is null, 'nothing written';
  begin
    update public.journal_entry set hidden_at = now() where id = current_setting('t.r7')::bigint;
    assert false, 'direct hide by a team member must fail';
  exception when insufficient_privilege then null; end;
end $$;

-- ── 8. Truth: nothing there, a correction id, another author's private line (modelled), a locked photo line (modelled) ──
reset role;
select set_config('request.jwt.claims', '', true);
create policy t_private_model on public.journal_entry as restrictive for select to authenticated
  using (visibility = 'team' or author_id = (select auth.uid()));
update public.journal_entry set visibility = 'private' where id = current_setting('t.r7')::bigint; -- owner write, guard lets it through
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb;
begin
  r := public.set_journal_entry_hidden(999999999, true);
  assert r->>'refused' = 'not_found', 'unknown id: ' || r::text;
  r := public.set_journal_entry_hidden(current_setting('t.c1a')::bigint, true);
  assert r->>'refused' = 'not_found', 'a correction id is not a door target: ' || r::text;
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c1a')::bigint) is null, 'and nothing was written to it';
  r := public.set_journal_entry_hidden(current_setting('t.r7')::bigint, true);
  assert r->>'refused' = 'not_found', 'another author''s private line: not found even for the admin: ' || r::text;
end $$;
reset role;
drop policy t_private_model on public.journal_entry;
do $$ begin
  assert (select hidden_at from public.journal_entry where id = current_setting('t.r7')::bigint) is null, 'T''s line was not hidden';
end $$;

-- ── 9. All or nothing: a failure on one correction rolls the whole call back, root included ──
create function public.t_boom() returns trigger language plpgsql as $$
begin
  if new.id = nullif(current_setting('t.boom', true), '')::bigint and new.hidden_at is distinct from old.hidden_at then
    raise exception 'boom' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger t_boom before update on public.journal_entry for each row execute function public.t_boom();
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
select set_config('t.boom', current_setting('t.c8b'), true);
do $$
declare r8 bigint := current_setting('t.r8')::bigint; failed boolean := false; r jsonb;
begin
  begin
    perform public.set_journal_entry_hidden(r8, true);
  exception when others then failed := true;
  end;
  assert failed, 'the hide must fail when a correction fails';
  assert (select hidden_at from public.journal_entry where id = r8) is null, 'root NOT hidden: all or nothing (hide)';
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c8a')::bigint) is null, 'c8a NOT hidden either';
  -- the same line, no failure: it hides; then a failing un-hide leaves it hidden with its corrections
  perform set_config('t.boom', '0', true);
  r := public.set_journal_entry_hidden(r8, true);
  assert (r->>'lines')::int = 3, 'hidden whole: ' || r::text;
  perform set_config('t.boom', current_setting('t.c8b'), true);
  failed := false;
  begin
    perform public.set_journal_entry_hidden(r8, false);
  exception when others then failed := true;
  end;
  assert failed, 'the un-hide must fail when a correction fails';
  assert (select hidden_at from public.journal_entry where id = r8) is not null, 'root STILL hidden: all or nothing (un-hide)';
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c8a')::bigint) is not null, 'c8a still hidden';
  -- a locked photo line of another author (model of media_private_guard through the photo sync): same raise, same rollback
  perform set_config('t.boom', '0', true);
  perform set_config('t.boom', current_setting('t.r8'), true);
  failed := false;
  begin
    perform public.set_journal_entry_hidden(r8, false);
  exception when others then failed := true;
  end;
  assert failed, 'a raise on the root itself also fails the call';
  assert (select hidden_at from public.journal_entry where id = current_setting('t.c8a')::bigint) is not null, 'corrections restored first are rolled back';
end $$;
reset role;
drop trigger t_boom on public.journal_entry;
drop function public.t_boom();

select 'journal_hide test: all passed' as result;
rollback;
