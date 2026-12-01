-- Test for journal_graph.sql (PLAN step 3) — the throwaway Docker copy only, NEVER live.
-- Run from the repository root, in one transaction that rolls back (the copy keeps its state). The copy's functions
-- belong to supabase_admin (restore gap, RUNBOOK), live's to postgres: run as supabase_admin here.
--   (echo 'begin;'; sed '/^begin;$/d;/^commit;$/d' supabase/sql/journal_graph.sql; cat supabase/sql/journal_graph.test.sql; echo 'rollback;') \
--     | MSYS_NO_PATHCONV=1 docker exec -i supabase_db_stress psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -qtA
-- Three accounts: Pem (admin), the team member, the outsider (signed in, not team); plus a visitor (anon).
-- Prints « journal_graph: all pass » or stops at the first failed check. Test names = the scope sheet's.

create temp table t_ids (k text primary key, v text);
grant select, insert on t_ids to authenticated, anon;

create or replace function pg_temp.who(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select v from t_ids where k = 'u_' || p), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p text) returns text language sql as $$ select v from t_ids where k = p $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL %', what; end if;
end $$;
grant execute on function pg_temp.who(text), pg_temp.id(text), pg_temp.check(boolean, text) to authenticated, anon;

-- ── Fixtures (as the owner) ──────────────────────────────────────────────────────────────────────────────────────
do $$
declare c int; w int; d uuid;
begin
  insert into t_ids select 'u_pem', auth_user_id::text from public."Contact" where is_admin and auth_user_id is not null limit 1;
  insert into t_ids select 'u_team', auth_user_id::text from public."Contact"
   where is_team_member and not coalesce(is_admin, false) and auth_user_id is not null limit 1;
  insert into t_ids select 'u_out', auth_user_id::text from public."Contact"
   where not coalesce(is_team_member, false) and auth_user_id is not null limit 1;
  perform pg_temp.check((select count(*) from t_ids) = 3, 'fixtures: three accounts on the copy');

  insert into public."Contact" ("Prénom", "Nom", other_names) values ('James', 'Turrellz', '{J Turellz}') returning "ContactID" into c;
  insert into t_ids values ('c_turrell', c);
  insert into public."Contact" ("Prénom", "Nom", other_names) values ('Mark', 'Rothkoz', '{Rothkoz}') returning "ContactID" into c;
  insert into t_ids values ('c_rothko', c);
  insert into public."Contact" ("Prénom", "Nom") values ('Jim', 'Turrellz') returning "ContactID" into c;
  insert into t_ids values ('c_dup', c);
  insert into public."Contact" ("Prénom", "Nom", other_names) values ('Ann', 'Partagez', '{Sharedz}'), ('Bob', 'Partagez', '{Sharedz}');
  insert into public."Contact" ("Prénom", "Nom", is_private) values ('Marc', 'Privatez', true) returning "ContactID" into c;
  insert into t_ids values ('c_priv', c);
  select min("OeuvreID") into w from public."Oeuvres";
  insert into t_ids values ('w', w);
  insert into public.document (kind, name, private_by) values ('other', 'Lettre privée de Pem', pg_temp.id('u_pem')::uuid) returning id into d;
  insert into t_ids values ('d_priv', d);
  update public.journal_entry set ai_names_at = now() where ai_names_at is null;
end $$;

-- D1 / D2: a paper is a node, born « skipped »; the entity view names it.
do $$ begin
  perform pg_temp.check((select embedding_status from public.nodes where node_type = 'document' and source_pk = pg_temp.id('d_priv')) = 'skipped', 'D1 paper node skipped');
  perform pg_temp.check((select count(*) from public.document) = (select count(*) from public.nodes where node_type = 'document'), 'D1 every paper is a node');
  perform pg_temp.check((select display_label from public.entity where node_type = 'document' and source_pk = pg_temp.id('d_priv')) = 'Lettre privée de Pem', 'D2 entity names the paper (owner)');
end $$;

-- ── Lines and links, each written as its author ─────────────────────────────────────────────────────────────────
select pg_temp.who('pem');
set local role authenticated;
with x as (insert into public.journal_entry (kind, body)
  values ('note', 'Ce lavis me fait penser à J Turellz et à Rothkoz, et à Sharedz.') returning id) insert into t_ids select 'e_pem', id::text from x;
with x as (insert into public.journal_entry (kind, body)
  values ('note', 'Deuxième note, sur la lumière.') returning id) insert into t_ids select 'e_pem2', id::text from x;
with x as (insert into public.journal_entry (kind, body)
  values ('note', 'Une ligne que Pem cachera.') returning id) insert into t_ids select 'e_hidden', id::text from x;
-- M1 Pem links a line to a person (ticked by his own hand).
with x as (insert into public.journal_entry_link (entry_id, contact_id, proposed_by, validated_at)
  values (pg_temp.id('e_pem')::bigint, pg_temp.id('c_turrell')::int, 'pem', now()) returning id) insert into t_ids select 'l_pem_turrell', id::text from x;
with x as (insert into public.journal_entry_link (entry_id, document_id, proposed_by, validated_at)
  values (pg_temp.id('e_pem')::bigint, pg_temp.id('d_priv')::uuid, 'pem', now()) returning id) insert into t_ids select 'l_pem_doc', id::text from x;
with x as (insert into public.journal_entry_link (entry_id, contact_id, proposed_by, validated_at)
  values (pg_temp.id('e_pem2')::bigint, pg_temp.id('c_priv')::int, 'pem', now()) returning id) insert into t_ids select 'l_pem_priv', id::text from x;
with x as (insert into public.journal_entry_link (entry_id, contact_id, proposed_by, validated_at)
  values (pg_temp.id('e_pem2')::bigint, pg_temp.id('c_dup')::int, 'pem', now()) returning id) insert into t_ids select 'l_dup', id::text from x;
with x as (insert into public.journal_entry_link (entry_id, oeuvre_id, proposed_by, validated_at)
  values (pg_temp.id('e_hidden')::bigint, pg_temp.id('w')::int, 'pem', now()) returning id) insert into t_ids select 'l_hidden', id::text from x;
-- M9 two identical note → note links.
with x as (insert into public.journal_entry_link (entry_id, target_entry_id, relation, proposed_by, validated_at)
  values (pg_temp.id('e_pem2')::bigint, pg_temp.id('e_pem')::bigint, 'suite', 'pem', now()) returning id) insert into t_ids select 'l_twin1', id::text from x;
with x as (insert into public.journal_entry_link (entry_id, target_entry_id, relation, proposed_by, validated_at)
  values (pg_temp.id('e_pem2')::bigint, pg_temp.id('e_pem')::bigint, 'suite', 'pem', now()) returning id) insert into t_ids select 'l_twin2', id::text from x;
select public.set_journal_entry_hidden(pg_temp.id('e_hidden')::bigint, true);
reset role;

select pg_temp.who('team');
set local role authenticated;
with x as (insert into public.journal_entry (kind, body)
  values ('note', 'Note de l''équipe sur l''œuvre.') returning id) insert into t_ids select 'e_team', id::text from x;
with x as (insert into public.journal_entry (kind, body)
  values ('note', 'Note privée du membre.') returning id) insert into t_ids select 'e_team_priv', id::text from x;
-- A line is born for the team; its author locks it through the door.
select public.set_journal_visibility(pg_temp.id('e_team_priv')::bigint, true);
-- M2 a team member links: a proposal.
with x as (insert into public.journal_entry_link (entry_id, oeuvre_id)
  values (pg_temp.id('e_team')::bigint, pg_temp.id('w')::int) returning id) insert into t_ids select 'l_team_work', id::text from x;
with x as (insert into public.journal_entry_link (entry_id, oeuvre_id)
  values (pg_temp.id('e_team_priv')::bigint, pg_temp.id('w')::int) returning id) insert into t_ids select 'l_teampriv_work', id::text from x;
-- P6 the team line cites the member's private line.
with x as (insert into public.journal_entry_link (entry_id, target_entry_id, relation)
  values (pg_temp.id('e_team')::bigint, pg_temp.id('e_team_priv')::bigint, 'cite') returning id) insert into t_ids select 'l_cite_priv', id::text from x;
reset role;
select set_config('request.jwt.claims', '', true);

-- M3 the name pass (as the PC: the owner): Rothkoz by its variant, Turrellz not again, Sharedz nobody (E2, E3).
select public.journal_propose_name_links(50, false, null, '{}');

do $$
declare r record;
begin
  select * into r from public.tblrelations where source_kind = 'journal' and source_ref = pg_temp.id('l_pem_turrell');
  perform pg_temp.check(r.state = 'fact' and r.made_by = 'pem' and r.relation_type = 'journal_about'
                        and r.source_id is null and r.target_id is null, 'M1 Pem link = fact, no work ids');
  perform pg_temp.check(r.target_uid = public.graph_node_id('contact', pg_temp.id('c_turrell'))
                        and r.source_uid = public.graph_node_id('journal_entry', pg_temp.id('e_pem')), 'M1 ends');
  select * into r from public.tblrelations where source_kind = 'journal' and source_ref = pg_temp.id('l_team_work');
  perform pg_temp.check(r.state = 'proposed' and r.made_by = 'team', 'M2 team link = proposed');
  perform pg_temp.check(exists (select 1 from public.journal_entry_link l join public.tblrelations t on t.source_kind = 'journal' and t.source_ref = l.id::text
                                 where l.entry_id = pg_temp.id('e_pem')::bigint and l.contact_id = pg_temp.id('c_rothko')::int
                                   and l.proposed_by = 'ai' and t.state = 'proposed' and t.made_by = 'pc'), 'M3/E2 name pass proposes Rothkoz by its variant');
  perform pg_temp.check((select count(*) from public.journal_entry_link where entry_id = pg_temp.id('e_pem')::bigint and contact_id = pg_temp.id('c_turrell')::int) = 1, 'M3 no second Turrellz link');
  perform pg_temp.check(not exists (select 1 from public.journal_entry_link l join public."Contact" c on c."ContactID" = l.contact_id
                                     where l.entry_id = pg_temp.id('e_pem')::bigint and c."Nom" = 'Partagez'), 'E3 shared variant proposes nobody');
  -- M9 twins share one connection.
  perform pg_temp.check((select count(*) from public.tblrelations where source_kind = 'journal' and source_ref in (pg_temp.id('l_twin1'), pg_temp.id('l_twin2'))) = 1, 'M9 twins share one row');
end $$;

-- M4 / M5 tick and refuse (as Pem, through the table's admin rule).
select pg_temp.who('pem');
set local role authenticated;
update public.journal_entry_link set validated_at = now() where entry_id = pg_temp.id('e_pem')::bigint and contact_id = pg_temp.id('c_rothko')::int;
update public.journal_entry_link set rejected_at = now(), rejected_by = auth.uid() where id = pg_temp.id('l_team_work')::bigint;
reset role;
do $$ begin
  perform pg_temp.check((select t.state from public.journal_entry_link l join public.tblrelations t on t.source_kind = 'journal' and t.source_ref = l.id::text
                          where l.entry_id = pg_temp.id('e_pem')::bigint and l.contact_id = pg_temp.id('c_rothko')::int) = 'fact', 'M4 tick → fact');
  perform pg_temp.check((select state from public.tblrelations where source_kind = 'journal' and source_ref = pg_temp.id('l_team_work')) = 'refused', 'M5 refuse → refused');
end $$;

-- ── Who reads what ─────────────────────────────────────────────────────────────────────────────────────────────
-- Pem.
select pg_temp.who('pem');
set local role authenticated;
do $$ begin
  perform pg_temp.check(exists (select 1 from public.tblrelations where source_ref = pg_temp.id('l_pem_turrell') and source_kind = 'journal'), 'P Pem reads his link');
  perform pg_temp.check(exists (select 1 from public.tblrelations where source_ref = pg_temp.id('l_pem_doc') and source_kind = 'journal'), 'P2 Pem reads the link to his private paper');
  perform pg_temp.check(exists (select 1 from public.tblrelations where source_ref = pg_temp.id('l_pem_priv') and source_kind = 'journal'), 'P4 Pem reads the link to a private card');
  perform pg_temp.check(not exists (select 1 from public.tblrelations where source_ref = pg_temp.id('l_teampriv_work') and source_kind = 'journal'), 'P1 Pem does not read the member''s private line link');
  perform pg_temp.check(not exists (select 1 from public.tblrelations where source_ref = pg_temp.id('l_cite_priv') and source_kind = 'journal'), 'P6 Pem does not read a citation of a private line');
  perform pg_temp.check(not exists (select 1 from public.tblrelations where source_ref = pg_temp.id('l_hidden') and source_kind = 'journal'), 'P5 a hidden line is no end');
  perform pg_temp.check(not exists (select 1 from public.edge_fact f join public.tblrelations t on t.id = f.edge_id where t.source_kind = 'journal' or t.state <> 'fact'), 'R3 edge_fact: facts only, no Journal rows');
end $$;
reset role;

-- The team member.
select pg_temp.who('team');
set local role authenticated;
do $$
declare n int;
begin
  perform pg_temp.check(exists (select 1 from public.tblrelations where source_ref = pg_temp.id('l_teampriv_work') and source_kind = 'journal'), 'P1 member reads own private line link');
  perform pg_temp.check(exists (select 1 from public.tblrelations where source_ref = pg_temp.id('l_cite_priv') and source_kind = 'journal'), 'P6 member reads own citation');
  perform pg_temp.check(exists (select 1 from public.tblrelations where source_ref = pg_temp.id('l_pem_turrell') and source_kind = 'journal'), 'P member reads Pem''s team line link');
  perform pg_temp.check(not exists (select 1 from public.tblrelations where source_ref = pg_temp.id('l_pem_doc') and source_kind = 'journal'), 'P2 member does not read link to Pem''s private paper');
  perform pg_temp.check(not exists (select 1 from public.tblrelations where source_ref = pg_temp.id('l_pem_priv') and source_kind = 'journal'), 'P4 member does not read link to a private card');
  insert into t_ids select 'team_nonjournal', count(*)::text from public.tblrelations where source_kind is distinct from 'journal';
  -- R2 no Journal row by hand.
  begin
    insert into public.tblrelations (source_uid, target_uid, relation_type, source_kind, source_ref, made_by)
    values (public.graph_node_id('oeuvre', pg_temp.id('w')), public.graph_node_id('contact', pg_temp.id('c_rothko')), 'journal_about', 'journal', '1', 'team');
    raise exception 'FAIL R2 member inserted a Journal row';
  exception when insufficient_privilege then null;
  end;
  update public.tblrelations set state = 'fact' where source_kind = 'journal';
  get diagnostics n = row_count;
  perform pg_temp.check(n = 0, 'R2 member cannot change a Journal row');
  delete from public.tblrelations where source_kind = 'journal';
  get diagnostics n = row_count;
  perform pg_temp.check(n = 0, 'R2 member cannot delete a Journal row');
end $$;
reset role;

-- The outsider (signed in, not team) and the visitor.
select pg_temp.who('out');
set local role authenticated;
do $$ begin
  perform pg_temp.check(not exists (select 1 from public.tblrelations), 'P3 outsider reads no connection');
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
do $$ begin
  begin
    perform 1 from public.tblrelations limit 1;
    raise exception 'FAIL P3 visitor read the connection table';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- R1 the team reads every older connection (owner count = member count).
do $$ begin
  perform pg_temp.check(pg_temp.id('team_nonjournal')::int = (select count(*) from public.tblrelations where source_kind is distinct from 'journal'), 'R1 member reads every non-Journal connection');
end $$;

-- E1 « Autres noms » through the door; unchanged when sent again.
select pg_temp.who('pem');
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.save_contact(jsonb_build_object('id', pg_temp.id('c_rothko'), 'fields', jsonb_build_object('other_names', jsonb_build_array('Rothkoz', 'M. Rothkoz'))));
  perform pg_temp.check(r ? 'card' and not (r ? 'refused'), 'E1 save other_names: ' || r::text);
  perform pg_temp.check((select other_names from public."Contact" where "ContactID" = pg_temp.id('c_rothko')::int) = '{Rothkoz,"M. Rothkoz"}', 'E1 stored');
  r := public.save_contact(jsonb_build_object('id', pg_temp.id('c_rothko'), 'fields', jsonb_build_object('other_names', jsonb_build_array('Rothkoz', 'M. Rothkoz'))));
  perform pg_temp.check(coalesce((r->>'unchanged')::boolean, false), 'E1 same list = unchanged: ' || r::text);
end $$;
-- M6 / E4 merge: the lost card's link follows; names kept.
select public.merge_contacts(pg_temp.id('c_turrell')::int, pg_temp.id('c_dup')::int);
reset role;
do $$ begin
  perform pg_temp.check((select target_uid from public.tblrelations where source_kind = 'journal' and source_ref = pg_temp.id('l_dup'))
                        = public.graph_node_id('contact', pg_temp.id('c_turrell')), 'M6 merged link points at the kept card');
  perform pg_temp.check((select other_names from public."Contact" where "ContactID" = pg_temp.id('c_turrell')::int) @> '{"J Turellz","Jim Turrellz"}', 'E4 kept card keeps its names and the lost one');
  perform pg_temp.check(position('J Turellz' in public.node_search_text(public.graph_node_id('contact', pg_temp.id('c_turrell')))) > 0, 'E6 search text holds the names');
end $$;

-- M8 purge of a line's link; M9 the twin left behind keeps a connection.
do $$ begin
  perform set_config('pem.journal_purge_ids', '{' || pg_temp.id('e_pem2') || '}', true);
  delete from public.journal_entry_link where id = pg_temp.id('l_twin1')::bigint;
  perform pg_temp.check(exists (select 1 from public.tblrelations where source_kind = 'journal' and source_ref = pg_temp.id('l_twin2')), 'M9 twin keeps a row');
  delete from public.journal_entry_link where id = pg_temp.id('l_twin2')::bigint;
  perform pg_temp.check(not exists (select 1 from public.tblrelations where source_kind = 'journal' and source_ref in (pg_temp.id('l_twin1'), pg_temp.id('l_twin2'))), 'M8 purge removes the connection');
  perform set_config('pem.journal_purge_ids', '', true);
end $$;

-- M7 the backfill run again changes nothing; one connection per link (twins aside), counts per kind equal.
select public._graph_journal_link_upsert(l) from public.journal_entry_link l order by l.id;
do $$ begin
  perform pg_temp.check((select count(*) from public.journal_entry_link) = (select count(*) from public.tblrelations where source_kind = 'journal'), 'M7 one row per link');
  perform pg_temp.check(not exists (
    (select 'journal_' || relation, case proposed_by when 'ai' then 'pc' else proposed_by end,
            case when rejected_at is not null then 'refused' when validated_at is not null then 'fact' else 'proposed' end
       from public.journal_entry_link)
    except all
    (select relation_type, made_by, state from public.tblrelations where source_kind = 'journal')), 'M7 counts per relation, maker, state');
end $$;

-- D1 a paper deleted takes its node.
do $$
declare d uuid;
begin
  insert into public.document (kind, name) values ('other', 'Papier jetable') returning id into d;
  perform pg_temp.check(exists (select 1 from public.nodes where node_type = 'document' and source_pk = d::text), 'D1 new paper registered');
  delete from public.document where id = d;
  perform pg_temp.check(not exists (select 1 from public.nodes where node_type = 'document' and source_pk = d::text), 'D1 deleted paper unregistered');
end $$;

-- Pem's case (#83): the line names Turrellz and Rothkoz → both cards hold it in the graph, as a fact.
do $$ begin
  perform pg_temp.check((select count(distinct t.target_uid) from public.tblrelations t
                          where t.source_kind = 'journal' and t.state = 'fact'
                            and t.source_uid = public.graph_node_id('journal_entry', pg_temp.id('e_pem'))
                            and t.target_uid in (public.graph_node_id('contact', pg_temp.id('c_turrell')), public.graph_node_id('contact', pg_temp.id('c_rothko')))) = 2,
                        'Pem''s case: the line is under Turrellz and Rothkoz');
end $$;

select 'journal_graph: all pass';
