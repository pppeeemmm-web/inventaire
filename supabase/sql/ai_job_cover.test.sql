-- Test for ai_job_cover.sql — the throwaway Docker copy only, NEVER live. One transaction that rolls back:
--   $f = 'supabase/sql'
--   ( "begin;"; Get-Content $f/ai_job_cover.sql; Get-Content $f/ai_job_cover.test.sql; "rollback;" ) |
--     docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
-- Fake accounts of the copy: 13 admin (also team), 14 team (not admin), 15 outsider (not team; made a second TEAM member
-- here, inside the transaction, to prove one team member never reads another's cover job). Each assert names its proof.

-- (A trigger lets only an admin change role flags: the flip below is done signed in as the admin.)
select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where "ContactID" = 13;
set local role authenticated;
update public."Contact" set is_team_member = true where "ContactID" = 15;
reset role;

-- The admin queues a cover job as the owner of the table would see it (admin_all), to be the « someone else's job ».
select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where "ContactID" = 13;
set local role authenticated;
insert into public.ai_job (kind, target_id, payload)
  values ('cover', 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '{"key":"covers/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.avif"}');
reset role;

-- The constraint lists all 9 kinds (the live list + cover), nothing dropped.
do $$
declare d text := (select pg_get_constraintdef(oid) from pg_constraint where conname = 'ai_job_kind_ck');
begin
  assert d ~ 'embed' and d ~ 'voice' and d ~ 'describe' and d ~ 'card' and d ~ 'web' and d ~ 'equipment' and d ~ 'scan'
     and d ~ 'stream' and d ~ 'cover', 'kind check lists the 8 live kinds + cover: ' || d;
end $$;

-- As team member 14.
select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where "ContactID" = 14;
set local role authenticated;

do $$
declare
  me uuid := auth.uid(); ok boolean; n int;
  good_key text := 'covers/bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.avif';
begin
  assert not public.is_admin() and public.is_team(), 'signed in as a team member who is not admin';

  -- A cover job for yourself, waiting, with its own key: passes.
  insert into public.ai_job (kind, target_id, payload) values ('cover', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', jsonb_build_object('key', good_key));
  assert (select requested_by from public.ai_job where target_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') = me, 'requested_by = me';

  -- Refused: a result already set, a decision set, another asker, not waiting.
  ok := false; begin insert into public.ai_job (kind, target_id, payload, result) values ('cover', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '{"key":"covers/cccccccc-cccc-cccc-cccc-cccccccccccc.avif"}', '{"title":"x"}');
    exception when insufficient_privilege then ok := true; end;
  assert ok, 'cover with a result set refused';
  ok := false; begin insert into public.ai_job (kind, target_id, payload, decision) values ('cover', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '{"key":"covers/cccccccc-cccc-cccc-cccc-cccccccccccc.avif"}', 'accepted');
    exception when insufficient_privilege then ok := true; end;
  assert ok, 'cover with a decision set refused';
  ok := false; begin insert into public.ai_job (kind, target_id, payload, requested_by) values ('cover', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '{"key":"covers/cccccccc-cccc-cccc-cccc-cccccccccccc.avif"}', '00000000-0000-0000-0000-00000000000a');
    exception when insufficient_privilege then ok := true; end;
  assert ok, 'cover for another requested_by refused';
  ok := false; begin insert into public.ai_job (kind, target_id, payload, status) values ('cover', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '{"key":"covers/cccccccc-cccc-cccc-cccc-cccccccccccc.avif"}', 'done');
    exception when insufficient_privilege then ok := true; end;
  assert ok, 'cover not waiting refused';

  -- Refused: a key outside covers/, a wrong shape, a key whose uuid is not the target_id, no key.
  ok := false; begin insert into public.ai_job (kind, target_id, payload) values ('cover', 'K_1_deadbeef', '{"key":"cards/K_1_deadbeef.avif"}');
    exception when insufficient_privilege then ok := true; end;
  assert ok, 'cover job aimed at a card photo refused';
  ok := false; begin insert into public.ai_job (kind, target_id, payload) values ('cover', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '{"key":"covers/cccccccc-cccc-cccc-cccc-cccccccccccc.pdf"}');
    exception when insufficient_privilege then ok := true; end;
  assert ok, 'cover job aimed at a non-avif refused';
  ok := false; begin insert into public.ai_job (kind, target_id, payload) values ('cover', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '{"key":"covers/dddddddd-dddd-dddd-dddd-dddddddddddd.avif"}');
    exception when insufficient_privilege then ok := true; end;
  assert ok, 'cover job whose target_id is not the key''s uuid refused';
  ok := false; begin insert into public.ai_job (kind, target_id, payload) values ('cover', 'cccccccc-cccc-cccc-cccc-cccccccccccc', '{}');
    exception when insufficient_privilege then ok := true; end;
  assert ok, 'cover job with no key refused';
  ok := false; begin insert into public.ai_job (kind, target_id, payload) values ('cover', null, jsonb_build_object('key', good_key));
    exception when insufficient_privilege then ok := true; end;
  assert ok, 'cover job with no target refused';

  -- The constraint refuses an unknown kind (policy aside: an admin-style insert would reach it; here the policy answers first).
  ok := false; begin insert into public.ai_job (kind, target_id, payload) values ('xyz', 'x', '{}');
    exception when insufficient_privilege or check_violation then ok := true; end;
  assert ok, 'kind xyz refused';

  -- The other kinds the policy served still pass (nothing dropped): card, equipment, scan; web and stream still do not.
  insert into public.ai_job (kind, target_id, payload) values ('card', '99991', '{"key":"cards/K_99991_abcdef12.avif"}');
  insert into public.ai_job (kind, target_id, payload) values ('equipment', 'walk-1', '{"text":"x"}');
  insert into public.ai_job (kind, target_id, payload) values ('scan', 'scan-1', '{"key":"x"}');
  ok := false; begin insert into public.ai_job (kind, target_id, payload) values ('web', 'name:1:x', '{}');
    exception when insufficient_privilege then ok := true; end;
  assert ok, 'web still not insertable by a team member';
  ok := false; begin insert into public.ai_job (kind, target_id, payload) values ('stream', 'entry:1', '{}');
    exception when insufficient_privilege then ok := true; end;
  assert ok, 'stream still not insertable by a team member';

  -- Reads: my own cover job yes; the admin's cover job no; my card job no (only equipment + own cover are readable).
  select count(*) into n from public.ai_job where kind = 'cover' and target_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  assert n = 1, 'team member reads its own cover job';
  select count(*) into n from public.ai_job where target_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  assert n = 0, 'team member does not read the admin''s cover job';
  select count(*) into n from public.ai_job where kind = 'card';
  assert n = 0, 'team member still reads no card job';
  select count(*) into n from public.ai_job where kind = 'equipment';
  assert n = 1, 'team member still reads equipment jobs (unchanged rule)';

  -- No update / delete (the stale cover stays for the robot to close).
  update public.ai_job set status = 'failed' where target_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  get diagnostics n = row_count;
  assert n = 0, 'team member cannot update a job';
end $$;
reset role;

-- As team member 15 (a second team member): sees nothing of 14's cover job; its own works.
select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where "ContactID" = 15;
set local role authenticated;
do $$
declare n int;
begin
  assert public.is_team() and not public.is_admin(), 'signed in as a second team member';
  select count(*) into n from public.ai_job where kind = 'cover';
  assert n = 0, 'user B reads nothing of A''s or the admin''s cover jobs';
  insert into public.ai_job (kind, target_id, payload) values ('cover', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee', '{"key":"covers/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee.avif"}');
  select count(*) into n from public.ai_job where kind = 'cover';
  assert n = 1, 'user B reads only its own cover job';
end $$;
reset role;

-- Not a team member any more (15 back to outsider): insert refused, reads nothing.
select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where "ContactID" = 13;
set local role authenticated;
update public."Contact" set is_team_member = false where "ContactID" = 15;
reset role;
select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where "ContactID" = 15;
set local role authenticated;
do $$
declare ok boolean := false; n int;
begin
  assert not public.is_team(), 'signed in as a non-team user';
  begin insert into public.ai_job (kind, target_id, payload) values ('cover', 'ffffffff-ffff-ffff-ffff-ffffffffffff', '{"key":"covers/ffffffff-ffff-ffff-ffff-ffffffffffff.avif"}');
    exception when insufficient_privilege then ok := true; end;
  assert ok, 'non-team cover insert refused';
  select count(*) into n from public.ai_job;
  assert n = 0, 'non-team reads no job';
end $$;
reset role;

-- Visitor (anon): no grant on ai_job at all.
set local role anon;
do $$
declare ok boolean := false; n int;
begin
  begin select count(*) into n from public.ai_job; exception when insufficient_privilege then ok := true; end;
  assert ok or n = 0, 'anon reads nothing of ai_job';
end $$;
reset role;

-- The admin still reads every job (admin_all unchanged): the cover job of the admin and of team members.
select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where "ContactID" = 13;
set local role authenticated;
do $$
begin
  assert (select count(*) from public.ai_job where kind = 'cover') >= 3, 'admin still reads every cover job';
end $$;
reset role;

select 'ai_job_cover.test.sql: all asserts passed' as result;
