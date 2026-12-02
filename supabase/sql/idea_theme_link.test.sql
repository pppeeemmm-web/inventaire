-- Test for idea_theme_link.sql — the throwaway Docker copy only, NEVER live.
-- Run from the repository root, in one transaction that rolls back (the copy keeps its state). The copy's functions
-- belong to supabase_admin (restore gap, RUNBOOK): run as supabase_admin there.
-- Since rating.sql (step 4, 02/12) a proposal is decided by idea_theme_rate (0 = refuse); apply both files first:
--   (echo 'begin;'; for f in idea_theme_link rating; do tr -d '\r' < supabase/sql/$f.sql | sed '/^begin;$/d;/^commit;$/d'; done; tr -d '\r' < supabase/sql/idea_theme_link.test.sql; echo 'rollback;') \
--     | MSYS_NO_PATHCONV=1 docker exec -i supabase_db_stress psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -qtA
-- Accounts: Pem (admin), the team member, the outsider (signed in, not team); plus a visitor (anon).
-- Prints « idea_theme_link: all pass » or stops at the first failed check. Test names = the scope sheet's (T1–T9).

create temp table t_ids (k text primary key, v text);
grant select, insert on t_ids to authenticated, anon;

create or replace function pg_temp.who(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select v from t_ids where k = 'u_' || p), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.nobody() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '', true);
end $$;
create or replace function pg_temp.id(p text) returns text language sql as $$ select v from t_ids where k = p $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL %', what; end if;
end $$;
-- The doors' answers, or the refusal's message. « refuse » = the owner's rating 0 (idea_theme_rate, rating.sql).
create or replace function pg_temp.door(p_concept text, p_theme text, p_on boolean) returns text language plpgsql as $$
begin
  return (public.idea_theme_link(p_concept::uuid, p_theme::integer, p_on))->>'changed';
exception when others then
  return 'ERR ' || sqlerrm;
end $$;
create or replace function pg_temp.refuse(p_concept text, p_theme text) returns text language plpgsql as $$
begin
  return (public.idea_theme_rate(p_concept::uuid, p_theme::integer, 0::smallint))->>'changed';
exception when others then
  return 'ERR ' || sqlerrm;
end $$;
create or replace function pg_temp.pair(p_concept text, p_theme text) returns public.tblrelations language sql as $$
  select r.* from public.tblrelations r
   where r.relation_type = 'idea_theme'
     and r.source_uid = (select node_id from public.nodes where node_type = 'concept' and source_pk = p_concept)
     and r.target_uid = (select node_id from public.nodes where node_type = 'theme' and source_pk = p_theme)
$$;
grant execute on function pg_temp.who(text), pg_temp.nobody(), pg_temp.id(text), pg_temp.check(boolean, text),
  pg_temp.door(text, text, boolean), pg_temp.refuse(text, text), pg_temp.pair(text, text) to authenticated, anon;

-- ── Fixtures (as the owner) ──────────────────────────────────────────────────────────────────────────────────────
do $$
declare v uuid; th int;
begin
  perform pg_temp.nobody();
  insert into t_ids select 'u_pem', auth_user_id::text from public."Contact" where is_admin and auth_user_id is not null limit 1;
  insert into t_ids select 'u_team', auth_user_id::text from public."Contact"
   where is_team_member and not coalesce(is_admin, false) and auth_user_id is not null limit 1;
  insert into t_ids select 'u_out', auth_user_id::text from public."Contact"
   where not coalesce(is_team_member, false) and auth_user_id is not null limit 1;
  perform pg_temp.check((select count(*) from t_ids) = 3, 'fixtures: three accounts on the copy');

  -- A: an idea shown to the team (no author: an old idea). H: a team member's idea not yet shown (author = someone
  -- else on the team, no accepted moment). L: a Laboratoire idea.
  insert into public.concept (titre, maturity) values ('Sélections test', 'graine') returning id into v;
  insert into t_ids values ('i_a', v);
  insert into public.concept (titre, maturity, created_by) values ('Idée cachée test', 'graine', gen_random_uuid()) returning id into v;
  insert into t_ids values ('i_h', v);
  insert into public.concept (titre, maturity, lab_role) values ('Champ test', 'graine', 'champ') returning id into v;
  insert into t_ids values ('i_l', v);
  -- C: a plain child of the Laboratoire idea (no role of its own). O: the team member's own idea.
  insert into public.concept (titre, maturity, parent_id) values ('Enfant de labo test', 'graine', pg_temp.id('i_l')::uuid) returning id into v;
  insert into t_ids values ('i_c', v);
  insert into public.concept (titre, maturity, created_by) values ('Idée de l''équipe test', 'graine', pg_temp.id('u_team')::uuid) returning id into v;
  insert into t_ids values ('i_o', v);
  insert into public.theme (name) values ('000001 ἄλφα test') returning id into th;
  insert into t_ids values ('t_x', th);
  insert into public.theme (name) values ('Thème Y test') returning id into th;
  insert into t_ids values ('t_y', th);
  insert into public.theme (name) values ('Thème Z test') returning id into th;
  insert into t_ids values ('t_z', th);
  insert into t_ids select 'w', min("OeuvreID")::text from public."Oeuvres";
end $$;

-- T1: Pem links A → X: changed; again: unchanged; one fact row, made by Pem, one history line.
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_x'), true) = 'true', 'T1 link changes');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_x'), true) = 'false', 'T1 link again: changed false');
  perform pg_temp.check((select count(*) from public.edge_fact where relation_type = 'idea_theme' and source_pk = pg_temp.id('i_a')
                          and target_pk = pg_temp.id('t_x') and target_label = '000001 ἄλφα test') = 1, 'T1 one fact in edge_fact, named');
end $$;
reset role;
select pg_temp.nobody();
do $$ begin
  perform pg_temp.check((select count(*) from public.tblrelations r join public.nodes n on n.node_id = r.source_uid
                          where n.source_pk = pg_temp.id('i_a') and r.relation_type = 'idea_theme'
                            and r.source_kind = 'idea' and r.made_by = 'pem' and r.state = 'fact'
                            and r.created_by = pg_temp.id('u_pem')::uuid and r.source_id is null) = 1, 'T1 row shape');
  perform pg_temp.check((select count(*) from public.concept_change where concept_id = pg_temp.id('i_a')::uuid and what = 'theme'
                          and to_value = '000001 ἄλφα test' and from_value is null) = 1, 'T1 one history line');
end $$;

-- T2: no idea row by hand — the team's write rule refuses the kind, the check refuses a disguised row.
select pg_temp.who('team');
set local role authenticated;
do $$
declare v_ok boolean := false;
begin
  begin
    insert into public.tblrelations (source_uid, target_uid, relation_type, source_kind, made_by)
    select (select node_id from public.nodes where node_type = 'concept' and source_pk = pg_temp.id('i_a')),
           (select node_id from public.nodes where node_type = 'theme' and source_pk = pg_temp.id('t_y')), 'idea_theme', 'idea', 'team';
  exception when insufficient_privilege then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'T2 team hand insert of an idea row refused');
  v_ok := false;
  begin
    insert into public.tblrelations (source_uid, target_uid, relation_type)
    select (select node_id from public.nodes where node_type = 'concept' and source_pk = pg_temp.id('i_a')),
           (select node_id from public.nodes where node_type = 'theme' and source_pk = pg_temp.id('t_y')), 'idea_theme';
  exception when check_violation then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'T2 idea_theme without the kind refused');
  -- The team cannot delete or re-type Pem's row by hand either (nothing touched).
  delete from public.tblrelations where relation_type = 'idea_theme';
  update public.tblrelations set strength = 1 where relation_type = 'idea_theme';
end $$;
reset role;
select pg_temp.nobody();
do $$
declare v_ok boolean := false;
begin
  perform pg_temp.check((select count(*) from public.tblrelations where relation_type = 'idea_theme' and strength is distinct from 1) = 1, 'T2 hand delete / update touched nothing');
  begin
    insert into public.tblrelations (source_uid, target_uid, relation_type, source_kind, made_by, source_id)
    select (select node_id from public.nodes where node_type = 'concept' and source_pk = pg_temp.id('i_a')),
           (select node_id from public.nodes where node_type = 'theme' and source_pk = pg_temp.id('t_y')), 'idea_theme', 'idea', 'pem',
           pg_temp.id('w')::int;
  exception when check_violation then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'T2 idea row with a work id refused (owner too)');
end $$;

-- T3: the hidden idea H. Pem links it; the team member sees neither the row nor its edge_fact line, and the door says
-- not_found to them; Pem sees it.
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_h'), pg_temp.id('t_x'), true) = 'true', 'T3 Pem links the hidden idea');
  perform pg_temp.check((select count(*) from public.edge_fact where relation_type = 'idea_theme' and source_pk = pg_temp.id('i_h')) = 1, 'T3 Pem reads it');
end $$;
reset role;
select pg_temp.who('team');
set local role authenticated;
do $$ begin
  perform pg_temp.check((select count(*) from public.tblrelations where relation_type = 'idea_theme') = 1, 'T3 team sees only the shown idea''s row');
  perform pg_temp.check((select count(*) from public.edge_fact where relation_type = 'idea_theme' and target_pk = pg_temp.id('t_x')) = 1, 'T3 team: theme X lists one idea');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_h'), pg_temp.id('t_y'), true) like 'ERR not_found%', 'T3 team door on the hidden idea: not_found');
  perform pg_temp.check((select count(*) from public.concept_change where concept_id = pg_temp.id('i_h')::uuid) = 0, 'T3 team reads no history of the hidden idea');
  perform pg_temp.check((select count(*) from public.concept_change where concept_id = pg_temp.id('i_a')::uuid) >= 1, 'T3 team reads the shown idea''s history');
end $$;
reset role;
-- The hidden idea's author reads its row (author = the team member here).
select pg_temp.nobody();
update public.concept set created_by = pg_temp.id('u_team')::uuid where id = pg_temp.id('i_h')::uuid;
select pg_temp.who('team');
set local role authenticated;
do $$ begin
  perform pg_temp.check((select count(*) from public.tblrelations where relation_type = 'idea_theme') = 2, 'T3 the author reads their idea''s row');
end $$;
reset role;
select pg_temp.nobody();
update public.concept set created_by = gen_random_uuid() where id = pg_temp.id('i_h')::uuid;

-- T4 (Pem 02/12): on Pem's idea A the team proposes (no history line), withdraws its own proposal, cannot remove Pem's
-- fact; on its own idea O it links and unlinks (history lines). An unknown theme is not_found.
select pg_temp.who('team');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_y'), true) = 'true', 'T4 team proposes on Pem''s idea');
  perform pg_temp.check((pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_y'))).state = 'proposed'
                        and (pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_y'))).made_by = 'team', 'T4 a proposal, made by the team');
  perform pg_temp.check((select count(*) from public.edge_fact where relation_type = 'idea_theme' and source_pk = pg_temp.id('i_a')) = 1, 'T4 a proposal is no fact');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_y'), true) = 'false', 'T4 propose again: changed false');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_x'), false) like 'ERR not_allowed%', 'T4 team cannot remove Pem''s fact');
  perform pg_temp.check(pg_temp.refuse(pg_temp.id('i_a'), pg_temp.id('t_y')) like 'ERR not_allowed%', 'T4 team cannot decide a proposal on Pem''s idea');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_y'), false) = 'true', 'T4 team withdraws its proposal');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_y'), false) = 'false', 'T4 withdraw again: changed false');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_o'), pg_temp.id('t_y'), true) = 'true', 'T4 team links its own idea');
  perform pg_temp.check((pg_temp.pair(pg_temp.id('i_o'), pg_temp.id('t_y'))).state = 'fact'
                        and (pg_temp.pair(pg_temp.id('i_o'), pg_temp.id('t_y'))).made_by = 'team', 'T4 own idea: a fact made by the team');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_o'), pg_temp.id('t_y'), false) = 'true', 'T4 team unlinks its own idea');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), '2000000000', true) like 'ERR not_found%', 'T4 unknown theme: not_found');
end $$;
do $$
declare v_ok boolean := false;
begin
  begin
    perform public._idea_theme_ends(pg_temp.id('i_o')::uuid, pg_temp.id('t_y')::integer);
  exception when insufficient_privilege then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'T4 the helper is not callable from outside');
end $$;
reset role;
select pg_temp.nobody();
do $$ begin
  perform pg_temp.check((select count(*) from public.concept_change where concept_id = pg_temp.id('i_a')::uuid and what = 'theme') = 1, 'T4 history of A: Pem''s link only');
  perform pg_temp.check((select count(*) from public.concept_change where concept_id = pg_temp.id('i_o')::uuid and what = 'theme'
                          and changed_by = pg_temp.id('u_team')::uuid) = 2, 'T4 history of O: link, unlink');
  perform pg_temp.check((select count(*) from public.concept_change where concept_id = pg_temp.id('i_o')::uuid and what = 'theme'
                          and from_value = 'Thème Y test' and to_value is null) = 1, 'T4 unlink line');
end $$;
select pg_temp.who('out');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_y'), true) like 'ERR not_allowed%', 'T4 outsider: not_allowed');
  perform pg_temp.check((select count(*) from public.tblrelations where relation_type = 'idea_theme') = 0, 'T4 outsider reads no idea row');
end $$;
reset role;
select pg_temp.nobody();
set local role anon;
do $$
declare v_ok boolean := false;
begin
  begin
    perform public.idea_theme_link(pg_temp.id('i_a')::uuid, pg_temp.id('t_y')::integer, true);
  exception when insufficient_privilege then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'T4 visitor cannot call the door');
  -- The visitor holds no right on tblrelations at all (anon_read_lockdown.sql): refused, or nothing.
  v_ok := false;
  begin
    v_ok := (select count(*) from public.edge_fact where relation_type = 'idea_theme') = 0;
  exception when insufficient_privilege then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'T4 visitor reads no idea row');
end $$;
reset role;

-- T9: a Laboratoire idea is the admin's.
select pg_temp.who('team');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_l'), pg_temp.id('t_x'), true) like 'ERR lab_admin_only%', 'T9 team on a Laboratoire idea: lab_admin_only');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_c'), pg_temp.id('t_x'), true) like 'ERR lab_admin_only%', 'T9 team on a Laboratoire child: lab_admin_only');
end $$;
reset role;
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_l'), pg_temp.id('t_x'), true) = 'true', 'T9 Pem links a Laboratoire idea');
end $$;
reset role;
select pg_temp.nobody();

-- T11: Pem decides the team's proposals — refused stays refused (never proposed again), accepted becomes his fact.
select pg_temp.who('team');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_y'), true) = 'true', 'T11 team proposes Y');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_z'), true) = 'true', 'T11 team proposes Z');
end $$;
reset role;
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.refuse(pg_temp.id('i_a'), pg_temp.id('t_y')) = 'true', 'T11 Pem refuses Y');
  perform pg_temp.check(pg_temp.refuse(pg_temp.id('i_a'), pg_temp.id('t_y')) = 'false', 'T11 refuse again: changed false');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_z'), true) = 'true', 'T11 Pem accepts Z');
end $$;
reset role;
select pg_temp.who('team');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_y'), true) = 'false', 'T11 a refused pair is not proposed again');
end $$;
reset role;
select pg_temp.nobody();
do $$ begin
  perform pg_temp.check((pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_y'))).state = 'refused', 'T11 the refusal is kept');
  perform pg_temp.check((pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_z'))).state = 'fact'
                        and (pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_z'))).made_by = 'pem'
                        and (pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_z'))).created_by = pg_temp.id('u_pem')::uuid, 'T11 accepted: Pem''s fact');
  perform pg_temp.check((select count(*) from public.concept_change where concept_id = pg_temp.id('i_a')::uuid and what = 'theme'
                          and to_value = 'Thème Z test') = 1, 'T11 accepted: a history line');
end $$;

-- T10: Pem's unlink of a refused pair changes nothing and keeps the refusal; his link turns it into his fact.
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_y'), false) = 'false', 'T10 unlink of a refused proposal: nothing changed');
  perform pg_temp.check((pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_y'))).state = 'refused', 'T10 the refusal is kept');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_y'), true) = 'true', 'T10 link turns it into a fact');
  perform pg_temp.check((pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_y'))).made_by = 'pem', 'T10 the fact is Pem''s');
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_a'), pg_temp.id('t_y'), false) = 'true', 'T10 unlink the fact');
end $$;
reset role;
select pg_temp.nobody();

-- T6: a Journal link to the same idea still mirrors, next to the idea's theme row.
do $$
declare e bigint;
begin
  select min(id) into e from public.journal_entry;
  insert into public.journal_entry_link (entry_id, concept_id, proposed_by, validated_at) values (e, pg_temp.id('i_a')::uuid, 'pem', now());
  perform pg_temp.check((select count(*) from public.tblrelations r join public.nodes n on n.node_id = r.target_uid
                          where r.source_kind = 'journal' and n.node_type = 'concept' and n.source_pk = pg_temp.id('i_a')) = 1, 'T6 Journal mirror still written');
end $$;

-- T7: a work put in theme X and taken out again leaves the idea's row.
do $$ begin
  insert into public.oeuvre_theme (oeuvre_id, theme_id) values (pg_temp.id('w')::int, pg_temp.id('t_x')::int) on conflict do nothing;
  delete from public.oeuvre_theme where oeuvre_id = pg_temp.id('w')::int and theme_id = pg_temp.id('t_x')::int;
  -- A → X, H → X, L → X, A → Z.
  perform pg_temp.check((select count(*) from public.tblrelations where relation_type = 'idea_theme') = 4, 'T7 idea rows untouched by work themes');
end $$;

-- T8: the team's other hand writes still work (a work ↔ work row).
select pg_temp.who('team');
set local role authenticated;
do $$ begin
  insert into public.tblrelations (source_id, target_id, source_uid, target_uid, relation_type)
  select a."OeuvreID", b."OeuvreID", public.graph_node_id('oeuvre', a."OeuvreID"::text), public.graph_node_id('oeuvre', b."OeuvreID"::text), 'proximity'
    from (select "OeuvreID" from public."Oeuvres" order by "OeuvreID" limit 1) a,
         (select "OeuvreID" from public."Oeuvres" order by "OeuvreID" offset 1 limit 1) b
  on conflict do nothing;
end $$;
reset role;
select pg_temp.nobody();

-- T5: deleting the theme or the idea takes their rows away (node cascade).
do $$ begin
  delete from public.theme where id = pg_temp.id('t_x')::int;
  perform pg_temp.check((select count(*) from public.tblrelations where relation_type = 'idea_theme') = 1, 'T5 theme deleted: its idea rows gone (A → Z left)');
end $$;
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.door(pg_temp.id('i_h'), pg_temp.id('t_y'), true) = 'true', 'T5 link the hidden idea H → Y');
end $$;
reset role;
select pg_temp.nobody();
-- H has no Journal link (a Journal link is never deleted: journal_entry_link_guard).
do $$ begin
  delete from public.concept where id = pg_temp.id('i_h')::uuid;
  perform pg_temp.check((select count(*) from public.tblrelations where relation_type = 'idea_theme') = 1, 'T5 idea deleted: its rows gone (A → Z left)');
end $$;

select 'idea_theme_link: all pass';
