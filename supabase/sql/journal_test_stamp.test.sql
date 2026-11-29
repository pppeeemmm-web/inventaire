-- Tests for journal_test_stamp.sql — throwaway Postgres only (the stress copy), NEVER live. One transaction, rolled back.
-- Run from the main checkout (Git Bash):
--   docker exec -i supabase_db_stress psql -U postgres -d postgres < supabase/sql/journal_test_stamp.test.sql
-- (this file pulls in the SQL itself with \i from /tmp/ts — copy it there first, see the command in the lead's notes)
-- Users of the copy: 13 = admin (Pem), 14 = team member.
\set ON_ERROR_STOP 1
begin;

create or replace function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.as_owner() returns void language plpgsql as $$
begin perform set_config('role', 'postgres', true); end $$;
create or replace function pg_temp.ok(c boolean, what text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;

-- The copy predates the Laboratoire tables: stand-ins with live's foreign keys (set null / cascade), rolled back.
do $$ begin
  if to_regclass('public.lab_fact') is null then
    create table public.lab_fact (id bigserial primary key, journal_entry_id bigint references public.journal_entry(id) on delete set null);
  end if;
  if to_regclass('public.lab_assessment') is null then
    create table public.lab_assessment (id bigserial primary key, journal_entry_id bigint references public.journal_entry(id) on delete set null);
  end if;
  if to_regclass('public.recipe_trial') is null then
    create table public.recipe_trial (id bigserial primary key, entry_id bigint references public.journal_entry(id) on delete cascade);
  end if;
end $$;

\i /tmp/ts/journal_test_stamp.sql

select "auth_user_id" as pem from "Contact" where "ContactID" = 13 \gset
select "auth_user_id" as team from "Contact" where "ContactID" = 14 \gset

-- Fixtures (as owner): a real note R; test note T with a correction C and a voice note; a real note R2 linking to T;
-- a test note L that the Laboratoire points to; a test note D carrying a document; a real note on the same voice note.
insert into voice_note (id, user_id, kind, transcript) values ('00000000-0000-0000-0000-0000000000a1', :'pem', 'memo', 'voix test');
insert into document (id, kind, name, storage_path) values ('00000000-0000-0000-0000-0000000000d1', 'autre', 'scan test', 'vault/test-scan.pdf');
insert into ai_job (kind, target_id, payload, status) values ('scan', '00000000-0000-0000-0000-0000000000d1', '{}'::jsonb, 'done');
insert into journal_entry (kind, body, author_id) values ('note', 'R réel', :'pem') returning id as r \gset
insert into journal_entry (kind, body, author_id, voice_note_id) values ('note', 'T test', :'pem', '00000000-0000-0000-0000-0000000000a1') returning id as t \gset
insert into journal_entry (kind, body, author_id, corrects_id) values ('note', 'C correction de T', :'pem', :t) returning id as c \gset
insert into journal_entry (kind, body, author_id) values ('note', 'R2 réel lié à T', :'pem') returning id as r2 \gset
insert into journal_entry (kind, body, author_id) values ('note', 'L test du labo', :'pem') returning id as l \gset
insert into journal_entry (kind, body, author_id, document_id) values ('note', 'D test avec scan', :'pem', '00000000-0000-0000-0000-0000000000d1') returning id as d \gset
insert into journal_entry_link (entry_id, target_entry_id, relation, created_by) values (:r2, :t, 'cite', :'pem');
insert into journal_entry_label (entry_id, label, created_by) values (:t, 'test', :'pem'), (:l, 'test', :'pem'), (:d, 'test', :'pem'), (:r, 'idea', :'pem');

-- 1. The test check: T, its correction C, L and D are tests; R and R2 are not.
select pg_temp.ok(journal_entry_is_test(:t) and journal_entry_is_test(:c) and journal_entry_is_test(:d), 'T, C (correction of T), D are tests');
select pg_temp.ok(not journal_entry_is_test(:r) and not journal_entry_is_test(:r2), 'R, R2 are not tests');

-- 2. Outside the door nothing is deleted, even a test, even as owner.
do $$ begin
  delete from journal_entry where body = 'T test';
  raise exception 'FAILED: a test entry was deleted outside the door';
exception when sqlstate '42501' then raise notice 'ok: delete outside the door refused';
end $$;

-- 3. A team member stamps and un-stamps (RLS), and cannot purge.
select pg_temp.as_user(:'team');
insert into journal_entry_label (entry_id, label, created_by) values (:r2, 'test', :'team') returning id as lbl \gset
update journal_entry_label set removed_at = now(), removed_by = :'team' where id = :lbl;
select pg_temp.as_owner();
select pg_temp.ok(not journal_entry_is_test(:r2), 'team member stamps then un-stamps R2');
select pg_temp.as_user(:'team');
do $$ begin
  perform journal_purge_tests(true);
  raise exception 'FAILED: a team member reached the door';
exception when sqlstate '42501' then raise notice 'ok: team member refused';
end $$;

-- 4. The door, as Pem, dry run: T, C, D listed; L kept (Laboratoire); nothing deleted.
select pg_temp.as_owner();
insert into lab_fact (journal_entry_id) values (:l);
select pg_temp.as_user(:'pem');
select journal_purge_tests(true) as dry \gset
select pg_temp.ok((:'dry'::jsonb ->> 'count')::int >= 3, 'dry run counts T, C, D');
select pg_temp.ok((:'dry'::jsonb -> 'kept') @> jsonb_build_array(jsonb_build_object('id', :l, 'reason', 'laboratoire')), 'dry run keeps L for the Laboratoire');
select pg_temp.ok((:'dry'::jsonb -> 'kept' -> 0 ->> 'first_line') = 'L test du labo', 'a kept entry carries its first line');
select pg_temp.ok(exists (select 1 from journal_entry where id = :t), 'dry run deleted nothing');

-- 5. The run: T, C, D and what hangs off them go; R, R2 and L stay; the link R2 → T goes; R's label stays.
select journal_purge_tests(false) as run \gset
select pg_temp.as_owner();
select pg_temp.ok(not exists (select 1 from journal_entry where id in (:t, :c, :d)), 'T, C, D deleted');
select pg_temp.ok((select count(*) from journal_entry where id in (:r, :r2, :l)) = 3, 'R, R2, L kept');
select pg_temp.ok(not exists (select 1 from journal_entry_link where target_entry_id = :t), 'link R2 → T deleted');
select pg_temp.ok(exists (select 1 from journal_entry_label where entry_id = :r and label = 'idea'), 'R keeps its label');
select pg_temp.ok(not exists (select 1 from voice_note where id = '00000000-0000-0000-0000-0000000000a1'), 'voice note of T deleted');
select pg_temp.ok(not exists (select 1 from document where id = '00000000-0000-0000-0000-0000000000d1'), 'document of D deleted');
select pg_temp.ok(not exists (select 1 from ai_job where target_id = '00000000-0000-0000-0000-0000000000d1'), 'scan job of D deleted');
select pg_temp.ok((:'run'::jsonb -> 'vault_keys') ? 'vault/test-scan.pdf', 'Vault key returned apart for its own bucket');
select pg_temp.ok(not ((:'run'::jsonb -> 'r2_keys') ? 'vault/test-scan.pdf'), 'works-bucket keys hold no Vault file');
select pg_temp.ok(not exists (select 1 from nodes where node_type = 'journal_entry' and source_pk in (:'t', :'c', :'d')), 'graph nodes deleted');

-- 6. After the door, the rule is back: R cannot be deleted.
do $$ begin
  delete from journal_entry where body = 'R réel';
  raise exception 'FAILED: a real entry was deleted after the door';
exception when sqlstate '42501' then raise notice 'ok: rule back after the door';
end $$;

select 'journal_test_stamp: all checks passed' as result;
rollback;
