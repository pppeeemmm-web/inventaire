-- Test for tab_use.sql — throwaway Postgres only, NEVER live:
--   psql -v ON_ERROR_STOP=1 -f tab_use.test.sql   (from supabase/sql/)
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create or replace function public.is_admin() returns boolean language sql as $$ select coalesce(current_setting('t.admin', true), '0') = '1' $$;
create or replace function public.is_team() returns boolean language sql as $$ select coalesce(current_setting('t.team', true), '0') = '1' $$;
grant usage on schema auth, public to authenticated, anon;
grant execute on function auth.uid(), public.is_admin(), public.is_team() to authenticated, anon;
drop table if exists public.tab_use cascade;
\i tab_use.sql
\i tab_use.sql

do $$
declare n int; ok boolean;
begin
  perform set_config('t.uid', '00000000-0000-0000-0000-00000000000a', false);
  perform set_config('t.team', '1', false); perform set_config('t.admin', '0', false);
  n := public.bump_tab_use('journal'); assert n = 1, 'first bump = 1';
  n := public.bump_tab_use('journal'); assert n = 2, 'second bump = 2';
  n := public.bump_tab_use('inventory'); assert n = 1, 'other tab = 1';
  perform set_config('t.uid', '00000000-0000-0000-0000-00000000000b', false);
  perform set_config('t.team', '0', false); perform set_config('t.admin', '1', false);
  n := public.bump_tab_use('journal'); assert n = 1, 'admin own row = 1';
  assert (select count(*) from public.tab_use) = 3, 'three rows';
  ok := false; begin perform public.bump_tab_use('Journal; drop'); exception when sqlstate '22023' then ok := true; end;
  assert ok, 'bad tab refused';
  ok := false; begin perform public.bump_tab_use(null); exception when sqlstate '22023' then ok := true; end;
  assert ok, 'null tab refused';
  perform set_config('t.admin', '0', false);
  ok := false; begin perform public.bump_tab_use('journal'); exception when sqlstate '42501' then ok := true; end;
  assert ok, 'outsider refused';
  perform set_config('t.uid', '', false); perform set_config('t.team', '1', false);
  ok := false; begin perform public.bump_tab_use('journal'); exception when sqlstate '42501' then ok := true; end;
  assert ok, 'no user refused';
  assert not has_function_privilege('anon', 'public.bump_tab_use(text)', 'execute'), 'anon cannot call';
  assert has_function_privilege('authenticated', 'public.bump_tab_use(text)', 'execute'), 'authenticated can call';
  assert not has_table_privilege('authenticated', 'public.tab_use', 'insert'), 'no insert grant';
  assert not has_table_privilege('authenticated', 'public.tab_use', 'update'), 'no update grant';
  assert not has_table_privilege('authenticated', 'public.tab_use', 'delete'), 'no delete grant';
  assert not has_table_privilege('anon', 'public.tab_use', 'select'), 'anon cannot read';
  assert (select bool_and(day = (now() at time zone 'Europe/Paris')::date) from public.tab_use), 'day is Paris today';
  raise notice 'tab_use door: 16/16 checks passed';
end $$;

-- RLS as the authenticated role: a team member reads nothing, the admin reads every row.
set role authenticated;
select set_config('t.uid', '00000000-0000-0000-0000-00000000000a', false), set_config('t.team', '1', false), set_config('t.admin', '0', false);
do $$ begin assert (select count(*) from public.tab_use) = 0, 'team member reads no rows (own included)'; end $$;
select public.bump_tab_use('journal');
select set_config('t.admin', '1', false);
do $$ begin
  assert (select count(*) from public.tab_use) = 3, 'admin reads all rows';
  assert (select n from public.tab_use where tab = 'journal' and user_id = '00000000-0000-0000-0000-00000000000a') = 3, 'bump through the role';
  raise notice 'tab_use RLS: 3/3 checks passed';
end $$;
reset role;
