-- Test for laboratoire_network.sql — throwaway Postgres only, NEVER live:
--   psql -v ON_ERROR_STOP=1 -f laboratoire_network.test.sql   (from supabase/sql/, in an empty scratch database)
-- Stubs: concept, stock_item, Contact, journal_entry(+_link), auth.uid / is_admin / is_team read settings.
-- Runs laboratoire.sql (as live today) first, then the network step on top.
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
  ('a81d7d90-a2ca-4bf5-87cc-b677988cf4c2', 'Temperone'),
  ('11111111-1111-1111-1111-111111111111', 'Ordinary idea');
insert into public.stock_item (name) values ('Calcite'), ('Molette');
insert into public."Contact" (nom) values ('Kremer');
insert into public.journal_entry (body) values ('trial');

\i laboratoire.sql

-- a recipe as it exists before the step (old shape of save_recipe)
do $$
declare v uuid;
begin
  perform set_config('t.uid', 'aaaaaaaa-0000-0000-0000-000000000000', false); perform set_config('t.admin', '1', false);
  insert into public.concept (id, titre, lab_role) values ('22222222-2222-2222-2222-222222222222', 'Old recipe', 'recette');
  perform public.save_recipe(jsonb_build_object('id', '22222222-2222-2222-2222-222222222222',
    'ingredients', jsonb_build_array(jsonb_build_object('label', 'Oil', 'amount', 10, 'unit', 'g')),
    'assessments', jsonb_build_array(jsonb_build_object('criterion', 'adhesion', 'source', 'trials', 'sign', 'ok'))));
end $$;

\i laboratoire_network.sql

do $$
declare r jsonb; v_chalk uuid; v_vel uuid; v_goal uuid; v_src uuid; v_rec uuid; v_link bigint; ok boolean; n int;
begin
  perform set_config('t.uid', 'aaaaaaaa-0000-0000-0000-000000000000', false); perform set_config('t.admin', '1', false);
  -- 1. existing data untouched
  assert (select count(*) from public.recipe_ingredient where recipe_id = '22222222-2222-2222-2222-222222222222') = 1, 'old ingredient kept';
  assert (select count(*) from public.lab_assessment where subject_id = '22222222-2222-2222-2222-222222222222') = 1, 'old grid kept';
  assert (select count(*) from public.concept where lab_role = 'conjecture') = 2, 'conjectures kept';
  -- 2. new kinds and the source address
  insert into public.concept (titre, lab_role) values ('Chalk', 'matiere') returning id into v_chalk;
  insert into public.concept (titre, lab_role) values ('Velázquez medium', 'melange') returning id into v_vel;
  insert into public.concept (titre, lab_role) values ('Glass-like transparency', 'but') returning id into v_goal;
  insert into public.concept (titre, lab_role, lab_url) values ('NP — calcite', 'source', 'https://example.org/calcite') returning id into v_src;
  insert into public.concept (titre, lab_role) values ('Glass medium', 'recette') returning id into v_rec;
  ok := false; begin insert into public.concept (titre, lab_role) values ('x', 'chapter_typo'); exception when check_violation then ok := true; end;
  assert ok, 'unknown kind refused';
  ok := false; begin insert into public.concept (titre, lab_role, lab_url) values ('x', 'source', 'javascript:alert(1)'); exception when check_violation then ok := true; end;
  assert ok, 'bad url refused';
  ok := false; begin insert into public.concept (titre, lab_url) values ('x', 'https://a.b'); exception when check_violation then ok := true; end;
  assert ok, 'url only on lab nodes';
  -- 3. links
  r := public.save_lab_link(jsonb_build_object('from_id', v_vel, 'to_id', v_chalk, 'kind', 'contains', 'note', '~10 %'));
  assert r->>'created' = 'true', 'contains: ' || r; v_link := (r->>'id')::bigint;
  r := public.save_lab_link(jsonb_build_object('from_id', v_vel, 'to_id', v_chalk, 'kind', 'contains', 'note', '~10 %'));
  assert r->>'unchanged' = 'true' and (r->>'id')::bigint = v_link, 'same link unchanged: ' || r;
  r := public.save_lab_link(jsonb_build_object('from_id', v_vel, 'to_id', v_chalk, 'kind', 'contains', 'note', 'a pinch'));
  assert r->>'ok' = 'true' and r->'changed' = '["note"]'::jsonb, 'note changed: ' || r;
  r := public.save_lab_link(jsonb_build_object('from_id', v_chalk, 'to_id', v_goal, 'kind', 'serves'));
  assert r->>'created' = 'true', 'serves: ' || r;
  r := public.save_lab_link(jsonb_build_object('from_id', v_chalk, 'to_contact_id', 1, 'kind', 'sold_by'));
  assert r->>'created' = 'true', 'sold_by contact: ' || r;
  r := public.save_lab_link(jsonb_build_object('from_id', v_rec, 'to_stock_item_id', 2, 'kind', 'needs'));
  assert r->>'created' = 'true', 'needs a tool: ' || r;
  r := public.save_lab_link(jsonb_build_object('from_id', v_chalk, 'to_id', v_src, 'kind', 'comes_from'));
  assert r->>'created' = 'true', 'comes_from: ' || r;
  r := public.save_lab_link(jsonb_build_object('from_id', v_chalk, 'to_contact_id', 1, 'kind', 'contains'));
  assert r->>'refused' = 'bad_field', 'contact only for sold_by: ' || r;
  r := public.save_lab_link(jsonb_build_object('from_id', v_chalk, 'to_id', v_goal, 'kind', 'sold_by'));
  assert r->>'refused' = 'bad_field', 'sold_by needs a contact: ' || r;
  r := public.save_lab_link(jsonb_build_object('from_id', v_chalk, 'to_id', v_goal, 'to_contact_id', 1, 'kind', 'serves'));
  assert r->>'refused' = 'bad_field', 'two targets: ' || r;
  r := public.save_lab_link(jsonb_build_object('from_id', v_chalk, 'to_id', v_goal, 'kind', 'likes'));
  assert r->>'refused' = 'bad_field', 'unknown kind: ' || r;
  r := public.save_lab_link(jsonb_build_object('from_id', v_chalk, 'to_id', v_chalk, 'kind', 'serves'));
  assert r->>'refused' = 'self', 'self link: ' || r;
  r := public.save_lab_link(jsonb_build_object('from_id', v_chalk, 'to_id', '11111111-1111-1111-1111-111111111111', 'kind', 'serves'));
  assert r->>'refused' = 'not_found', 'ordinary idea is not a node: ' || r;
  r := public.save_lab_link(jsonb_build_object('from_id', v_chalk, 'to_contact_id', 999, 'kind', 'sold_by'));
  assert r->>'refused' = 'not_found', 'missing contact: ' || r;
  assert (select count(*) from public.lab_link) = 5, 'five links';
  -- 4. grid criteria, on a material
  r := public.save_recipe(jsonb_build_object('id', v_chalk, 'assessments', jsonb_build_array(
        jsonb_build_object('criterion', 'embu', 'source', 'trials', 'sign', 'condition', 'note', 'sinks in on absorbent ground'),
        jsonb_build_object('criterion', 'gloss_retention', 'source', 'trials', 'sign', 'ok'))));
  assert r->>'ok' = 'true', 'grid on a material: ' || r;
  r := public.save_recipe(jsonb_build_object('id', v_src, 'assessments', '[]'::jsonb));
  assert r->>'refused' = 'bad_field', 'no grid on a source: ' || r;
  -- 5. facts, with a source node; refused with a non-source
  r := public.save_recipe(jsonb_build_object('id', v_chalk, 'facts', jsonb_build_array(
        jsonb_build_object('fact', 'refractive_index', 'value', '1.49–1.66', 'source_id', v_src),
        jsonb_build_object('fact', 'oil_absorption', 'value', 'to fill', 'unit', 'g / 100 g'))));
  assert r->>'ok' = 'true', 'facts: ' || r;
  assert (select string_agg(fact, '|' order by position) from public.lab_fact where subject_id = v_chalk) = 'refractive_index|oil_absorption', 'facts in order';
  r := public.save_recipe(jsonb_build_object('id', v_chalk, 'facts', jsonb_build_array(jsonb_build_object('fact', 'x', 'value', 'y', 'source_id', v_goal))));
  assert r->>'refused' = 'bad_field', 'fact source must be a source node: ' || r;
  assert (select count(*) from public.lab_fact where subject_id = v_chalk) = 2, 'refused facts write nothing';
  r := public.save_recipe(jsonb_build_object('id', '6943645e-ff9b-46eb-96cc-69048b503699', 'facts', '[]'::jsonb));
  assert r->>'refused' = 'bad_field', 'no facts on the field: ' || r;
  -- 6. ingredients: amount as known, a material node
  r := public.save_recipe(jsonb_build_object('id', v_rec, 'ingredients', jsonb_build_array(
        jsonb_build_object('material_id', v_chalk, 'amount_text', 'a pinch'),
        jsonb_build_object('label', 'Powdered glass', 'amount_text', '≈ ⅓ volume, reconstructed'))));
  assert r->>'ok' = 'true', 'ingredients as known: ' || r;
  assert (select amount_text from public.recipe_ingredient where recipe_id = v_rec and position = 1) = 'a pinch', 'amount_text kept';
  r := public.save_recipe(jsonb_build_object('id', v_rec, 'ingredients', jsonb_build_array(jsonb_build_object('material_id', '11111111-1111-1111-1111-111111111111'))));
  assert r->>'refused' = 'bad_field', 'material must be a node: ' || r;
  assert (select count(*) from public.recipe_ingredient where recipe_id = v_rec) = 2, 'refused ingredients write nothing';
  -- 7. old-shape call still works
  r := public.save_recipe(jsonb_build_object('id', '22222222-2222-2222-2222-222222222222',
        'ingredients', jsonb_build_array(jsonb_build_object('stock_item_id', 1, 'ratio_pct', 70))));
  assert r->>'ok' = 'true', 'old shape: ' || r;
  -- 8. team member: refused at every door; cannot write the tables
  perform set_config('t.uid', 'bbbbbbbb-0000-0000-0000-000000000000', false); perform set_config('t.admin', '0', false);
  r := public.save_lab_link(jsonb_build_object('from_id', v_chalk, 'to_id', v_vel, 'kind', 'explains'));
  assert r->>'refused' = 'forbidden', 'team link: ' || r;
  r := public.delete_lab_link(v_link);
  assert r->>'refused' = 'forbidden', 'team unlink: ' || r;
  r := public.save_recipe(jsonb_build_object('id', v_chalk, 'facts', '[]'::jsonb));
  assert r->>'refused' = 'forbidden', 'team facts: ' || r;
  -- 9. delete tells the truth; cascade with a node
  perform set_config('t.uid', 'aaaaaaaa-0000-0000-0000-000000000000', false); perform set_config('t.admin', '1', false);
  r := public.delete_lab_link(v_link);
  assert r->>'ok' = 'true', 'delete: ' || r;
  r := public.delete_lab_link(v_link);
  assert r->>'refused' = 'not_found', 'second delete is not ok: ' || r;
  delete from public.concept where id = v_goal;
  assert (select count(*) from public.lab_link where to_id = v_goal) = 0, 'links go with their node';
  raise notice 'laboratoire_network: all checks passed';
end $$;

-- grants as PostgREST sees them
do $$
begin
  assert has_table_privilege('authenticated', 'public.lab_link', 'select'), 'team reads links';
  assert not has_table_privilege('authenticated', 'public.lab_link', 'insert'), 'no direct link insert';
  assert not has_table_privilege('authenticated', 'public.lab_fact', 'insert'), 'no direct fact insert';
  assert not has_table_privilege('anon', 'public.lab_fact', 'select'), 'anon reads nothing';
  assert has_function_privilege('authenticated', 'public.save_lab_link(jsonb)', 'execute'), 'door open to signed-in';
  assert not has_function_privilege('anon', 'public.delete_lab_link(bigint)', 'execute'), 'anon cannot unlink';
  raise notice 'laboratoire_network: grants passed';
end $$;
