-- Test for private_reminders.sql — on the THROWAWAY Docker copy only, NEVER live:
--   Get-Content supabase/sql/private_reminders.sql      | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
--   Get-Content supabase/sql/private_reminders.test.sql | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
-- Accounts: pem.stress = admin (A), team.stress = team (T), outsider.stress made a second team member (O) inside this
-- transaction; the visitor = role anon. One transaction, ROLLED BACK. Last line: « private_reminders test: all passed ».

begin;

select set_config('t.a', (select id::text from auth.users where email = 'pem.stress@example.test'), true);
select set_config('t.t', (select id::text from auth.users where email = 'team.stress@example.test'), true);
select set_config('t.o', (select id::text from auth.users where email = 'outsider.stress@example.test'), true);
set local session_replication_role = replica;
update public."Contact" set is_team_member = true where auth_user_id = current_setting('t.o')::uuid;
insert into public."Contact" ("Nom", auth_user_id, is_team_member)
  select 'Second membre (test)', current_setting('t.o')::uuid, true
  where not exists (select 1 from public."Contact" where auth_user_id = current_setting('t.o')::uuid);
update public."Contact" set is_team_member = true where auth_user_id = current_setting('t.t')::uuid;
select set_config('t.oc', (select min("ContactID")::text from public."Contact" where auth_user_id = current_setting('t.o')::uuid), true);
select set_config('t.tc', (select min("ContactID")::text from public."Contact" where auth_user_id = current_setting('t.t')::uuid), true);

-- Lines written as the owner with triggers off:  al  Pem's plain line   ts  T's shared line   and one `field` task.
do $$
declare id bigint;
begin
  insert into public.journal_entry (kind, body, author_id) values ('note', 'Pem ligne (pr test)', current_setting('t.a')::uuid)
    returning journal_entry.id into id; perform set_config('t.al', id::text, true);
  insert into public.journal_entry (kind, body, author_id) values ('note', 'T ligne partagée (pr test)', current_setting('t.t')::uuid)
    returning journal_entry.id into id; perform set_config('t.ts', id::text, true);
  insert into public.studio_task (kind, action, status, author_id) values ('field', 'tâche terrain (pr test)', 'active', current_setting('t.t')::uuid)
    returning studio_task.id into id; perform set_config('t.field', id::text, true);
end $$;
set local session_replication_role = origin;

-- ── 0. Grants ──
do $$ begin
  assert not has_function_privilege('anon', 'public.reminder_add(text, date, integer, bigint, boolean)', 'execute'), 'visitor cannot add';
  assert has_function_privilege('authenticated', 'public.reminder_add(text, date, integer, bigint, boolean)', 'execute'), 'signed-in reaches the door';
  assert to_regprocedure('public.reminder_add(text, date, integer, bigint)') is null, 'the old 4-argument door is gone';
  assert not has_table_privilege('anon', 'public.studio_task', 'select'), 'visitor cannot read studio_task';
end $$;

-- ── 1. Pem adds (R1, R2, R4) ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb; al bigint := current_setting('t.al')::bigint; oc int := current_setting('t.oc')::int;
begin
  assert public.is_admin(), 'acting as Pem';
  r := public.reminder_add('Pem privé (pr test)');
  assert r->>'private' = 'true', 'a new reminder is private: ' || r;
  assert (select visibility from public.journal_entry where id = (r->>'entry_id')::bigint) = 'private', 'its line is locked';
  perform set_config('t.ap', r->>'id', true);
  r := public.reminder_add('Pem équipe (pr test)', p_private => false);
  assert r->>'private' = 'false', '« Équipe »: shared: ' || r;
  assert (select visibility from public.journal_entry where id = (r->>'entry_id')::bigint) = 'team', 'its line is shared';
  begin
    perform public.reminder_add('Pem pour O privé (pr test)', p_for_contact => oc);
    assert false, 'private for O must fail';
  exception when others then assert sqlerrm = 'private_for_other', 'private for O: ' || sqlerrm; end;
  assert not exists (select 1 from public.journal_entry where body = 'Pem pour O privé (pr test)'), 'refused: no line left behind';
  r := public.reminder_add('Pem pour O (pr test)', p_for_contact => oc, p_private => false);
  assert r->>'private' = 'false' and r->>'for_user_id' = current_setting('t.o'), 'for O: shared: ' || r;
  -- ⏰ on Pem's own line, after he locks it (R2)
  r := public.set_journal_visibility(al, true);
  assert r->>'ok' = 'true', 'Pem locks his line: ' || r;
  begin
    perform public.reminder_add(p_entry => al, p_for_contact => oc);
    assert false, 'a reminder for O on a private line must fail';
  exception when others then assert sqlerrm = 'private_for_other', '⏰ for O on private: ' || sqlerrm; end;
  r := public.reminder_add(p_entry => al, p_private => false);  -- p_private is ignored on an existing line
  assert r->>'private' = 'true' and r->>'text' = 'Pem ligne (pr test)', '⏰ on own private line: private reminder: ' || r;
end $$;
reset role;

-- ── 2. T adds and changes; Pem cannot reach T's private reminder ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb; tc int := current_setting('t.tc')::int; oc int := current_setting('t.oc')::int; lk bigint;
begin
  assert public.is_team() and not public.is_admin(), 'acting as T';
  r := public.reminder_add('T privé (pr test)', p_for_contact => tc);  -- « Pour » moi: still private
  assert r->>'private' = 'true', 'T « pour moi »: private: ' || r;
  perform set_config('t.tp', r->>'id', true);
  perform set_config('t.tpl', r->>'entry_id', true);
  begin
    perform public.reminder_set((r->>'id')::bigint, null, oc);
    assert false, 'naming O on a private reminder must fail';
  exception when others then assert sqlerrm = 'private_for_other', 'set for O: ' || sqlerrm; end;
  r := public.reminder_set((r->>'id')::bigint, (now() at time zone 'Europe/Paris')::date, null);
  assert r->>'changed' = 'true' and r->>'private' = 'true', 'T dates its private reminder: ' || r;
  -- a direct write of a rappel row stays refused (doors only)
  update public.studio_task set action = 'x' where id = current_setting('t.tp')::bigint;
  assert not found, 'no direct update of a rappel';
  -- a link on the private line (#12 / pick), allowed to its author
  insert into public.journal_entry_link (entry_id, oeuvre_id, created_by, proposed_by, validated_at)
    select current_setting('t.tpl')::bigint, min(o."OeuvreID"), current_setting('t.t')::uuid, 'pem', now() from public."Oeuvres" o
    returning journal_entry_link.id into lk;
  perform set_config('t.lk', lk::text, true);
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$ declare tp bigint := current_setting('t.tp')::bigint;
begin
  begin perform public.reminder_set(tp, null, null); assert false, 'Pem set must fail';
  exception when others then assert sqlerrm = 'not_found', 'Pem set: ' || sqlerrm; end;
  begin perform public.reminder_done(tp); assert false, 'Pem tick must fail';
  exception when others then assert sqlerrm = 'not_found', 'Pem tick: ' || sqlerrm; end;
  begin perform public.reminder_add(p_entry => current_setting('t.tpl')::bigint); assert false, 'Pem ⏰ on T''s private line must fail';
  exception when others then assert sqlerrm = 'not_found', 'Pem ⏰: ' || sqlerrm; end;
end $$;
reset role;

-- T ticks it (for the « ✓ Fait » reads below)
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$ declare r jsonb;
begin
  r := public.reminder_done(current_setting('t.tp')::bigint);
  assert r->>'changed' = 'true', 'T ticks: ' || r;
  r := public.reminder_add('T privé ouvert (pr test)');
  perform set_config('t.tp2', r->>'id', true);
  r := public.todo_list('all', 500);
  assert exists (select 1 from jsonb_array_elements(r->'rows') x where x->>'id' = current_setting('t.tp2') and x->>'private' = 'true'),
    'T''s list: own private row with 🔒';
  assert (select count(*) from public.studio_task where id in (current_setting('t.tp')::bigint, current_setting('t.tp2')::bigint)) = 2, 'T reads both';
  assert (select count(*) from jsonb_array_elements(public.todo_done(now() - interval '1 hour', now() + interval '1 hour')->'rows') x
           where x->>'id' = current_setting('t.tp')) = 1, 'T''s « ✓ Fait » has it';
  assert public.todo_done_days(((now() at time zone 'Europe/Paris')::date + 1), 30) ? ((now() at time zone 'Europe/Paris')::date)::text,
    'T''s days: today has a tick';
end $$;
reset role;

-- the link's graph mirror exists (the owner reads it): the reads below are not empty by accident
do $$ begin
  assert (select count(*) from public.tblrelations where source_kind = 'journal' and source_ref = current_setting('t.lk')) = 1, 'mirror row written';
end $$;

-- ── 3. Reads: Pem and O see nothing of T's private reminders; the field task is read as before ──
do $$
declare who text; r jsonb;
begin
  foreach who in array array['t.a', 't.o'] loop
    perform set_config('request.jwt.claims', json_build_object('sub', current_setting(who), 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    assert (select count(*) from public.studio_task where id in (current_setting('t.tp')::bigint, current_setting('t.tp2')::bigint)) = 0,
      who || ' reads no private reminder row';
    assert (select count(*) from public.studio_task where id = current_setting('t.ap')::bigint) = case when who = 't.a' then 1 else 0 end,
      who || ': Pem''s private reminder is his only';
    assert (select count(*) from public.studio_task where id = current_setting('t.field')::bigint) = 1, who || ' still reads a field task';
    r := public.todo_list('all', 500);
    assert not exists (select 1 from jsonb_array_elements(r->'rows') x where x->>'id' in (current_setting('t.tp2'))), who || ': not in À faire';
    assert (r->'counts'->>'open')::int = jsonb_array_length(r->'rows') or jsonb_array_length(r->'rows') = 500, who || ': counts from the same rows';
    r := public.todo_done(now() - interval '1 hour', now() + interval '1 hour');
    assert not exists (select 1 from jsonb_array_elements(r->'rows') x where x->>'id' = current_setting('t.tp')), who || ': not in ✓ Fait';
    assert (select count(*) from public.journal_entry_link where entry_id = current_setting('t.tpl')::bigint) = 0, who || ' reads no link of the private line';
    assert (select count(*) from public.tblrelations where source_kind = 'journal' and source_ref = current_setting('t.lk')) = 0, who || ' reads no graph row of it';
    -- « ✓ Fait » days: today is a day for this reader only if they see a tick today (T's private one does not count)
    assert (public.todo_done_days(((now() at time zone 'Europe/Paris')::date + 1), 30) ? ((now() at time zone 'Europe/Paris')::date)::text)
           = ((public.todo_done(date_trunc('day', now() at time zone 'Europe/Paris') at time zone 'Europe/Paris',
                                (date_trunc('day', now() at time zone 'Europe/Paris') + interval '1 day') at time zone 'Europe/Paris')->>'total')::int > 0),
      who || ': T''s private tick makes no day';
    execute 'reset role';
  end loop;
end $$;

-- ── 4. Lock / unlock with reminders (R3, R4) ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$ declare r jsonb;
begin
  r := public.reminder_add(p_entry => current_setting('t.ts')::bigint);  -- Pem's reminder on T's shared line
  assert r->>'private' = 'false', 'on a shared line: shared (R2): ' || r;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$ declare r jsonb; e bigint; oc int := current_setting('t.oc')::int;
begin
  r := public.set_journal_visibility(current_setting('t.ts')::bigint, true);
  assert r->>'refused' = 'reminder_for_other', 'Pem''s reminder on T''s line: stays shared: ' || r;
  r := public.reminder_add('T pour O (pr test)', p_for_contact => oc, p_private => false);
  r := public.set_journal_visibility((r->>'entry_id')::bigint, true);
  assert r->>'refused' = 'reminder_for_other', 'a reminder for O: stays shared: ' || r;
  r := public.reminder_add('T partagé (pr test)', p_private => false);
  e := (r->>'entry_id')::bigint; perform set_config('t.tsh', r->>'id', true);
  r := public.set_journal_visibility(e, true);
  assert r->>'ok' = 'true', 'T locks a line with its own reminder: ' || r;
  r := public.set_journal_visibility(current_setting('t.tpl')::bigint, false);
  assert r->>'ok' = 'true', 'T unlocks its ticked private reminder: ' || r;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.o'), 'role', 'authenticated')::text, true);
do $$ begin
  assert (select count(*) from public.studio_task where id = current_setting('t.tsh')::bigint) = 0, 'locked again: O reads it no more';
  -- unlocked: O reads the row (the line is T's, still pending for Pem: held lines are read by author + admin only)
  assert (select count(*) from public.studio_task where id = current_setting('t.tp')::bigint)
         = (select count(*) from public.journal_entry where id = current_setting('t.tpl')::bigint), 'O reads the reminder iff it reads the line';
end $$;
reset role;

-- visitor
set local role anon;
do $$ begin
  begin
    perform count(*) from public.studio_task;
    assert false, 'anon select must fail';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

select 'private_reminders test: all passed';
rollback;
