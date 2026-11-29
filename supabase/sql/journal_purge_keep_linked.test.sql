-- Tests for journal_purge_keep_linked.sql — throwaway Postgres only (the stress copy), NEVER live. Rolled back.
-- Copy both SQL files to /tmp/ts in the container first, then (Git Bash, MSYS_NO_PATHCONV=1):
--   docker exec -i supabase_db_stress psql -U postgres -d postgres < supabase/sql/journal_purge_keep_linked.test.sql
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
\i /tmp/ts/journal_purge_keep_linked.sql

select "auth_user_id" as pem from "Contact" where "ContactID" = 13 \gset

-- Fixtures: real R links to test T1 (kept: linked). Test K corrects test T4; real R links to K (K kept: linked,
-- T4 kept: corrected). Test T2 carries a document filed on contact 14 (kept: document_filed). Test T3 carries an
-- unfiled document (deleted with it). Test C corrects T1 (deleted: nothing real links to C).
insert into document (id, kind, name, storage_path, contact_id) values ('00000000-0000-0000-0000-0000000000f1', 'autre', 'filed', 'vault/filed.pdf', 14);
insert into document (id, kind, name, storage_path) values ('00000000-0000-0000-0000-0000000000f2', 'autre', 'loose', 'vault/loose.pdf');
insert into journal_entry (kind, body, author_id) values ('note', 'R réel', :'pem') returning id as r \gset
insert into journal_entry (kind, body, author_id) values ('note', 'T1 test lié', :'pem') returning id as t1 \gset
insert into journal_entry (kind, body, author_id) values ('note', 'T4 test corrigé', :'pem') returning id as t4 \gset
insert into journal_entry (kind, body, author_id, corrects_id) values ('note', 'K correction liée', :'pem', :t4) returning id as k \gset
insert into journal_entry (kind, body, author_id, document_id) values ('note', 'T2 test classé', :'pem', '00000000-0000-0000-0000-0000000000f1') returning id as t2 \gset
insert into journal_entry (kind, body, author_id, document_id) values ('note', 'T3 test seul', :'pem', '00000000-0000-0000-0000-0000000000f2') returning id as t3 \gset
insert into journal_entry (kind, body, author_id, corrects_id) values ('note', 'C correction de T1', :'pem', :t1) returning id as c \gset
insert into journal_entry_link (entry_id, target_entry_id, relation, created_by) values (:r, :t1, 'cite', :'pem'), (:r, :k, 'cite', :'pem');
insert into journal_entry_label (entry_id, label, created_by) values (:t1, 'test', :'pem'), (:t4, 'test', :'pem'), (:t2, 'test', :'pem'), (:t3, 'test', :'pem');

select pg_temp.as_user(:'pem');
select journal_purge_tests(true) as dry \gset
select pg_temp.ok((:'dry'::jsonb -> 'kept') @> jsonb_build_array(jsonb_build_object('id', :t1, 'reason', 'linked')), 'T1 kept: a real note links to it');
select pg_temp.ok((:'dry'::jsonb -> 'kept') @> jsonb_build_array(jsonb_build_object('id', :k, 'reason', 'linked')), 'K kept: linked');
select pg_temp.ok((:'dry'::jsonb -> 'kept') @> jsonb_build_array(jsonb_build_object('id', :t4, 'reason', 'corrected')), 'T4 kept: K corrects it');
select pg_temp.ok((:'dry'::jsonb -> 'kept') @> jsonb_build_array(jsonb_build_object('id', :t2, 'reason', 'document_filed')), 'T2 kept: its document is filed');
select pg_temp.ok(not ((:'dry'::jsonb -> 'kept') @> jsonb_build_array(jsonb_build_object('id', :t3))), 'T3 not kept');

select journal_purge_tests(false) as run \gset
select pg_temp.as_owner();
select pg_temp.ok(not exists (select 1 from journal_entry where id in (:t3, :c)), 'T3 and C deleted');
select pg_temp.ok((select count(*) from journal_entry where id in (:r, :t1, :t4, :k, :t2)) = 5, 'R, T1, T4, K, T2 stay');
select pg_temp.ok((select count(*) from journal_entry_link where entry_id = :r) = 2, 'R keeps both its links');
select pg_temp.ok(exists (select 1 from document where id = '00000000-0000-0000-0000-0000000000f1'), 'filed document stays');
select pg_temp.ok(not exists (select 1 from document where id = '00000000-0000-0000-0000-0000000000f2'), 'loose document deleted');
select pg_temp.ok((:'run'::jsonb -> 'vault_keys') = '["vault/loose.pdf"]'::jsonb, 'only the loose file goes to the Vault recycle');

select 'journal_purge_keep_linked: all checks passed' as result;
rollback;
