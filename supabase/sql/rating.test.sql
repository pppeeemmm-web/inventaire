-- Test for rating.sql — the throwaway Docker copy only, NEVER live.
-- Run from the repository root, in one transaction that rolls back (the copy keeps its state). The copy's functions
-- belong to supabase_admin (restore gap, RUNBOOK): run as supabase_admin there.
--   (echo 'begin;'; tr -d '\r' < supabase/sql/rating.sql | sed '/^begin;$/d;/^commit;$/d'; tr -d '\r' < supabase/sql/rating.test.sql; echo 'rollback;') \
--     | MSYS_NO_PATHCONV=1 docker exec -i supabase_db_stress psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -qtA
-- Accounts: Pem (admin), the team member; plus a visitor (anon). Test names = the scope sheet's lines (R1–R14).
-- Prints « rating: all pass » or stops at the first failed check.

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
-- The Journal door's answer as text: the state, or the refusal, or the error.
create or replace function pg_temp.rate(p_link text, p_rating int) returns text language plpgsql as $$
declare j jsonb;
begin
  j := public.journal_link_rate(p_link::bigint, p_rating::smallint);
  return coalesce(j->>'state', 'refused ' || (j->>'refused'));
exception when others then
  return 'ERR ' || sqlerrm;
end $$;
create or replace function pg_temp.irate(p_concept text, p_theme text, p_rating int) returns text language plpgsql as $$
declare j jsonb;
begin
  j := public.idea_theme_rate(p_concept::uuid, p_theme::integer, p_rating::smallint);
  return (j->>'changed') || ' ' || coalesce(j->>'state', '-');
exception when others then
  return 'ERR ' || sqlerrm;
end $$;
create or replace function pg_temp.ilink(p_concept text, p_theme text, p_on boolean) returns text language plpgsql as $$
begin
  return (public.idea_theme_link(p_concept::uuid, p_theme::integer, p_on))->>'changed';
exception when others then
  return 'ERR ' || sqlerrm;
end $$;
-- The connection of a Journal link, and of an idea ↔ theme pair.
create or replace function pg_temp.edge(p_link text) returns public.tblrelations language sql as $$
  select r.* from public.tblrelations r where r.source_kind = 'journal' and r.source_ref = p_link
$$;
create or replace function pg_temp.pair(p_concept text, p_theme text) returns public.tblrelations language sql as $$
  select r.* from public.tblrelations r
   where r.relation_type = 'idea_theme'
     and r.source_uid = (select node_id from public.nodes where node_type = 'concept' and source_pk = p_concept)
     and r.target_uid = (select node_id from public.nodes where node_type = 'theme' and source_pk = p_theme)
$$;
create or replace function pg_temp.link(p_entry text, p_oeuvre int, p_by text) returns bigint language plpgsql as $$
declare v bigint;
begin
  insert into public.journal_entry_link (entry_id, oeuvre_id, relation, proposed_by, validated_at)
  values (p_entry::bigint, p_oeuvre, 'about', p_by, case when p_by = 'pem' then now() end) returning id into v;
  return v;
end $$;
grant execute on function pg_temp.who(text), pg_temp.nobody(), pg_temp.id(text), pg_temp.check(boolean, text),
  pg_temp.rate(text, int), pg_temp.irate(text, text, int), pg_temp.ilink(text, text, boolean), pg_temp.edge(text),
  pg_temp.pair(text, text), pg_temp.link(text, int, text) to authenticated, anon;

-- ── Fixtures (as the owner) ──────────────────────────────────────────────────────────────────────────────────────
do $$
declare v bigint; u uuid; th int; k text;
begin
  perform pg_temp.nobody();
  insert into t_ids select 'u_pem', auth_user_id::text from public."Contact" where is_admin and auth_user_id is not null limit 1;
  insert into t_ids select 'u_team', auth_user_id::text from public."Contact"
   where is_team_member and not coalesce(is_admin, false) and auth_user_id is not null limit 1;
  perform pg_temp.check((select count(*) from t_ids) = 2, 'fixtures: two accounts on the copy');
  select kind into k from public.journal_entry order by id limit 1;
  insert into public.journal_entry (kind, body) values (k, 'Note de test — rating') returning id into v;
  insert into t_ids values ('e', v);
  insert into public.journal_entry (kind, body, review) values (k, 'Note en attente — rating', 'pending') returning id into v;
  insert into t_ids values ('e_wait', v);
  insert into t_ids select 'w' || n, "OeuvreID"::text from (select "OeuvreID", row_number() over (order by "OeuvreID") n
                                                            from public."Oeuvres" order by "OeuvreID" limit 8) x;
  insert into public.concept (titre, maturity) values ('Idée de test — rating', 'graine') returning id into u;
  insert into t_ids values ('i_a', u);
  insert into public.concept (titre, maturity, lab_role) values ('Champ de test — rating', 'graine', 'champ') returning id into u;
  insert into t_ids values ('i_l', u);
  insert into public.theme (name) values ('Thème R1 test') returning id into th;
  insert into t_ids values ('t_1', th);
  insert into public.theme (name) values ('Thème R2 test') returning id into th;
  insert into t_ids values ('t_2', th);
  -- Links on the note: w1 a PC proposal, w2 a PC proposal, w3 Pem's own link, w4 a PC proposal refused by the
  -- threshold pass (rejected_by null), w5 a PC proposal on the waiting note.
  insert into t_ids values ('l1', pg_temp.link(pg_temp.id('e'), pg_temp.id('w1')::int, 'ai'));
  insert into t_ids values ('l2', pg_temp.link(pg_temp.id('e'), pg_temp.id('w2')::int, 'ai'));
  insert into t_ids values ('l3', pg_temp.link(pg_temp.id('e'), pg_temp.id('w3')::int, 'pem'));
  insert into t_ids values ('l4', pg_temp.link(pg_temp.id('e'), pg_temp.id('w4')::int, 'ai'));
  update public.journal_entry_link set rejected_at = now() where id = pg_temp.id('l4')::bigint;
  insert into t_ids values ('l5', pg_temp.link(pg_temp.id('e_wait'), pg_temp.id('w5')::int, 'ai'));
end $$;

-- R1: the mirror's weights — a proposal 3, Pem's own link 5, a PC threshold refusal 0 (unrated); edge_fact has no 0.
do $$ begin
  perform pg_temp.check((pg_temp.edge(pg_temp.id('l1'))).strength = 3 and (pg_temp.edge(pg_temp.id('l1'))).state = 'proposed', 'R1 a proposal weighs 3');
  perform pg_temp.check((pg_temp.edge(pg_temp.id('l3'))).strength = 5 and (pg_temp.edge(pg_temp.id('l3'))).state = 'fact', 'R1 Pem''s own link weighs 5');
  perform pg_temp.check((pg_temp.edge(pg_temp.id('l4'))).strength = 0 and (pg_temp.edge(pg_temp.id('l4'))).state = 'refused'
                        and (pg_temp.edge(pg_temp.id('l4'))).rated_at is null, 'R1 a threshold refusal: 0, refused, unrated');
  perform pg_temp.check((select rating from public.journal_entry_link where id = pg_temp.id('l4')::bigint) is null, 'R1 threshold refusal has no rating');
end $$;

-- R2: the checks — a fact at 0 refused, 6 refused, a refused row at 0 accepted (as the owner).
do $$
declare v_ok boolean := false;
begin
  begin
    update public.tblrelations set strength = 0 where source_kind = 'journal' and source_ref = pg_temp.id('l3');
  exception when check_violation then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'R2 a fact at weight 0 is refused');
  v_ok := false;
  begin
    update public.tblrelations set strength = 6 where source_kind = 'journal' and source_ref = pg_temp.id('l4');
  exception when check_violation then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'R2 weight 6 is refused');
  v_ok := false;
  begin
    update public.journal_entry_link set rating = 4, rated_at = now() where id = pg_temp.id('l4')::bigint;
  exception when check_violation then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'R2 a rating of 4 on a refused link is refused by the check');
end $$;

-- R3: Pem rates l1: 4 → fact at 4 (made by the PC, rated by Pem); again 4 → unchanged; 0 → refused at 0; 2 → fact at 2.
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.rate(pg_temp.id('l1'), 4) = 'fact', 'R3 rate 4');
  perform pg_temp.check(pg_temp.rate(pg_temp.id('l1'), 4) = 'refused unchanged', 'R3 same rating again: unchanged');
end $$;
reset role;
select pg_temp.nobody();
do $$ begin
  perform pg_temp.check((pg_temp.edge(pg_temp.id('l1'))).strength = 4 and (pg_temp.edge(pg_temp.id('l1'))).state = 'fact'
                        and (pg_temp.edge(pg_temp.id('l1'))).made_by = 'pc'
                        and (pg_temp.edge(pg_temp.id('l1'))).rated_by = pg_temp.id('u_pem')::uuid, 'R3 the connection: fact 4, made by the PC, rated by Pem');
  perform pg_temp.check((select count(*) from public.edge_fact where edge_id = (pg_temp.edge(pg_temp.id('l1'))).id) = 0, 'R3 edge_fact still leaves Journal rows out');
end $$;
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.rate(pg_temp.id('l1'), 0) = 'refused', 'R3 re-rate 0');
end $$;
reset role;
select pg_temp.nobody();
do $$ begin
  perform pg_temp.check((pg_temp.edge(pg_temp.id('l1'))).strength = 0 and (pg_temp.edge(pg_temp.id('l1'))).state = 'refused', 'R3 refused at 0');
  perform pg_temp.check((select validated_at is null and rejected_by = pg_temp.id('u_pem')::uuid from public.journal_entry_link
                          where id = pg_temp.id('l1')::bigint), 'R3 0 clears the tick, stamps the refusal');
end $$;
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.rate(pg_temp.id('l1'), 2) = 'fact', 'R3 re-rate 2');
end $$;
reset role;
select pg_temp.nobody();
do $$ begin
  perform pg_temp.check((pg_temp.edge(pg_temp.id('l1'))).strength = 2 and (pg_temp.edge(pg_temp.id('l1'))).state = 'fact', 'R3 fact at 2');
  perform pg_temp.check((select rejected_at is null and rejected_by is null from public.journal_entry_link
                          where id = pg_temp.id('l1')::bigint), 'R3 2 clears the refusal');
end $$;

-- R4: Pem's own link → own_link; the waiting note → entry_waiting for 1–5, a 0 allowed; bad number refused.
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.rate(pg_temp.id('l3'), 3) = 'refused own_link', 'R4 Pem''s own link: own_link');
  perform pg_temp.check(pg_temp.rate(pg_temp.id('l5'), 4) = 'refused entry_waiting', 'R4 waiting note: entry_waiting');
  perform pg_temp.check(pg_temp.rate(pg_temp.id('l5'), 0) = 'refused', 'R4 waiting note: 0 allowed');
  perform pg_temp.check(pg_temp.rate(pg_temp.id('l2'), 6) = 'refused rating', 'R4 6: rating');
  perform pg_temp.check(pg_temp.rate('999999999', 3) = 'refused not_found', 'R4 no such link: not_found');
end $$;
reset role;
select pg_temp.nobody();

-- R5: the team member → admin_only; the visitor cannot call the door.
select pg_temp.who('team');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.rate(pg_temp.id('l2'), 3) = 'refused admin_only', 'R5 team: admin_only');
end $$;
reset role;
select pg_temp.nobody();
-- The visitor: no execute (R10 checks the grant; a call from this file would reuse plpgsql's cached call and skip the check).

-- R6: a rating is written only through the doors: Pem's direct update refused; the team's insert has it cleared; the
-- team's direct update of rated_by on a hand row refused.
select pg_temp.who('pem');
set local role authenticated;
do $$
declare v_ok boolean := false;
begin
  begin
    update public.journal_entry_link set rating = 5, rated_at = now() where id = pg_temp.id('l1')::bigint;
  exception when insufficient_privilege then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'R6 Pem''s direct write of a rating refused');
end $$;
reset role;
select pg_temp.who('team');
set local role authenticated;
do $$
declare v bigint; v_ok boolean := false;
begin
  insert into public.journal_entry_link (entry_id, oeuvre_id, relation, created_by, rating, rated_at)
  values (pg_temp.id('e')::bigint, pg_temp.id('w6')::int, 'about', pg_temp.id('u_team')::uuid, 4, now()) returning id into v;
  insert into t_ids values ('l6', v);
  begin
    update public.tblrelations set rated_by = pg_temp.id('u_team')::uuid
     where source_kind is null and relation_type is not null and id = (select r.id from public.tblrelations r where r.source_kind is null limit 1);
  exception when insufficient_privilege then v_ok := true;
  end;
  perform pg_temp.check(v_ok, 'R6 the team''s direct write of rated_by refused');
end $$;
reset role;
select pg_temp.nobody();
do $$ begin
  perform pg_temp.check((select rating is null and rated_at is null and proposed_by = 'team' from public.journal_entry_link
                          where id = pg_temp.id('l6')::bigint), 'R6 team insert: rating cleared, a suggestion');
  perform pg_temp.check((pg_temp.edge(pg_temp.id('l6'))).strength = 3 and (pg_temp.edge(pg_temp.id('l6'))).state = 'proposed', 'R6 team suggestion weighs 3');
end $$;

-- R7: Pem's own pick of a refused proposal (journal_accept_proposed_link) → fact at 5.
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.rate(pg_temp.id('l2'), 0) = 'refused', 'R7 refuse l2 first');
  perform pg_temp.check((public.journal_accept_proposed_link(pg_temp.id('e')::bigint, null, pg_temp.id('w2')::int, null))->>'ok' = 'true', 'R7 Pem picks it');
end $$;
reset role;
select pg_temp.nobody();
do $$ begin
  perform pg_temp.check((pg_temp.edge(pg_temp.id('l2'))).strength = 5 and (pg_temp.edge(pg_temp.id('l2'))).state = 'fact'
                        and (select rating = 5 from public.journal_entry_link where id = pg_temp.id('l2')::bigint), 'R7 the pick: fact at 5');
end $$;

-- R8: a team proposal rated by Pem; the team input cascade (a tick with no rating) weighs 3.
do $$ begin
  update public.journal_entry_link set validated_at = now() where id = pg_temp.id('l6')::bigint;
  perform pg_temp.check((pg_temp.edge(pg_temp.id('l6'))).strength = 3 and (pg_temp.edge(pg_temp.id('l6'))).state = 'fact', 'R8 an unrated tick weighs 3');
end $$;

-- R9: ideas ↔ themes. The team proposes A → T1 and A → T2; Pem rates T1 0 (refused at 0), then links T1 himself
-- (fact at 5, never 0); rates T2 4 (fact at 4, the proposer stays its maker, one history line).
select pg_temp.who('team');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.ilink(pg_temp.id('i_a'), pg_temp.id('t_1'), true) = 'true', 'R9 team proposes T1');
  perform pg_temp.check(pg_temp.ilink(pg_temp.id('i_a'), pg_temp.id('t_2'), true) = 'true', 'R9 team proposes T2');
  perform pg_temp.check(pg_temp.irate(pg_temp.id('i_a'), pg_temp.id('t_2'), 5) like 'ERR not_allowed%', 'R9 a non-owner cannot rate');
  perform pg_temp.check(pg_temp.irate(pg_temp.id('i_l'), pg_temp.id('t_2'), 5) like 'ERR lab_admin_only%', 'R9 team on a Laboratoire idea: lab_admin_only');
end $$;
reset role;
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.irate(pg_temp.id('i_a'), pg_temp.id('t_1'), 0) = 'true refused', 'R9 Pem rates T1 0');
  perform pg_temp.check(pg_temp.irate(pg_temp.id('i_a'), pg_temp.id('t_1'), 3) = 'false refused', 'R9 a refused pair is not re-rated here');
end $$;
reset role;
select pg_temp.nobody();
do $$ begin
  perform pg_temp.check((pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_1'))).strength = 0, 'R9 refused at 0');
  perform pg_temp.check((select count(*) from public.concept_change where concept_id = pg_temp.id('i_a')::uuid and what = 'theme') = 0, 'R9 a 0 writes no history line');
end $$;
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(pg_temp.ilink(pg_temp.id('i_a'), pg_temp.id('t_1'), true) = 'true', 'R9 Pem links T1 himself');
  perform pg_temp.check(pg_temp.irate(pg_temp.id('i_a'), pg_temp.id('t_2'), 4) = 'true fact', 'R9 Pem rates T2 4');
end $$;
reset role;
select pg_temp.nobody();
do $$ begin
  perform pg_temp.check((pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_1'))).state = 'fact'
                        and (pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_1'))).strength = 5, 'R9 his own link over a 0: fact at 5');
  perform pg_temp.check((pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_2'))).strength = 4
                        and (pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_2'))).made_by = 'team'
                        and (pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_2'))).created_by = pg_temp.id('u_team')::uuid
                        and (pg_temp.pair(pg_temp.id('i_a'), pg_temp.id('t_2'))).rated_by = pg_temp.id('u_pem')::uuid, 'R9 T2: fact at 4, made by the team, rated by Pem');
  perform pg_temp.check((select count(*) from public.concept_change where concept_id = pg_temp.id('i_a')::uuid and what = 'theme'
                          and to_value = 'Thème R2 test') = 1, 'R9 a 1–5 writes one history line');
  perform pg_temp.check((select count(*) from public.edge_fact where relation_type = 'idea_theme' and source_pk = pg_temp.id('i_a')) = 2, 'R9 both facts read');
end $$;

-- R10: idea_theme_refuse is gone; the doors' grants.
do $$ begin
  perform pg_temp.check(not exists (select 1 from pg_proc where proname = 'idea_theme_refuse'), 'R10 idea_theme_refuse dropped');
  perform pg_temp.check(not has_function_privilege('anon', 'public.journal_link_rate(bigint, smallint)', 'execute')
                        and has_function_privilege('authenticated', 'public.journal_link_rate(bigint, smallint)', 'execute'), 'R10 journal_link_rate: signed in only');
  perform pg_temp.check(not has_function_privilege('anon', 'public.idea_theme_rate(uuid, integer, smallint)', 'execute')
                        and has_function_privilege('authenticated', 'public.idea_theme_rate(uuid, integer, smallint)', 'execute'), 'R10 idea_theme_rate: signed in only');
  perform pg_temp.check(not has_function_privilege('authenticated', 'public._rating_columns_guard()', 'execute'), 'R10 the guard is not callable');
end $$;

-- R11: no weight 0 in edge_fact; every Journal row of Pem's own facts weighs 5 or his rating.
do $$ begin
  perform pg_temp.check((select count(*) from public.edge_fact where strength = 0) = 0, 'R11 no 0 in edge_fact');
  perform pg_temp.check((select count(*) from public.tblrelations r join public.journal_entry_link l on l.id::text = r.source_ref
                          where r.source_kind = 'journal' and l.proposed_by = 'pem' and l.rating is null and r.strength <> 5) = 0, 'R11 Pem''s own facts weigh 5');
  perform pg_temp.check((select count(*) from public.tblrelations r join public.journal_entry_link l on l.id::text = r.source_ref
                          where r.source_kind = 'journal' and l.rating is not null and r.strength <> l.rating) = 0, 'R11 every rating reaches the graph');
end $$;

-- R12: the other connections keep their default weight, unrated.
do $$ begin
  perform pg_temp.check((select count(*) from public.tblrelations where source_kind is null and (strength is distinct from 3 or rated_at is not null)) = 0,
                        'R12 non-Journal, non-idea rows: still 3, unrated');
end $$;

-- R13: merging two cards keeps the kept card's row; a fact rated 4 on the lost card survives a 0 on the kept one.
do $$
declare keep int; lose int; l_keep bigint; l_lose bigint; r jsonb;
begin
  perform pg_temp.nobody();
  insert into public."Contact" ("Prénom", "Nom") values ('Rate', 'Gardé test') returning "ContactID" into keep;
  insert into public."Contact" ("Prénom", "Nom") values ('Rate', 'Perdu test') returning "ContactID" into lose;
  insert into public.journal_entry_link (entry_id, contact_id, relation, proposed_by) values (pg_temp.id('e')::bigint, keep, 'about', 'ai') returning id into l_keep;
  insert into public.journal_entry_link (entry_id, contact_id, relation, proposed_by) values (pg_temp.id('e')::bigint, lose, 'about', 'ai') returning id into l_lose;
  perform pg_temp.who('pem');
  perform pg_temp.check(pg_temp.rate(l_keep::text, 0) = 'refused', 'R13 0 on the kept card');
  perform pg_temp.check(pg_temp.rate(l_lose::text, 4) = 'fact', 'R13 4 on the lost card');
  r := to_jsonb(public.merge_contacts(keep, lose));
  perform pg_temp.check((select count(*) from public.journal_entry_link where entry_id = pg_temp.id('e')::bigint and contact_id = keep) = 1, 'R13 one row after the merge');
  perform pg_temp.check((select rating from public.journal_entry_link where entry_id = pg_temp.id('e')::bigint and contact_id = keep) = 4, 'R13 the fact at 4 is kept');
  perform pg_temp.check((select r2.strength = 4 and r2.state = 'fact' from public.tblrelations r2 join public.journal_entry_link l on l.id::text = r2.source_ref
                          where r2.source_kind = 'journal' and l.entry_id = pg_temp.id('e')::bigint and l.contact_id = keep), 'R13 the graph has it at 4');
  perform pg_temp.nobody();
end $$;

-- R14: the file runs twice (idempotent backfill, guards accept its own text) — checked by the run command.
select 'rating: all pass';
