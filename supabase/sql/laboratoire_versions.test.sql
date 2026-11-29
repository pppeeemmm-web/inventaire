-- Test for laboratoire_versions.sql — throwaway Postgres only, NEVER live:
--   psql -v ON_ERROR_STOP=1 -f laboratoire_versions.test.sql   (from supabase/sql/, in an empty scratch database)
-- Builds the live state (laboratoire.sql + laboratoire_network.sql) on stubs, with a recipe saved before versions.
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create or replace function public.is_admin() returns boolean language sql as $$ select current_setting('t.admin', true) = '1' $$;
create or replace function public.is_team() returns boolean language sql as $$ select true $$;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create table public.concept (id uuid primary key default gen_random_uuid(), titre text, parent_id uuid references public.concept(id),
  updated_at timestamptz not null default now());
create table public.stock_item (id bigint generated always as identity primary key, name text);
create table public."Contact" ("ContactID" integer generated always as identity primary key, nom text);
create table public.journal_entry (id bigint generated always as identity primary key, body text);
create table public.journal_entry_link (id bigint generated always as identity primary key, entry_id bigint, concept_id uuid);
insert into public.concept (id, titre) values
  ('6943645e-ff9b-46eb-96cc-69048b503699', 'Laboratoire'),
  ('0e8d1bac-39c1-470c-99c6-74865f478cb4', 'Oil'),
  ('a81d7d90-a2ca-4bf5-87cc-b677988cf4c2', 'Temperone');
insert into public.stock_item (name) values ('Calcite'), ('Molette');
insert into public.journal_entry (body) values ('trial 1'), ('trial 2'), ('unlinked');

\i laboratoire.sql
\i laboratoire_network.sql

-- a recipe saved before versions: lines, lab_version 3 (typed by hand)
do $$
begin
  perform set_config('t.uid', 'aaaaaaaa-0000-0000-0000-000000000000', false); perform set_config('t.admin', '1', false);
  insert into public.concept (id, titre, lab_role) values ('22222222-2222-2222-2222-222222222222', 'Glass medium', 'recette');
  perform public.save_recipe(jsonb_build_object('id', '22222222-2222-2222-2222-222222222222', 'version', 3,
    'ingredients', jsonb_build_array(jsonb_build_object('label', 'Powdered glass', 'amount_text', '≈ ⅓')),
    'steps', jsonb_build_array(jsonb_build_object('body', 'Grind'))));
  insert into public.journal_entry_link (entry_id, concept_id) values (1, '22222222-2222-2222-2222-222222222222'),
                                                                     (2, '22222222-2222-2222-2222-222222222222');
end $$;

\i laboratoire_versions.sql

do $$
declare r jsonb; v_rec uuid := '22222222-2222-2222-2222-222222222222'; v_new uuid; v_upd timestamptz; ok boolean;
begin
  perform set_config('t.uid', 'aaaaaaaa-0000-0000-0000-000000000000', false); perform set_config('t.admin', '1', false);
  assert (select lab_version from public.concept where id = v_rec) = 3, 'start at v3';
  assert (select count(*) from public.recipe_version) = 0, 'no versions before';
  -- a trial on v3
  r := public.note_trial_version(1, v_rec);
  assert r->>'ok' = 'true' and (r->>'version')::int = 3, 'trial 1 on v3: ' || r;
  r := public.note_trial_version(1, v_rec);
  assert r->>'unchanged' = 'true', 'trial noted once: ' || r;
  r := public.note_trial_version(3, v_rec);
  assert r->>'refused' = 'not_found', 'entry not linked: ' || r;
  -- same lines sent again (the screen sends everything): nothing changes, no version
  select updated_at into v_upd from public.concept where id = v_rec;
  r := public.save_recipe(jsonb_build_object('id', v_rec, 'version', 3,
    'ingredients', jsonb_build_array(jsonb_build_object('label', ' Powdered glass ', 'amount_text', '≈ ⅓')),
    'steps', jsonb_build_array(jsonb_build_object('body', 'Grind'), jsonb_build_object('body', '  '))));
  assert r->>'unchanged' = 'true' and not r ? 'version_ignored', 'same lines unchanged: ' || r;
  assert (select updated_at from public.concept where id = v_rec) = v_upd, 'not touched';
  assert (select count(*) from public.recipe_version) = 0, 'still no version';
  -- a real change: v3 kept as it was, v4 made, with its note
  r := public.save_recipe(jsonb_build_object('id', v_rec, 'version', 3, 'version_note', 'chalk added for body',
    'ingredients', jsonb_build_array(jsonb_build_object('label', 'Powdered glass', 'amount_text', '≈ ⅓'),
                                     jsonb_build_object('label', 'Chalk', 'amount_text', 'a pinch')),
    'steps', jsonb_build_array(jsonb_build_object('body', 'Grind'))));
  assert r->>'ok' = 'true' and (r->>'version')::int = 4 and r->'changed' = '["lines"]'::jsonb, 'v4: ' || r;
  assert not r ? 'version_ignored', 'version 3 sent with a change is not reported (screen shows the old number)';
  assert (select string_agg(version::text, ',' order by version) from public.recipe_version where recipe_id = v_rec) = '3,4', 'v3 and v4 kept';
  assert (select jsonb_array_length(ingredients) from public.recipe_version where recipe_id = v_rec and version = 3) = 1, 'v3 as it was';
  assert (select note from public.recipe_version where recipe_id = v_rec and version = 4) = 'chalk added for body', 'v4 note';
  assert (select lab_version from public.concept where id = v_rec) = 4, 'recipe now v4';
  assert (select count(*) from public.recipe_ingredient where recipe_id = v_rec) = 2, 'current lines = v4';
  -- trial 2 on v4; trial 1 stays v3
  r := public.note_trial_version(2, v_rec);
  assert (r->>'version')::int = 4, 'trial 2 on v4: ' || r;
  assert (select version from public.recipe_trial where entry_id = 1) = 3, 'trial 1 still v3';
  -- grid only: no new version
  r := public.save_recipe(jsonb_build_object('id', v_rec, 'assessments', jsonb_build_array(
        jsonb_build_object('criterion', 'darkening', 'source', 'trials', 'sign', 'no', 'note', 'darkens if not stirred'))));
  assert r->>'ok' = 'true' and not r ? 'version', 'grid only: ' || r;
  assert (select count(*) from public.recipe_version where recipe_id = v_rec) = 2, 'grid makes no version';
  -- a typed version alone is ignored, and said so
  r := public.save_recipe(jsonb_build_object('id', v_rec, 'version', 9));
  assert r->>'unchanged' = 'true' and r->>'version_ignored' = 'true', 'version ignored: ' || r;
  assert (select lab_version from public.concept where id = v_rec) = 4, 'still v4';
  -- steps only change → v5, ingredients carried
  r := public.save_recipe(jsonb_build_object('id', v_rec, 'steps', jsonb_build_array(jsonb_build_object('body', 'Grind 10 min'), jsonb_build_object('body', 'Stir before use'))));
  assert (r->>'version')::int = 5, 'v5: ' || r;
  assert (select jsonb_array_length(ingredients) from public.recipe_version where recipe_id = v_rec and version = 5) = 2, 'v5 carries the ingredients';
  -- a new recipe: first lines are v1, no empty v0
  insert into public.concept (titre, lab_role) values ('Fresh', 'recette') returning id into v_new;
  r := public.save_recipe(jsonb_build_object('id', v_new, 'ingredients', jsonb_build_array(jsonb_build_object('label', 'Oil'))));
  assert (r->>'version')::int = 1, 'fresh v1: ' || r;
  assert (select count(*) from public.recipe_version where recipe_id = v_new) = 1, 'one version';
  -- refused writes write nothing (bad material after a valid ingredient list)
  r := public.save_recipe(jsonb_build_object('id', v_rec, 'ingredients', jsonb_build_array(jsonb_build_object('material_id', gen_random_uuid()))));
  assert r->>'refused' = 'bad_field', 'bad material: ' || r;
  assert (select count(*) from public.recipe_version where recipe_id = v_rec) = 3, 'no version on refusal';
  -- version fields only on recipes
  r := public.save_recipe(jsonb_build_object('id', '0e8d1bac-39c1-470c-99c6-74865f478cb4', 'version_note', 'x'));
  assert r->>'refused' = 'bad_field', 'version_note on a question: ' || r;
  -- team member refused
  perform set_config('t.uid', 'bbbbbbbb-0000-0000-0000-000000000000', false); perform set_config('t.admin', '0', false);
  r := public.note_trial_version(2, v_rec);
  assert r->>'refused' = 'forbidden', 'team trial: ' || r;
  r := public.save_recipe(jsonb_build_object('id', v_rec, 'steps', '[]'::jsonb));
  assert r->>'refused' = 'forbidden', 'team save: ' || r;
  raise notice 'laboratoire_versions: all checks passed';
end $$;

do $$
begin
  assert has_table_privilege('authenticated', 'public.recipe_version', 'select'), 'team reads versions';
  assert not has_table_privilege('authenticated', 'public.recipe_version', 'insert'), 'no direct version insert';
  assert not has_table_privilege('authenticated', 'public.recipe_trial', 'insert'), 'no direct trial insert';
  assert not has_function_privilege('authenticated', 'public._recipe_lines(uuid)', 'execute'), 'helper not exposed';
  assert not has_function_privilege('anon', 'public.note_trial_version(bigint, uuid)', 'execute'), 'anon cannot note';
  raise notice 'laboratoire_versions: grants passed';
end $$;
