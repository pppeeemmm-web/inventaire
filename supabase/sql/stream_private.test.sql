-- Test for stream_private.sql — on the THROWAWAY Docker copy only, NEVER live:
--   Get-Content supabase/sql/stream_private.sql      | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
--   Get-Content supabase/sql/stream_private.test.sql | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
-- Accounts: pem.stress = admin (A), team.stress = team (T), outsider.stress made a second team member (O) inside this
-- transaction. One transaction, ROLLED BACK. Last line: « stream_private test: all passed ».

begin;

select set_config('t.a', (select id::text from auth.users where email = 'pem.stress@example.test'), true);
select set_config('t.t', (select id::text from auth.users where email = 'team.stress@example.test'), true);
select set_config('t.o', (select id::text from auth.users where email = 'outsider.stress@example.test'), true);
set local session_replication_role = replica;
update public."Contact" set is_team_member = true where auth_user_id = current_setting('t.o')::uuid;
insert into public."Contact" ("Nom", auth_user_id, is_team_member)
  select 'Second membre (test)', current_setting('t.o')::uuid, true
  where not exists (select 1 from public."Contact" where auth_user_id = current_setting('t.o')::uuid);

-- Items, written as the owner with triggers off:
--   t1  T's line waiting for Pem          t2  T's line Pem accepted (reviewed)     t3  T's line with a reminder for O
--   a1  Pem's line                        a1c Pem's correction of a1 by T? no — O's correction of a1 (team)
--   t1c Pem's correction of t1 (written while t1 is shared)
--   tt  T's test-stamped line (to be locked, then the purge must skip it)
do $$
declare
  a uuid := current_setting('t.a')::uuid; t uuid := current_setting('t.t')::uuid; o uuid := current_setting('t.o')::uuid;
  id bigint; v uuid;
begin
  insert into public.journal_entry (kind, body, author_id, review) values ('note', 'T en attente (private test)', t, 'pending') returning journal_entry.id into id; perform set_config('t.t1', id::text, true);
  insert into public.journal_entry (kind, body, author_id, reviewed_at, reviewed_by) values ('note', 'T acceptée (private test)', t, now(), a) returning journal_entry.id into id; perform set_config('t.t2', id::text, true);
  insert into public.journal_entry (kind, body, author_id) values ('note', 'T avec rappel pour O (private test)', t) returning journal_entry.id into id; perform set_config('t.t3', id::text, true);
  insert into public.studio_task (kind, action, status, author_id, for_user_id, journal_entry_id) values ('rappel', 'rappel', 'active', t, o, id);
  insert into public.journal_entry (kind, body, author_id) values ('note', 'T avec rappel de Pem pour lui-même (private test)', t) returning journal_entry.id into id; perform set_config('t.t4', id::text, true);
  insert into public.studio_task (kind, action, status, author_id, for_user_id, journal_entry_id) values ('rappel', 'rappel Pem', 'active', a, null, id);
  insert into public.voice_note (id, user_id, transcript) values (gen_random_uuid(), t, 'voix T') returning voice_note.id into strict v;
  insert into public.journal_entry (kind, body, author_id, voice_note_id) values ('voice', 'T voix (private test)', t, v) returning journal_entry.id into id; perform set_config('t.t5', id::text, true);
  insert into public.journal_entry (kind, body, author_id) values ('note', 'Pem (private test)', a) returning journal_entry.id into id; perform set_config('t.a1', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id) values ('note', 'O corrige Pem (private test)', o, id) returning journal_entry.id into id; perform set_config('t.a1c', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id) values ('note', 'Pem corrige T (private test)', a, current_setting('t.t1')::bigint) returning journal_entry.id into id; perform set_config('t.t1c', id::text, true);
  insert into public.journal_entry (kind, body, author_id) values ('note', 'T test à purger (private test)', t) returning journal_entry.id into id; perform set_config('t.tt', id::text, true);
  insert into public.journal_entry_label (entry_id, label, created_by) values (id, 'test', t);
  insert into public.ai_job (kind, target_id, payload, requested_by, status)
    values ('web', 'name:' || current_setting('t.t1') || ':ana', jsonb_build_object('mode', 'name', 'name', 'Ana', 'context', 'ctx', 'entry_id', current_setting('t.t1')::bigint), t, 'waiting');
  insert into public.ai_job (kind, target_id, payload, requested_by, status, done_at)
    values ('web', 'name:' || current_setting('t.t1') || ':leo', jsonb_build_object('mode', 'name', 'name', 'Leo', 'context', 'les mots de T', 'entry_id', current_setting('t.t1')::bigint), t, 'done', now())
    returning ai_job.id into id; perform set_config('t.jdone', id::text, true);
  insert into public.ai_job (kind, target_id, status) values ('stream', 'entry:' || current_setting('t.t1'), 'waiting');
  insert into public.journal_entry (kind, body, author_id) values ('note', 'T avec rappel fait, à lui-même (private test)', t) returning journal_entry.id into id; perform set_config('t.t6', id::text, true);
  insert into public.studio_task (kind, action, status, author_id, for_user_id, journal_entry_id, completed_at) values ('rappel', 'mots de T', 'completed', t, null, id, now());
end $$;
set local session_replication_role = origin;

-- ── 0. Grants ──
do $$ begin
  assert not has_function_privilege('anon', 'public.set_journal_visibility(bigint, boolean)', 'execute'), 'visitor cannot lock';
  assert has_function_privilege('authenticated', 'public.set_journal_visibility(bigint, boolean)', 'execute'), 'signed-in reaches the door';
  assert not has_function_privilege('anon', 'public._journal_entry_private_ok(uuid, bigint)', 'execute'), 'visitor cannot call the helper';
  assert not has_function_privilege('authenticated', 'public.journal_entry_visibility_follow()', 'execute'), 'trigger fn not callable';
end $$;

-- ── 1. T locks their own waiting line; the refusals ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb; t1 bigint := current_setting('t.t1')::bigint; a1 bigint := current_setting('t.a1')::bigint;
begin
  assert public.is_team() and not public.is_admin(), 'acting as T';
  -- direct write of visibility: refused by the guard, whoever asks
  begin
    update public.journal_entry set visibility = 'private' where id = t1;
    assert false, 'direct update must fail';
  exception when insufficient_privilege then null; end;
  r := public.set_journal_visibility(a1, true);
  assert r->>'refused' = 'not_author', 'not my line: ' || r;
  r := public.set_journal_visibility(current_setting('t.t1c')::bigint, true);
  assert r->>'refused' in ('is_correction', 'not_author'), 'a correction is not locked alone: ' || r;
  r := public.set_journal_visibility(current_setting('t.t2')::bigint, true);
  assert r->>'refused' = 'decided', 'Pem decided on it: shared: ' || r;
  r := public.set_journal_visibility(current_setting('t.t3')::bigint, true);
  assert r->>'refused' = 'reminder_for_other', 'a reminder for O: shared: ' || r;
  r := public.set_journal_visibility(current_setting('t.t4')::bigint, true);
  assert r->>'refused' = 'reminder_for_other', 'Pem''s own reminder on T''s line: shared: ' || r;
  r := public.set_journal_visibility(current_setting('t.t6')::bigint, true);
  -- private_reminders.sql (01/12): one's own reminder (by me, for me) locks with its line — was « refused ».
  assert r->>'ok' = 'true', 'T''s own done reminder locks with its line: ' || r::text;
  r := public.set_journal_visibility(current_setting('t.t5')::bigint, true);
  assert r->>'ok' = 'true', 'a voice line locks with its own voice note (slice 2, stream_private_media.sql): ' || r;
  r := public.set_journal_visibility(t1, true);
  assert r->>'ok' = 'true' and (r->>'lines')::int = 2, 'locked with its correction: ' || r;
  r := public.set_journal_visibility(t1, true);
  assert r->>'unchanged' = 'true', 'second lock: unchanged: ' || r;
  assert (select visibility from public.journal_entry where id = t1) = 'private', 'T still reads their private line';
  assert (select review from public.journal_entry where id = t1) = 'pending', 'review left as it is (still held)';
  assert public.queue_name_lookup(t1, 'Ana', 'x')->>'refused' = 'private', 'no lookup from a private line';
  -- a new correction by T of their private line is private too, even sent as team
  insert into public.journal_entry (kind, body, author_id, corrects_id, visibility) values ('note', 'T corrige (private test)', current_setting('t.t')::uuid, t1, 'team');
  assert (select count(*) from public.journal_entry where corrects_id = t1 and visibility = 'private') = 2, 'corrections follow the line';
  r := public.set_journal_visibility(current_setting('t.tt')::bigint, true);
  assert r->>'ok' = 'true', 'test line locked: ' || r;
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from public.ai_job where kind = 'web' and payload->>'entry_id' = current_setting('t.t1') and status = 'waiting'), 'waiting lookup dropped';
  assert (select payload->>'context' from public.ai_job where id = current_setting('t.jdone')::bigint) = '', 'done lookup: words around the name blanked';
  assert not exists (select 1 from public.ai_job where kind = 'stream' and target_id = 'entry:' || current_setting('t.t1') and status = 'waiting'), 'waiting colour guess dropped';
end $$;

-- ── 2. Pem (admin) no longer reads T's private line, nor his own correction of it ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb; t1 bigint := current_setting('t.t1')::bigint; a1 bigint := current_setting('t.a1')::bigint;
begin
  assert public.is_admin(), 'acting as Pem';
  assert not exists (select 1 from public.journal_entry where id = t1), 'Pem does not read T''s private line';
  assert not exists (select 1 from public.journal_entry where corrects_id = t1), 'nor any correction of it, his own included';
  assert not exists (select 1 from public.journal_entry where review = 'pending' and id = t1), 'out of Pem''s queue (« À décider » reads under this rule)';
  assert not public._stream_entry_readable(t1), 'colours: not readable';
  r := public.set_journal_visibility(t1, false);
  assert r->>'refused' = 'not_found', 'Pem cannot unlock it: ' || r;
  begin
    perform public.journal_move_entry(t1, current_date - 1);
    assert false, 'Pem cannot move it';
  exception when no_data_found then null; end;
  begin
    update public.journal_entry set visibility = 'team' where id = t1;
    -- RLS hides the row: nothing updated, no error
    assert not found, 'admin update reaches nothing';
  exception when insufficient_privilege then null; end;
  r := public.decide_web_job(current_setting('t.jdone')::bigint, 'accepted', (select "ContactID" from public."Contact" order by 1 limit 1));
  assert r->>'refused' = 'private', 'no card linked to a private line: ' || r;
  r := public.journal_purge_tests(true);
  assert not exists (select 1 from jsonb_array_elements(r->'entries') x where (x->>'id')::bigint = current_setting('t.tt')::bigint),
    'the Test purge does not list T''s private test line: ' || r;
  -- Pem locks his own line, with O's correction
  r := public.set_journal_visibility(a1, true);
  assert r->>'ok' = 'true' and (r->>'lines')::int = 2, 'Pem locks his own: ' || r;
  assert exists (select 1 from public.journal_entry where id = a1 and visibility = 'private'), 'Pem reads his own private line';
  assert exists (select 1 from public.journal_entry where id = current_setting('t.a1c')::bigint), 'and O''s correction of it';
end $$;
reset role;

-- ── 3. O: reads neither T's nor Pem's private lines, nor O's own correction of Pem's line ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.o'), 'role', 'authenticated')::text, true);
do $$ begin
  assert public.is_team(), 'acting as O';
  assert not exists (select 1 from public.journal_entry where id in (current_setting('t.t1')::bigint, current_setting('t.a1')::bigint)), 'O reads no private line';
  assert not exists (select 1 from public.journal_entry where id = current_setting('t.a1c')::bigint), 'not even O''s own correction of a private line';
  assert not exists (select 1 from public.journal_entry_link where entry_id = current_setting('t.t1')::bigint), 'links follow';
end $$;
reset role;

-- ── 4. T unlocks: shared again, back in Pem's queue ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$ declare r jsonb; t1 bigint := current_setting('t.t1')::bigint;
begin
  r := public.set_journal_visibility(t1, false);
  assert r->>'ok' = 'true' and (r->>'lines')::int = 3, 'unlocked with its corrections: ' || r;
  assert (select review from public.journal_entry where id = t1) = 'pending', 'waits for Pem again';
  -- a line sent as private at birth is shared: private only through the door
  insert into public.journal_entry (kind, body, author_id, visibility) values ('note', 'T privée dès l''écriture (private test)', current_setting('t.t')::uuid, 'private');
  assert (select visibility from public.journal_entry where body = 'T privée dès l''écriture (private test)') = 'team', 'a new line is shared';
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$ begin
  assert exists (select 1 from public.journal_entry where id = current_setting('t.t1')::bigint), 'Pem reads it again';
  assert exists (select 1 from public.journal_entry where corrects_id = current_setting('t.t1')::bigint and author_id = current_setting('t.a')::uuid), 'and his correction';
  -- hide / review stay admin-only and still work for Pem
  update public.journal_entry set hidden_at = now(), hidden_by = current_setting('t.a')::uuid where id = current_setting('t.t2')::bigint;
  assert found, 'Pem still hides a shared line';
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$ begin
  begin
    update public.journal_entry set review = null where id = current_setting('t.t1')::bigint;
    assert false, 'T cannot clear review directly';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select 'stream_private test: all passed';
rollback;
