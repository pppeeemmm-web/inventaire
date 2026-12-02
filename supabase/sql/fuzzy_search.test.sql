-- Test for fuzzy_search.sql — the throwaway Docker copy only (it holds the live schema), NEVER live.
-- Run from the repository root, in one transaction that rolls back (the copy keeps its state):
--   (echo 'begin;'; cat supabase/sql/fuzzy_search.sql supabase/sql/fuzzy_search.test.sql; echo 'rollback;') \
--     | MSYS_NO_PATHCONV=1 docker exec -i supabase_db_stress psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
-- Prints « fuzzy_search: all pass » or stops at the first failed check.

set local session_replication_role = replica;
insert into public."Oeuvres" ("OeuvreID", "Titre", is_public) values
  (910001, 'Traquandi Gérard', false),
  (910002, 'Église Saint-Étienne', false),
  (910003, 'Les oiseaux de l''église', false),
  (910004, 'Portrait de Gérard Traquandi', false),
  (910005, 'Nuit blanche', false),
  (910006, 'Église publique', true),
  (910007, 'Église supprimée', false),
  (910008, 'Traquandi caché', false);
update public."Oeuvres" set deleted_at = now() where "OeuvreID" = 910007;
set local session_replication_role = origin;

-- ── 1. A team member ─────────────────────────────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', (select auth_user_id from public."Contact" where auth_user_id is not null and is_team_member and not coalesce(is_admin, false) limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  ids int[];
  n int;
begin
  -- the misspelling « tracandi » finds the Traquandi works (and not the unrelated ones)
  select array_agg("OeuvreID" order by "OeuvreID") into ids from public.search_works_fuzzy('tracandi', 20) where "OeuvreID" > 910000;
  if ids is distinct from array[910001, 910004, 910008] then raise exception 'FAIL 1a: tracandi gave %', ids; end if;
  -- a deleted work is never returned
  select array_agg("OeuvreID" order by "OeuvreID") into ids from public.search_works_fuzzy('eglise supprimee', 20) where "OeuvreID" > 910000;
  if 910007 = any (coalesce(ids, '{}')) then raise exception 'FAIL 1b: a deleted work was returned'; end if;
  -- exact first: « traquandi » exact rows are flagged exact and come before similar ones
  select array_agg("OeuvreID" order by ord) into ids from (select "OeuvreID", exact, row_number() over () as ord from public.search_works_fuzzy('traquandi', 20) where "OeuvreID" > 910000) s;
  if ids[3] is distinct from 910004 then raise exception 'FAIL 1c: the title that STARTS with the word is not before the mid-title one: %', ids; end if;
  if exists (select 1 from public.search_works_fuzzy('traquandi', 20) where "OeuvreID" > 910000 and not exact) then raise exception 'FAIL 1c: an exact query gave a non-exact row'; end if;
  -- a misspelling is flagged not exact; an exact word is flagged exact
  if exists (select 1 from public.search_works_fuzzy('tracandi', 20) where "OeuvreID" > 910000 and exact) then raise exception 'FAIL 1d: a misspelling was flagged exact'; end if;
  -- accents and case off, still exact
  select array_agg("OeuvreID" order by "OeuvreID") into ids from public.search_works_fuzzy('EGLISE', 20) where "OeuvreID" > 910000 and exact;
  if ids is distinct from array[910002, 910003, 910006] then raise exception 'FAIL 1e: EGLISE exact gave %', ids; end if;
  -- an unrelated word finds none of the fixtures
  select count(*) into n from public.search_works_fuzzy('zzqxwv', 20) where "OeuvreID" > 910000;
  if n <> 0 then raise exception 'FAIL 1f: nonsense found % rows', n; end if;
  -- blank / null / too short → nothing
  if exists (select 1 from public.search_works_fuzzy('', 5)) then raise exception 'FAIL 1g: empty'; end if;
  if exists (select 1 from public.search_works_fuzzy(null, 5)) then raise exception 'FAIL 1g: null'; end if;
  if exists (select 1 from public.search_works_fuzzy('tr', 5)) then raise exception 'FAIL 1g: two letters'; end if;
  -- % _ \ are plain characters (no pattern, nothing found for a lone one)
  if exists (select 1 from public.search_works_fuzzy('%%%', 5) where "OeuvreID" > 910000) then raise exception 'FAIL 1h: percent matched'; end if;
  perform 1 from public.search_works_fuzzy(repeat('traquandi ', 40), 5);
  select count(*) into n from public.search_works_fuzzy('eglise', 1000);
  if n > 20 then raise exception 'FAIL 1i: limit not capped (%)', n; end if;
  -- the title comes back unchanged
  if (select "Titre" from public.search_works_fuzzy('traquandi gerard', 1)) is distinct from 'Traquandi Gérard' then raise exception 'FAIL 1j: title changed'; end if;
end $$;

-- ── 2. A visitor-level reader sees public works only (the invoker's own rules), nothing more than before ──────────
-- Same rights as a signed-in non-team user: only the public « Église publique » is readable.
reset role;
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare ids int[];
begin
  select array_agg("OeuvreID" order by "OeuvreID") into ids from public.search_works_fuzzy('eglise', 20) where "OeuvreID" > 910000;
  if ids is distinct from array[910006] then raise exception 'FAIL 2a: a non-team reader got % (expected only the public work)', ids; end if;
  select array_agg("OeuvreID") into ids from public.search_works_fuzzy('tracandi', 20) where "OeuvreID" > 910000;
  if ids is not null then raise exception 'FAIL 2b: a non-team reader found private works by misspelling: %', ids; end if;
end $$;

-- ── 3. Anon: refused; grants and function shape ──────────────────────────────────────────────────────────────────
reset role;
set local role anon;
do $$
declare refused boolean := false;
begin
  begin
    perform * from public.search_works_fuzzy('traquandi', 5);
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'FAIL 3a: anon could run search_works_fuzzy'; end if;
end $$;
reset role;
do $$
begin
  if has_function_privilege('anon', 'public.search_works_fuzzy(text,int)', 'execute') then raise exception 'FAIL 3b: anon execute'; end if;
  if not has_function_privilege('authenticated', 'public.search_works_fuzzy(text,int)', 'execute') then raise exception 'FAIL 3c: authenticated no execute'; end if;
  if (select prosecdef from pg_proc where oid = 'public.search_works_fuzzy(text,int)'::regprocedure) then raise exception 'FAIL 3d: security definer'; end if;
  if has_function_privilege('anon', 'public.work_title_fold(text)', 'execute') then raise exception 'FAIL 3e: anon fold execute'; end if;
  if not exists (select 1 from pg_indexes where indexname = 'oeuvres_titre_fold_trgm') then raise exception 'FAIL 3f: index missing'; end if;
end $$;

select 'fuzzy_search: all pass';
