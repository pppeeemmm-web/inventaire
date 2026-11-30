-- Test for stream_mark.sql — on the THROWAWAY Docker copy only, NEVER live:
--   Get-Content supabase/sql/stream_mark.sql      | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
--   Get-Content supabase/sql/stream_mark.test.sql | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
-- Uses the copy's own accounts (pem.stress = admin, team.stress = team, outsider.stress made a second team member
-- inside this transaction) and the real read rules. Everything runs in ONE transaction and is ROLLED BACK: the copy
-- keeps nothing. Each assert names what it proves; the last line prints « stream_mark test: all passed ».

begin;

-- ── Accounts ──
select set_config('t.a', (select id::text from auth.users where email = 'pem.stress@example.test'), true);
select set_config('t.t', (select id::text from auth.users where email = 'team.stress@example.test'), true);
select set_config('t.o', (select id::text from auth.users where email = 'outsider.stress@example.test'), true);
-- (protect_admin_flags refuses a team flag change from anyone but an admin: written with triggers off, rolled back.)
set local session_replication_role = replica;
update public."Contact" set is_team_member = true where auth_user_id = current_setting('t.o')::uuid;
insert into public."Contact" ("Nom", auth_user_id, is_team_member)
  select 'Second membre (test)', current_setting('t.o')::uuid, true
  where not exists (select 1 from public."Contact" where auth_user_id = current_setting('t.o')::uuid);

-- ── Items (written as the database owner, triggers off, so the rows are exactly as described) ──
--   e1  Pem's note                     e2  Pem's private note            e3  T's input waiting for Pem
--   e4  Pem's voice line (v1)          e5  a correction of e1            e7  T's held scan line (d1)
--   e8  a test note                    e9  a test voice line (v3)        e10 a hidden note
--   e11 Pem's spark                    e12 a test voice line (v4) + e13 a real voice line (v4): v4 is shared
--   e14 a test scan line (d4)
--   v2  O's voice note, no line        d2  a research note, no line      d3  a contract (not a stream item)
do $$
declare
  a uuid := current_setting('t.a')::uuid; t uuid := current_setting('t.t')::uuid; o uuid := current_setting('t.o')::uuid;
  v1 uuid := gen_random_uuid(); v2 uuid := gen_random_uuid(); v3 uuid := gen_random_uuid(); v4 uuid := gen_random_uuid();
  d1 uuid := gen_random_uuid(); d2 uuid := gen_random_uuid(); d3 uuid := gen_random_uuid(); d4 uuid := gen_random_uuid();
  id bigint;
begin
  insert into public.voice_note (id, user_id, transcript) values
    (v1, a, 'voix de Pem'), (v2, o, 'voix du second membre'), (v3, a, 'voix test'), (v4, a, 'voix partagée');
  insert into public.document (id, kind, name) values
    (d1, 'scan', 'scan test'), (d2, 'recherche', 'recherche test'), (d3, 'contrat', 'contrat test'), (d4, 'scan', 'scan à purger');
  perform set_config('t.v1', v1::text, true); perform set_config('t.v2', v2::text, true);
  perform set_config('t.v3', v3::text, true); perform set_config('t.v4', v4::text, true);
  perform set_config('t.d1', d1::text, true); perform set_config('t.d2', d2::text, true);
  perform set_config('t.d3', d3::text, true); perform set_config('t.d4', d4::text, true);
  insert into public.journal_entry (kind, body, author_id) values ('note', 'Remind me /hub (stream test)', a) returning journal_entry.id into id; perform set_config('t.e1', id::text, true);
  insert into public.journal_entry (kind, body, author_id, visibility) values ('note', 'privé (stream test)', a, 'private') returning journal_entry.id into id; perform set_config('t.e2', id::text, true);
  insert into public.journal_entry (kind, body, author_id, review) values ('note', 'entrée équipe en attente (stream test)', t, 'pending') returning journal_entry.id into id; perform set_config('t.e3', id::text, true);
  insert into public.journal_entry (kind, body, author_id, voice_note_id) values ('voice', 'voix (stream test)', a, v1) returning journal_entry.id into id; perform set_config('t.e4', id::text, true);
  insert into public.journal_entry (kind, body, author_id, corrects_id) values ('note', 'correction (stream test)', a, current_setting('t.e1')::bigint) returning journal_entry.id into id; perform set_config('t.e5', id::text, true);
  insert into public.journal_entry (kind, body, author_id, document_id, review) values ('note', 'texte du scan (stream test)', t, d1, 'pending') returning journal_entry.id into id; perform set_config('t.e7', id::text, true);
  insert into public.journal_entry (kind, body, author_id) values ('note', 'note test à purger (stream test)', a) returning journal_entry.id into id; perform set_config('t.e8', id::text, true);
  insert into public.journal_entry (kind, body, author_id, voice_note_id) values ('voice', 'voix test à purger (stream test)', a, v3) returning journal_entry.id into id; perform set_config('t.e9', id::text, true);
  insert into public.journal_entry (kind, body, author_id, hidden_at, hidden_by) values ('note', 'cachée (stream test)', a, now(), a) returning journal_entry.id into id; perform set_config('t.e10', id::text, true);
  insert into public.journal_entry (kind, body, author_id) values ('spark', 'étincelle (stream test)', a) returning journal_entry.id into id; perform set_config('t.e11', id::text, true);
  insert into public.journal_entry (kind, body, author_id, voice_note_id) values ('voice', 'voix partagée, ligne test (stream test)', a, v4) returning journal_entry.id into id; perform set_config('t.e12', id::text, true);
  insert into public.journal_entry (kind, body, author_id, voice_note_id) values ('voice', 'voix partagée, vraie ligne (stream test)', a, v4) returning journal_entry.id into id; perform set_config('t.e13', id::text, true);
  insert into public.journal_entry (kind, body, author_id, document_id) values ('note', 'scan test à purger (stream test)', a, d4) returning journal_entry.id into id; perform set_config('t.e14', id::text, true);
  insert into public.journal_entry_label (entry_id, label, created_by) values
    (current_setting('t.e8')::bigint, 'test', a), (current_setting('t.e9')::bigint, 'test', a),
    (current_setting('t.e12')::bigint, 'test', a), (current_setting('t.e14')::bigint, 'test', a);
  -- The PC's runs (as the agent would queue them).
  insert into public.ai_job (kind, target_id, status) values ('stream', 'entry:' || current_setting('t.e1'), 'running') returning ai_job.id into id; perform set_config('t.j1', id::text, true);
  insert into public.ai_job (kind, target_id, status) values ('stream', 'entry:' || current_setting('t.e11'), 'running') returning ai_job.id into id; perform set_config('t.j11', id::text, true);
  insert into public.ai_job (kind, target_id, status) values ('stream', 'document:' || d2, 'done') returning ai_job.id into id; perform set_config('t.jd2', id::text, true);
  insert into public.ai_job (kind, target_id, status) values ('stream', 'document:' || d3, 'done') returning ai_job.id into id; perform set_config('t.jd3', id::text, true);
  insert into public.ai_job (kind, target_id, status) values ('stream', 'entry:' || current_setting('t.e8'), 'done') returning ai_job.id into id; perform set_config('t.j8', id::text, true);
  insert into public.ai_job (kind, target_id, status) values ('stream', 'document:' || d4, 'done') returning ai_job.id into id; perform set_config('t.jd4', id::text, true);
  insert into public.ai_job (kind, target_id, status) values ('stream', 'voice:' || v4, 'done') returning ai_job.id into id; perform set_config('t.jv4', id::text, true);
end $$;
set local session_replication_role = origin;

-- ── 1. Grants: visitors nothing; nobody writes the table directly; only the PC guesses ──
do $$
begin
  assert not has_table_privilege('anon', 'public.stream_mark', 'select'), 'visitor cannot read';
  assert not has_table_privilege('authenticated', 'public.stream_mark', 'insert'), 'signed-in cannot insert';
  assert not has_table_privilege('authenticated', 'public.stream_mark', 'update'), 'signed-in cannot update';
  assert not has_table_privilege('authenticated', 'public.stream_mark', 'delete'), 'signed-in cannot delete';
  assert not has_table_privilege('service_role', 'public.stream_mark', 'insert'), 'service role cannot insert (only through guess_stream_mark)';
  assert not has_table_privilege('service_role', 'public.stream_mark', 'update'), 'service role cannot update';
  assert not has_table_privilege('service_role', 'public.stream_mark', 'delete'), 'service role cannot delete';
  assert not has_function_privilege('anon', 'public.set_stream_mark(bigint, uuid, uuid, text[])', 'execute'), 'visitor cannot set';
  assert not has_function_privilege('anon', 'public.decide_stream_mark(bigint, text)', 'execute'), 'visitor cannot decide';
  assert not has_function_privilege('anon', 'public._stream_item_readable(bigint, uuid, uuid)', 'execute'), 'visitor cannot call the read helper';
  assert not has_function_privilege('anon', 'public._stream_entry_readable(bigint)', 'execute'), 'visitor cannot call the line helper';
  assert not has_function_privilege('authenticated', 'public.guess_stream_mark(bigint, uuid, uuid, text[], bigint)', 'execute'), 'signed-in cannot guess';
  assert has_function_privilege('service_role', 'public.guess_stream_mark(bigint, uuid, uuid, text[], bigint)', 'execute'), 'the PC can guess';
  assert not has_function_privilege('authenticated', 'public._stream_item_markable(bigint, uuid, uuid)', 'execute'), 'helper not callable';
end $$;

-- Signed in but with no user id: forbidden.
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
do $$ begin
  assert public.set_stream_mark(current_setting('t.e1')::bigint, null, null, array['business'])->>'refused' = 'forbidden', 'no user: forbidden';
end $$;
reset role;

-- ── 2. A team member: their change waits; what they cannot read answers not_found ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb;
  e1 bigint := current_setting('t.e1')::bigint; e2 bigint := current_setting('t.e2')::bigint; e3 bigint := current_setting('t.e3')::bigint;
  e4 bigint := current_setting('t.e4')::bigint; e5 bigint := current_setting('t.e5')::bigint;
  e10 bigint := current_setting('t.e10')::bigint; e11 bigint := current_setting('t.e11')::bigint;
  v1 uuid := current_setting('t.v1')::uuid; v2 uuid := current_setting('t.v2')::uuid;
  d1 uuid := current_setting('t.d1')::uuid; d2 uuid := current_setting('t.d2')::uuid; d3 uuid := current_setting('t.d3')::uuid;
begin
  assert public.is_team() and not public.is_admin(), 'acting as a team member';
  r := public.set_stream_mark(e1, null, null, array['business']);
  assert r->>'state' = 'waiting', 'team change waits: ' || r;
  assert (select count(*) from public.stream_mark where entry_id = e1 and state = 'waiting') = 1, 'author reads their waiting change';
  assert public.set_stream_mark(e1, null, null, array['business'])->>'refused' = 'nothing', 'same change again = nothing';
  r := public.set_stream_mark(e1, null, null, array['operations', 'creation']);
  assert r->>'state' = 'waiting', 'a second change replaces their own';
  assert (select streams from public.stream_mark where entry_id = e1 and state = 'waiting' and removed_at is null) = array['creation', 'operations'], 'streams kept in the fixed order';
  assert (select count(*) from public.stream_mark where entry_id = e1 and state = 'waiting' and removed_at is not null) = 1, 'the replaced one is history';
  assert public.set_stream_mark(e3, null, null, array['business'])->>'state' = 'waiting', 'the author of a held input may colour it';
  assert public.set_stream_mark(e2, null, null, array['business'])->>'refused' = 'not_found', 'another author''s private line';
  assert public.set_stream_mark(e10, null, null, array['business'])->>'refused' = 'not_found', 'a hidden line (team)';
  assert public.set_stream_mark(999999999, null, null, array['business'])->>'refused' = 'not_found', 'a missing line';
  assert not public._stream_item_readable(999999999, null, null) and not public._stream_item_readable(e2, null, null), 'missing and unreadable answer alike';
  assert public.set_stream_mark(e4, null, null, array['business'])->>'refused' = 'key', 'a voice line is coloured through its voice note';
  assert public.set_stream_mark(e5, null, null, array['business'])->>'refused' = 'key', 'a correction is never an item';
  assert public.set_stream_mark(e1, v1, null, array['business'])->>'refused' = 'key', 'two keys';
  assert public.set_stream_mark(null, null, null, array['business'])->>'refused' = 'key', 'no key';
  assert public.set_stream_mark(null, null, d3, array['business'])->>'refused' = 'key', 'a contract is not a stream item';
  assert public.set_stream_mark(e11, null, null, array['creation', 'creation'])->>'refused' = 'streams', 'a colour twice';
  assert public.set_stream_mark(e11, null, null, array['life'])->>'refused' = 'streams', 'an unknown stream';
  assert public.set_stream_mark(e11, null, null, array['creation', null])->>'refused' = 'streams', 'a null stream';
  assert public.set_stream_mark(e11, null, null, null)->>'refused' = 'streams', 'a null list';
  assert public.set_stream_mark(null, v1, null, array['creation'])->>'state' = 'waiting', 'another''s voice note, read through its line';
  assert public.set_stream_mark(null, v2, null, array['creation'])->>'refused' = 'not_found', 'another''s voice note with no line';
  assert public.set_stream_mark(null, null, d2, array['operations'])->>'state' = 'waiting', 'a research note';
  assert public.set_stream_mark(null, null, d1, array['operations'])->>'state' = 'waiting', 'their own held scan';
  r := public.set_stream_mark(null, null, d2, '{}');
  assert r->>'state' = 'withdrawn', 'empty = withdraw their own change: ' || r;
  assert public.set_stream_mark(null, null, d2, '{}')->>'refused' = 'nothing', 'nothing left to withdraw';
  assert public.decide_stream_mark(1, 'accepted')->>'refused' = 'forbidden', 'a team member cannot decide';
  begin
    insert into public.stream_mark (entry_id, streams, state, set_by) values (e11, array['business'], 'set', auth.uid());
    assert false, 'direct insert must be refused';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.ai_job (kind, target_id) values ('stream', 'entry:' || e11);
    assert false, 'a team member cannot queue a PC run';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ── 3. A second team member: another's waiting change is not theirs to see; a held input / scan stays with its readers ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.o'), 'role', 'authenticated')::text, true);
do $$
declare e1 bigint := current_setting('t.e1')::bigint; e3 bigint := current_setting('t.e3')::bigint; d1 uuid := current_setting('t.d1')::uuid;
begin
  assert public.is_team() and not public.is_admin(), 'acting as a second team member';
  assert (select count(*) from public.stream_mark where entry_id = e1) = 0, 'another member''s waiting change is hidden';
  assert (select count(*) from public.stream_mark where entry_id = e3) = 0, 'a held input''s colour is hidden';
  assert public.set_stream_mark(e3, null, null, array['business'])->>'refused' = 'not_found', 'another member''s pending input';
  assert public.set_stream_mark(null, null, d1, array['business'])->>'refused' = 'not_found', 'a scan whose line is held for someone else';
end $$;
reset role;

-- ── 4. The PC: a guess never goes over a hand colour, and is made once ──
set local role service_role;
do $$
declare r jsonb;
  e1 bigint := current_setting('t.e1')::bigint; e8 bigint := current_setting('t.e8')::bigint; e11 bigint := current_setting('t.e11')::bigint;
  d2 uuid := current_setting('t.d2')::uuid; d3 uuid := current_setting('t.d3')::uuid;
  j1 bigint := current_setting('t.j1')::bigint; j11 bigint := current_setting('t.j11')::bigint;
  jd2 bigint := current_setting('t.jd2')::bigint; jd3 bigint := current_setting('t.jd3')::bigint; j8 bigint := current_setting('t.j8')::bigint;
begin
  assert public.guess_stream_mark(e1, null, null, array['operations'], j1)->>'refused' = 'hand', 'a team member''s waiting change wins over a guess';
  assert public.guess_stream_mark(e11, null, null, array['creation'], j1)->>'refused' = 'job', 'a job for another item';
  assert public.guess_stream_mark(e11, null, null, array['creation', 'business', 'operations'], j11)->>'refused' = 'streams', 'three streams from the PC';
  assert public.guess_stream_mark(e11, null, null, '{}', j11)->>'refused' = 'streams', '« ? » is no call';
  assert public.guess_stream_mark(null, null, d3, array['business'], jd3)->>'refused' = 'gone', 'not a stream item';
  r := public.guess_stream_mark(e11, null, null, array['creation'], j11);
  assert (r->>'ok')::boolean, 'a guess: ' || r;
  assert public.guess_stream_mark(e11, null, null, array['business'], j11)->>'refused' = 'already', 'a second guess';
  r := public.guess_stream_mark(null, null, d2, array['operations', 'business'], jd2);
  assert (r->>'ok')::boolean, 'a research note guessed (its team change was withdrawn): ' || r;
  assert (public.guess_stream_mark(e8, null, null, array['operations'], j8)->>'ok')::boolean, 'a test line guessed';
  begin
    insert into public.stream_mark (entry_id, streams, state, from_job) values (e1, array['business'], 'guessed', j1);
    assert false, 'the PC cannot write the table directly';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- ── 5. Pem: his colour wins; he decides the team's changes ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb; m bigint;
  e1 bigint := current_setting('t.e1')::bigint; e2 bigint := current_setting('t.e2')::bigint; e8 bigint := current_setting('t.e8')::bigint;
  e10 bigint := current_setting('t.e10')::bigint; e11 bigint := current_setting('t.e11')::bigint;
  v1 uuid := current_setting('t.v1')::uuid; v2 uuid := current_setting('t.v2')::uuid; v3 uuid := current_setting('t.v3')::uuid; v4 uuid := current_setting('t.v4')::uuid;
  d1 uuid := current_setting('t.d1')::uuid; d4 uuid := current_setting('t.d4')::uuid;
begin
  assert public.is_admin(), 'acting as Pem';
  assert (select count(*) from public.stream_mark where entry_id = e1 and state = 'waiting' and removed_at is null) = 1, 'Pem reads the team''s waiting changes';
  r := public.set_stream_mark(e11, null, null, array['business']);
  assert r->>'state' = 'set', 'Pem sets over a guess: ' || r;
  assert (select removed_by from public.stream_mark where entry_id = e11 and state = 'guessed') = auth.uid(), 'the guess is history, removed by Pem';
  assert public.set_stream_mark(e11, null, null, array['business'])->>'refused' = 'nothing', 'same colour again = nothing';
  assert public.set_stream_mark(e11, null, null, '{}')->>'state' = 'set', '« no colour by hand »';
  assert (select streams from public.stream_mark where entry_id = e11 and removed_at is null) = '{}', 'an empty set colour is kept';
  -- Decisions.
  m := (select id from public.stream_mark where entry_id = e1 and state = 'waiting' and removed_at is null);
  r := public.decide_stream_mark(m, 'accepted');
  assert r->>'state' = 'set', 'accepted: ' || r;
  assert (select state = 'set' and decided_by = auth.uid() from public.stream_mark where id = m), 'the change became the colour';
  assert public.decide_stream_mark(m, 'accepted')->>'refused' = 'gone', 'a second answer is gone, not ok';
  assert public.decide_stream_mark(m, 'maybe')->>'refused' = 'decision', 'unknown decision';
  m := (select id from public.stream_mark where voice_note_id = v1 and state = 'waiting' and removed_at is null);
  assert public.decide_stream_mark(m, 'refused')->>'state' = 'refused', 'refused';
  assert (select removed_at is not null from public.stream_mark where id = m), 'a refused change is history';
  assert public.decide_stream_mark(999999999, 'accepted')->>'refused' = 'gone', 'a missing mark';
  -- Colours for the next blocks.
  assert public.set_stream_mark(e2, null, null, array['business'])->>'state' = 'set', 'Pem colours his private line';
  assert public.set_stream_mark(e10, null, null, array['business'])->>'state' = 'set', 'Pem colours a hidden line';
  assert public.set_stream_mark(null, null, d1, array['operations'])->>'state' = 'set', 'Pem colours the held scan';
  assert public.set_stream_mark(null, v2, null, array['creation'])->>'state' = 'set', 'Pem colours a voice note with no line';
  assert public.set_stream_mark(e8, null, null, array['creation'])->>'state' = 'set', 'Pem sets a guessed test line';
  assert public.set_stream_mark(null, v3, null, array['creation'])->>'state' = 'set', 'a test voice note coloured';
  assert public.set_stream_mark(null, v4, null, array['creation'])->>'state' = 'set', 'a shared voice note coloured';
  assert public.set_stream_mark(null, null, d4, array['operations'])->>'state' = 'set', 'a test scan coloured';
end $$;
reset role;

-- After Pem's « no colour », the PC does not guess again.
set local role service_role;
do $$ begin
  assert public.guess_stream_mark(current_setting('t.e11')::bigint, null, null, array['creation'], current_setting('t.j11')::bigint)->>'refused' = 'hand', 'no colour by hand stops the PC';
end $$;
reset role;

-- ── 5b. A team member's change never moves the shown colour; choosing the shown colour withdraws it ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb; e1 bigint := current_setting('t.e1')::bigint;
  shown_before bigint := (select id from public.stream_mark where entry_id = current_setting('t.e1')::bigint and state = 'set' and removed_at is null);
begin
  assert public.set_stream_mark(e1, null, null, array['business'])->>'state' = 'waiting', 'a new team change';
  assert (select id from public.stream_mark where entry_id = e1 and state = 'set' and removed_at is null) = shown_before, 'the shown colour did not move';
  r := public.set_stream_mark(e1, null, null, array['creation', 'operations']);
  assert r->>'state' = 'withdrawn', 'choosing the colour already shown withdraws the change: ' || r;
  assert public.set_stream_mark(e1, null, null, array['creation', 'operations'])->>'refused' = 'nothing', 'and then nothing';
end $$;
reset role;

-- ── 5c. Who reads which colours (read and set agree) ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.o'), 'role', 'authenticated')::text, true);
do $$ begin
  assert (select count(*) from public.stream_mark where entry_id = current_setting('t.e1')::bigint and state = 'set' and removed_at is null) = 1, 'the team reads Pem''s colour';
  assert (select count(*) from public.stream_mark where document_id = current_setting('t.d2')::uuid and state = 'guessed') = 1, 'the team reads a guess';
  assert (select count(*) from public.stream_mark where entry_id = current_setting('t.e2')::bigint) = 0, 'a private line''s colour is hidden';
  assert (select count(*) from public.stream_mark where entry_id = current_setting('t.e10')::bigint) = 0, 'a hidden line''s colour is hidden from the team';
  assert (select count(*) from public.stream_mark where document_id = current_setting('t.d1')::uuid) = 0, 'a held scan''s colour stays with its readers';
  assert (select count(*) from public.stream_mark where voice_note_id = current_setting('t.v2')::uuid) = 1, 'their own voice note''s colour';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$ begin
  assert (select count(*) from public.stream_mark where document_id = current_setting('t.d1')::uuid and removed_at is null and state = 'set') = 1, 'the scan''s author reads its colour';
  assert (select count(*) from public.stream_mark where entry_id = current_setting('t.e3')::bigint) = 1, 'the held input''s author reads their change';
  assert (select count(*) from public.stream_mark where voice_note_id = current_setting('t.v2')::uuid) = 0, 'another''s voice note with no line: hidden';
  assert (select count(*) from public.stream_mark where voice_note_id = current_setting('t.v1')::uuid and state = 'waiting') = 1, 'their own refused change stays readable as history';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$ begin
  assert (select count(*) from public.stream_mark where entry_id = current_setting('t.e2')::bigint) = 1, 'Pem reads his private line''s colour';
  assert (select count(*) from public.stream_mark where entry_id = current_setting('t.e10')::bigint) = 1, 'Pem reads a hidden line''s colour';
end $$;
reset role;

-- ── 6. History is never rewritten (as the database owner: the guard holds even there) ──
do $$
declare m bigint := (select id from public.stream_mark where entry_id = current_setting('t.e1')::bigint and state = 'set' and removed_at is null);
begin
  begin update public.stream_mark set streams = array['business'] where id = m; assert false, 'streams frozen';
  exception when check_violation then null; end;
  begin delete from public.stream_mark where id = m; assert false, 'no delete';
  exception when insufficient_privilege then null; end;
  update public.stream_mark set removed_at = now(), removed_by = current_setting('t.a')::uuid where id = m;
  begin update public.stream_mark set removed_by = current_setting('t.t')::uuid where id = m; assert false, 'removed once';
  exception when check_violation then null; end;
  begin update public.stream_mark set state = 'set', decided_at = now(), decided_by = current_setting('t.a')::uuid
         where entry_id = current_setting('t.e11')::bigint and state = 'guessed'; assert false, 'guessed → set refused';
  exception when check_violation then null; end;
end $$;

-- ── 7. One live colour per item, for each key kind (the database, not only the doors) ──
do $$
declare a uuid := current_setting('t.a')::uuid; t uuid := current_setting('t.t')::uuid;
begin
  begin insert into public.stream_mark (entry_id, streams, state, set_by) values (current_setting('t.e11')::bigint, array['business'], 'set', a); assert false, 'two shown (line)';
  exception when unique_violation then null; end;
  begin insert into public.stream_mark (voice_note_id, streams, state, set_by) values (current_setting('t.v2')::uuid, array['business'], 'set', a); assert false, 'two shown (voice)';
  exception when unique_violation then null; end;
  begin insert into public.stream_mark (document_id, streams, state, set_by) values (current_setting('t.d1')::uuid, array['business'], 'set', a); assert false, 'two shown (document)';
  exception when unique_violation then null; end;
  insert into public.stream_mark (entry_id, streams, state, set_by) values (current_setting('t.e11')::bigint, array['business'], 'waiting', t);
  begin insert into public.stream_mark (entry_id, streams, state, set_by) values (current_setting('t.e11')::bigint, array['operations'], 'waiting', t); assert false, 'two waiting by one author (line)';
  exception when unique_violation then null; end;
  insert into public.stream_mark (voice_note_id, streams, state, set_by) values (current_setting('t.v2')::uuid, array['business'], 'waiting', t);
  begin insert into public.stream_mark (voice_note_id, streams, state, set_by) values (current_setting('t.v2')::uuid, array['operations'], 'waiting', t); assert false, 'two waiting by one author (voice)';
  exception when unique_violation then null; end;
  -- (d1 has T's change already from block 2.)
  begin insert into public.stream_mark (document_id, streams, state, set_by) values (current_setting('t.d1')::uuid, array['creation'], 'waiting', t); assert false, 'two waiting by one author (document)';
  exception when unique_violation then null; end;
  begin insert into public.stream_mark (entry_id, voice_note_id, streams, state, set_by) values (current_setting('t.e11')::bigint, current_setting('t.v2')::uuid, array['business'], 'waiting', a); assert false, 'two keys';
  exception when check_violation then null; end;
  begin insert into public.stream_mark (entry_id, streams, state, set_by) values (current_setting('t.e8')::bigint, array['life'], 'waiting', a); assert false, 'an unknown stream (check)';
  exception when check_violation then null; end;
  begin insert into public.stream_mark (entry_id, streams, state, from_job) values (current_setting('t.e8')::bigint, array['business', 'creation', 'operations'], 'guessed', 1); assert false, 'a guess of three';
  exception when check_violation then null; end;
  begin insert into public.stream_mark (entry_id, streams, state) values (current_setting('t.e8')::bigint, array['business'], 'guessed'); assert false, 'a guess with no job';
  exception when check_violation then null; end;
  begin insert into public.ai_job (kind, target_id, status) values ('stream', 'entry:' || current_setting('t.e11'), 'waiting'); assert false, 'one guess run per item';
  exception when unique_violation then null; end;
end $$;

-- ── 8. The team deletes a research note, Pem a voice note (as the screens do, under their own rules): colours go with them ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$ declare d2 uuid := current_setting('t.d2')::uuid;
begin
  delete from public.document where id = d2;
  assert not exists (select 1 from public.document where id = d2), 'the team member deleted the research note';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$ declare v2 uuid := current_setting('t.v2')::uuid;
begin
  delete from public.voice_note where id = v2;
  assert not exists (select 1 from public.voice_note where id = v2), 'Pem deleted the voice note';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.stream_mark where document_id = current_setting('t.d2')::uuid) = 0, 'cascade passed the guard (document)';
  assert (select count(*) from public.stream_mark where voice_note_id = current_setting('t.v2')::uuid) = 0, 'cascade passed the guard (voice)';
end $$;

-- ── 9. The Test purge removes the colours and the PC runs of what it deletes, nothing else ──
-- Colours on purged items: e8 (guessed then set = 2 rows), v3 (1), d4 (1) = 4; v4 is shared with a real line: kept.
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$
declare dry jsonb; done jsonb; before_other int;
  e8 bigint := current_setting('t.e8')::bigint; v3 uuid := current_setting('t.v3')::uuid; e11 bigint := current_setting('t.e11')::bigint;
  v4 uuid := current_setting('t.v4')::uuid; d4 uuid := current_setting('t.d4')::uuid;
begin
  assert (select count(*) from public.stream_mark where entry_id = e8) = 2, 'the test line has a guess and a set colour';
  before_other := (select count(*) from public.stream_mark where entry_id = e11);
  dry := public.journal_purge_tests(true);
  assert (dry->>'colours')::int = 4, 'the dry run counts exactly the colours of what goes: ' || (dry->>'colours');
  done := public.journal_purge_tests(false);
  assert (done->>'colours')::int = 4, 'the real run agrees: ' || (done->>'colours');
  assert not exists (select 1 from public.journal_entry where id = e8), 'the test line is gone';
  assert not exists (select 1 from public.voice_note where id = v3), 'its own voice note is gone';
  assert not exists (select 1 from public.document where id = d4), 'its own scan is gone';
  assert exists (select 1 from public.voice_note where id = v4), 'the shared voice note stays';
  assert (select count(*) from public.stream_mark where entry_id = e11) = before_other, 'a real line keeps its colours';
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from public.stream_mark where entry_id = current_setting('t.e8')::bigint), 'the test line''s colours are gone';
  assert not exists (select 1 from public.stream_mark where voice_note_id = current_setting('t.v3')::uuid), 'the test voice note''s colours are gone';
  assert not exists (select 1 from public.stream_mark where document_id = current_setting('t.d4')::uuid), 'the test scan''s colours are gone';
  assert exists (select 1 from public.stream_mark where voice_note_id = current_setting('t.v4')::uuid and removed_at is null), 'the shared voice note keeps its colour';
  assert not exists (select 1 from public.ai_job where id = current_setting('t.j8')::bigint), 'the PC run of the test line is gone';
  assert not exists (select 1 from public.ai_job where id = current_setting('t.jd4')::bigint), 'the PC run of the test scan is gone';
  assert exists (select 1 from public.ai_job where id = current_setting('t.jv4')::bigint), 'the shared voice note''s PC run stays';
  assert exists (select 1 from public.ai_job where id = current_setting('t.j11')::bigint), 'a real line''s PC run stays';
end $$;

select 'stream_mark test: all passed' as result;
rollback;
