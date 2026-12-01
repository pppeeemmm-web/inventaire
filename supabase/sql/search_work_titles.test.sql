-- Test for search_work_titles.sql — the throwaway Docker copy only (it holds the live schema), NEVER live.
-- Run from the repository root, in one transaction that rolls back (the copy keeps its state):
--   (echo 'begin;'; cat supabase/sql/search_work_titles.sql supabase/sql/search_work_titles.test.sql; echo 'rollback;') \
--     | MSYS_NO_PATHCONV=1 docker exec -i supabase_db_stress psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
-- Prints « search_work_titles: all pass » or stops at the first failed check.

-- ── Fixtures (ids far above the copy's) ─────────────────────────────────────────────────────────────────────────
-- Triggers off for the fixtures only (the status trigger recomputes is_public; this test needs one public work).
set local session_replication_role = replica;
insert into public."Oeuvres" ("OeuvreID", "Titre", is_public) values
  (900001, 'Église Saint-Étienne', false),
  (900002, 'Les oiseaux de l''église', false),
  (900003, 'Nuit blanche à l''église', false),
  (900004, 'Œuvre première', false),
  (900005, 'Sœur Cœlestine', false),
  (900006, 'Église supprimée', false),
  (900007, '100% pur_sang', false),
  (900008, '100 purs sangs', false),
  (900009, 'Soleil d’été', false),
  (900010, 'Église publique', true),
  (900011, 'Łódź Žižek Ýñ', false),
  (900012, 'Rock´n roll', false);
update public."Oeuvres" set deleted_at = now() where "OeuvreID" = 900006;
set local session_replication_role = origin;

-- ── 1. A team member: accents, order, words ─────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claims',
  json_build_object('sub', (select auth_user_id from public."Contact" where auth_user_id is not null and is_team_member and not coalesce(is_admin, false) limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  ids int[];
  n int;
begin
  -- « eglise » finds « Église … » titles, a deleted work is never returned, and titles that START with the word come first
  -- (the two « Église … » before « Les oiseaux de l'église »), then A → Z.
  select array_agg("OeuvreID" order by ord) into ids from (select "OeuvreID", row_number() over () as ord from public.search_work_titles('eglise', 20) where "OeuvreID" > 900000) s;
  if ids is distinct from array[900010, 900001, 900002, 900003] then raise exception 'FAIL 1a: eglise gave %', ids; end if;
  if 900006 = any (ids) then raise exception 'FAIL 1a: a deleted work was returned'; end if;

  -- Typed with accents and capitals: the same set.
  select array_agg("OeuvreID") into ids from public.search_work_titles('ÉGLISE', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900010, 900001, 900002, 900003] then raise exception 'FAIL 1b: ÉGLISE gave %', ids; end if;

  -- Two words, any order, anywhere in the title.
  select array_agg("OeuvreID") into ids from public.search_work_titles('eglise oiseaux', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900002] then raise exception 'FAIL 1c: eglise oiseaux gave %', ids; end if;
  select array_agg("OeuvreID") into ids from public.search_work_titles('oiseaux EGLISE', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900002] then raise exception 'FAIL 1c: oiseaux EGLISE gave %', ids; end if;
  -- A word inside a hyphenated title; a typed hyphen splits words.
  select array_agg("OeuvreID") into ids from public.search_work_titles('saint-etienne', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900001] then raise exception 'FAIL 1d: saint-etienne gave %', ids; end if;
  -- Curly and straight apostrophes are the same; « l’eglise » = the words l + eglise.
  select array_agg("OeuvreID") into ids from public.search_work_titles('d''ete', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900009] then raise exception 'FAIL 1e: d''ete gave %', ids; end if;
  select array_agg("OeuvreID") into ids from public.search_work_titles('nuit l’eglise', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900003] then raise exception 'FAIL 1e: nuit l’eglise gave %', ids; end if;
  -- œ / æ: « oeuvre » finds « Œuvre », « soeur coelestine » finds « Sœur Cœlestine ».
  select array_agg("OeuvreID") into ids from public.search_work_titles('oeuvre premiere', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900004] then raise exception 'FAIL 1f: oeuvre premiere gave %', ids; end if;
  select array_agg("OeuvreID") into ids from public.search_work_titles('soeur coelestine', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900005] then raise exception 'FAIL 1f: soeur coelestine gave %', ids; end if;

  -- % and _ are plain characters: « 100% » finds only the title that holds a percent sign, « pur_sang » only the underscore.
  select array_agg("OeuvreID") into ids from public.search_work_titles('100%', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900007] then raise exception 'FAIL 1g: 100%% gave %', ids; end if;
  select array_agg("OeuvreID") into ids from public.search_work_titles('pur_sang', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900007] then raise exception 'FAIL 1g: pur_sang gave %', ids; end if;
  select count(*) into n from public.search_work_titles('%', 20) where "OeuvreID" between 900001 and 900010;
  if n <> 1 then raise exception 'FAIL 1g: a lone %% matched % of the fixtures (want 1: the title with a percent sign)', n; end if;
  select count(*) into n from public.search_work_titles('_', 20) where "OeuvreID" between 900001 and 900010;
  if n <> 1 then raise exception 'FAIL 1g: a lone _ matched % of the fixtures (want 1)', n; end if;
  select count(*) into n from public.search_work_titles('\', 20) where "OeuvreID" > 900000;
  if n <> 0 then raise exception 'FAIL 1g: a backslash matched % works', n; end if;

  -- Empty, blank, punctuation only, null: nothing. A very long query: cut, no error. The limit: clamped to 1..20, default 5.
  if exists (select 1 from public.search_work_titles('', 5)) then raise exception 'FAIL 1h: empty query returned rows'; end if;
  if exists (select 1 from public.search_work_titles('   ', 5)) then raise exception 'FAIL 1h: blank query returned rows'; end if;
  if exists (select 1 from public.search_work_titles('- ''', 5)) then raise exception 'FAIL 1h: punctuation-only query returned rows'; end if;
  if exists (select 1 from public.search_work_titles(null, 5)) then raise exception 'FAIL 1h: null query returned rows'; end if;
  perform 1 from public.search_work_titles(repeat('eglise ', 40), 5);
  select count(*) into n from public.search_work_titles('test', 1000);
  if n > 20 then raise exception 'FAIL 1i: limit 1000 gave % rows', n; end if;
  select count(*) into n from public.search_work_titles('eglise', 0);
  if n <> 1 then raise exception 'FAIL 1i: limit 0 gave % rows (clamped to 1)', n; end if;
  select count(*) into n from public.search_work_titles('test');
  if n > 5 then raise exception 'FAIL 1i: default limit gave % rows', n; end if;
  -- The far end of the fold alphabet (a « to » string one letter short would shift these): ł ó ź, Ž ž, Ý ñ, acute accent as apostrophe.
  select array_agg("OeuvreID") into ids from public.search_work_titles('lodz zizek yn', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900011] then raise exception 'FAIL 1k: lodz zizek yn gave %', ids; end if;
  select array_agg("OeuvreID") into ids from public.search_work_titles('rock''n', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900012] then raise exception 'FAIL 1k: rock''n gave %', ids; end if;
  -- Title shape the picker reads.
  if (select "Titre" from public.search_work_titles('saint-etienne', 1)) is distinct from 'Église Saint-Étienne' then raise exception 'FAIL 1j: the title came back changed'; end if;
end $$;
reset role;

-- ── 2. Security invoker: a signed-in non-team user sees only public works (the ilike read's own rule), not the others ─
select set_config('request.jwt.claims',
  json_build_object('sub', (select auth_user_id from public."Contact" where auth_user_id is not null and not is_team_member limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare ids int[];
begin
  select array_agg("OeuvreID") into ids from public.search_work_titles('eglise', 20) where "OeuvreID" > 900000;
  if ids is distinct from array[900010] then raise exception 'FAIL 2: a non-team user got % (want only the public work 900010)', ids; end if;
end $$;
reset role;

-- ── 3. anon is refused; no execute for public; the helpers stay closed ─────────────────────────────────────────────
set local role anon;
do $$
declare refused boolean := false;
begin
  begin
    perform * from public.search_work_titles('eglise', 5);
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'FAIL 3: anon could run search_work_titles'; end if;
end $$;
reset role;
do $$
begin
  if has_function_privilege('anon', 'public.search_work_titles(text,int)', 'execute') then raise exception 'FAIL 3: anon has execute'; end if;
  if not has_function_privilege('authenticated', 'public.search_work_titles(text,int)', 'execute') then raise exception 'FAIL 3: authenticated has no execute'; end if;
  if (select prosecdef from pg_proc where oid = 'public.search_work_titles(text,int)'::regprocedure) then raise exception 'FAIL 3: the function is security definer'; end if;
  if has_function_privilege('authenticated', 'public._name_fold(text)', 'execute') then raise exception 'FAIL 3: the helpers became executable by authenticated'; end if;
  if (select proconfig from pg_proc where oid = 'public.search_work_titles(text,int)'::regprocedure) is distinct from array['search_path=""'] then
    raise exception 'FAIL 3: search_path is not empty: %', (select proconfig from pg_proc where oid = 'public.search_work_titles(text,int)'::regprocedure);
  end if;
end $$;

select 'search_work_titles: all pass';
