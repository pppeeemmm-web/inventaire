-- Laboratoire — recipe versions, build step 2 (docs/design/laboratoire-network/TechniqueBook.md §4, §6; Pem « GO step 2 » 2026-11-29).
-- Applied on live 2026-11-29 on Pem's « Apply lab versions » (migration laboratoire_versions), after the throwaway test
-- laboratoire_versions.test.sql passed 2026-11-29 (scratch database in the Docker stress
-- Postgres, all checks + grants; re-run clean).
-- Needs laboratoire.sql and laboratoire_network.sql (both live 2026-11-28 / 29).
--
-- Pem 2026-11-29: a recipe « doesn't overwrite, that's for sure » — each change keeps the old one, with its feedback.
--
-- 1. recipe_version: one row per version of a recipe — its ingredients and steps as they were, a note « what changed »,
--    when, who. Team reads; nobody writes it directly.
-- 2. save_recipe: when the ingredients or the steps sent differ from the current ones, the current lines are kept as
--    their version (once, for a recipe saved before this step), the new lines become version N+1, concept.lab_version
--    = N+1. Lines sent identical to the current ones change nothing (no new version, no rewrite). The version number
--    is set by the door: a « version » sent by today's screen is ignored and the answer says so (`version_ignored`).
--    `version_note` (optional) is the « what changed » of the new version.
-- 3. recipe_trial: which version a trial (a Journal entry linked to the recipe) used. Door note_trial_version(entry,
--    recipe) copies the recipe's current version; admin only; the entry must already be linked to the recipe.
-- Safe before code: today's screen keeps working (it sends the full lines every save; unchanged lines now make no
-- version, changed ones make one; its version field no longer sets the number).

begin;

-- ── 1. Versions ───────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.recipe_version (
  id          bigint generated always as identity primary key,
  recipe_id   uuid not null references public.concept(id) on delete cascade,
  version     smallint not null check (version >= 1),
  ingredients jsonb not null default '[]'::jsonb,
  steps       jsonb not null default '[]'::jsonb,
  note        text,
  created_at  timestamptz not null default now(),
  created_by  uuid,
  unique (recipe_id, version)
);
alter table public.recipe_version enable row level security;
drop policy if exists recipe_version_select on public.recipe_version;
create policy recipe_version_select on public.recipe_version for select to authenticated using (public.is_team());
revoke all on public.recipe_version from public, anon, authenticated;
grant select on public.recipe_version to authenticated;

-- The lines of a recipe as jsonb, in the shape save_recipe takes (one normal form for comparing and keeping).
create or replace function public._recipe_lines(p_recipe uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select jsonb_build_object(
    'ingredients', coalesce((select jsonb_agg(jsonb_build_object(
        'stock_item_id', i.stock_item_id, 'material_id', i.material_id, 'label', i.label, 'amount', i.amount,
        'amount_text', i.amount_text, 'unit', i.unit, 'ratio_pct', i.ratio_pct, 'note', i.note) order by i.position)
      from public.recipe_ingredient i where i.recipe_id = p_recipe), '[]'::jsonb),
    'steps', coalesce((select jsonb_agg(jsonb_build_object(
        'body', s.body, 'duration', s.duration, 'equipment_stock_item_id', s.equipment_stock_item_id, 'warning', s.warning)
        order by s.position)
      from public.recipe_step s where s.recipe_id = p_recipe), '[]'::jsonb));
$$;
revoke execute on function public._recipe_lines(uuid) from public, anon, authenticated;

-- ── 2. Trials know their version ──────────────────────────────────────────────────────────────────────────────────
create table if not exists public.recipe_trial (
  entry_id   bigint primary key references public.journal_entry(id) on delete cascade,
  recipe_id  uuid not null references public.concept(id) on delete cascade,
  version    smallint not null check (version >= 1),
  created_at timestamptz not null default now()
);
create index if not exists recipe_trial_recipe_idx on public.recipe_trial (recipe_id, version);
alter table public.recipe_trial enable row level security;
drop policy if exists recipe_trial_select on public.recipe_trial;
create policy recipe_trial_select on public.recipe_trial for select to authenticated using (public.is_team());
revoke all on public.recipe_trial from public, anon, authenticated;
grant select on public.recipe_trial to authenticated;

create or replace function public.note_trial_version(p_entry bigint, p_recipe uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_version smallint;
  v_old smallint;
begin
  if not public.is_admin() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  select lab_version into v_version from public.concept where id = p_recipe and lab_role = 'recette';
  if not found or not exists (select 1 from public.journal_entry_link where entry_id = p_entry and concept_id = p_recipe) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  v_version := coalesce(v_version, 1);
  select version into v_old from public.recipe_trial where entry_id = p_entry;
  if found then
    return jsonb_build_object('unchanged', true, 'version', v_old);
  end if;
  insert into public.recipe_trial (entry_id, recipe_id, version) values (p_entry, p_recipe, v_version);
  return jsonb_build_object('ok', true, 'version', v_version);
end;
$$;
revoke execute on function public.note_trial_version(bigint, uuid) from public, anon;
grant execute on function public.note_trial_version(bigint, uuid) to authenticated;

-- ── 3. The node door, with versions ───────────────────────────────────────────────────────────────────────────────
-- p = { id, read_updated_at?, version? (ignored, reported), version_note?,
--       ingredients?, steps?, assessments?, facts? }   (shapes as in laboratoire_network.sql)
-- → { ok, changed[], updated_at, version? } | { unchanged } (+ version_ignored when a version was sent) | { refused }
create or replace function public.save_recipe(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_c public.concept;
  v_changed text[] := '{}';
  v_bad text;
  v_old jsonb;
  v_new jsonb;
  v_lines_changed boolean := false;
  v_max smallint;
  v_next smallint;
  v_answer jsonb;
begin
  if not public.is_admin() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  select * into v_c from public.concept where id = v_id for update;
  if not found or v_c.lab_role is null then
    return jsonb_build_object('refused', 'not_found');
  end if;
  if v_c.lab_role <> 'recette' and (p ? 'ingredients' or p ? 'steps' or p ? 'version' or p ? 'version_note') then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'recipe_only');
  end if;
  if v_c.lab_role not in ('recette', 'conjecture', 'matiere', 'melange', 'procede', 'fond', 'support', 'effet')
     and p ? 'assessments' then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'assessments');
  end if;
  if v_c.lab_role in ('champ', 'chapitre') and p ? 'facts' then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'facts');
  end if;
  if p ? 'read_updated_at' and (p->>'read_updated_at')::timestamptz is distinct from v_c.updated_at then
    return jsonb_build_object('refused', 'stale');
  end if;

  -- checks before any write (all or nothing)
  if p ? 'ingredients' then
    select x->>'label' into v_bad from jsonb_array_elements(p->'ingredients') x
     where nullif(x->>'stock_item_id', '') is null and nullif(x->>'material_id', '') is null
       and nullif(btrim(coalesce(x->>'label', '')), '') is null limit 1;
    if found then return jsonb_build_object('refused', 'bad_field', 'detail', 'ingredient'); end if;
    if exists (select 1 from jsonb_array_elements(p->'ingredients') x
                where nullif(x->>'material_id', '') is not null
                  and not exists (select 1 from public.concept c
                                   where c.id = (x->>'material_id')::uuid and c.lab_role is not null)) then
      return jsonb_build_object('refused', 'bad_field', 'detail', 'material');
    end if;
  end if;
  if p ? 'facts' and exists (select 1 from jsonb_array_elements(p->'facts') x
                where nullif(x->>'source_id', '') is not null
                  and not exists (select 1 from public.concept c
                                   where c.id = (x->>'source_id')::uuid and c.lab_role = 'source')) then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'fact_source');
  end if;

  -- recipe lines: compare in one normal form; only a real change writes, and makes a version
  if p ? 'ingredients' or p ? 'steps' then
    v_old := public._recipe_lines(v_id);
    v_new := jsonb_build_object(
      'ingredients', case when p ? 'ingredients' then coalesce((select jsonb_agg(jsonb_build_object(
          'stock_item_id', nullif(x->>'stock_item_id', '')::bigint, 'material_id', nullif(x->>'material_id', '')::uuid,
          'label', nullif(btrim(x->>'label'), ''), 'amount', nullif(x->>'amount', '')::numeric,
          'amount_text', nullif(btrim(x->>'amount_text'), ''), 'unit', nullif(btrim(x->>'unit'), ''),
          'ratio_pct', nullif(x->>'ratio_pct', '')::numeric, 'note', nullif(btrim(x->>'note'), '')) order by i)
        from jsonb_array_elements(p->'ingredients') with ordinality t(x, i)), '[]'::jsonb)
        else v_old->'ingredients' end,
      'steps', case when p ? 'steps' then coalesce((select jsonb_agg(jsonb_build_object(
          'body', btrim(x->>'body'), 'duration', nullif(btrim(x->>'duration'), ''),
          'equipment_stock_item_id', nullif(x->>'equipment_stock_item_id', '')::bigint,
          'warning', nullif(btrim(x->>'warning'), '')) order by i)
        from jsonb_array_elements(p->'steps') with ordinality t(x, i)
       where nullif(btrim(coalesce(x->>'body', '')), '') is not null), '[]'::jsonb)
        else v_old->'steps' end);
    v_lines_changed := v_new is distinct from v_old;
  end if;

  if v_lines_changed then
    select max(version) into v_max from public.recipe_version where recipe_id = v_id;
    if v_max is null and (jsonb_array_length(v_old->'ingredients') > 0 or jsonb_array_length(v_old->'steps') > 0) then
      -- a recipe saved before versions existed: keep what it was as its version
      v_max := coalesce(v_c.lab_version, 1);
      insert into public.recipe_version (recipe_id, version, ingredients, steps, note, created_at, created_by)
      values (v_id, v_max, v_old->'ingredients', v_old->'steps', null, v_c.updated_at, null);
    end if;
    v_next := greatest(coalesce(v_max, 0), coalesce(v_c.lab_version, 0)) + 1;
    if v_max is null and jsonb_array_length(v_old->'ingredients') = 0 and jsonb_array_length(v_old->'steps') = 0 then
      v_next := 1;  -- a new recipe's first lines are version 1
    end if;

    delete from public.recipe_ingredient where recipe_id = v_id;
    insert into public.recipe_ingredient (recipe_id, position, stock_item_id, material_id, label, amount, amount_text, unit, ratio_pct, note)
    select v_id, i::int, (x->>'stock_item_id')::bigint, (x->>'material_id')::uuid, x->>'label', (x->>'amount')::numeric,
           x->>'amount_text', x->>'unit', (x->>'ratio_pct')::numeric, x->>'note'
      from jsonb_array_elements(v_new->'ingredients') with ordinality t(x, i);
    delete from public.recipe_step where recipe_id = v_id;
    insert into public.recipe_step (recipe_id, position, body, duration, equipment_stock_item_id, warning)
    select v_id, i::int, x->>'body', x->>'duration', (x->>'equipment_stock_item_id')::bigint, x->>'warning'
      from jsonb_array_elements(v_new->'steps') with ordinality t(x, i);

    insert into public.recipe_version (recipe_id, version, ingredients, steps, note, created_by)
    values (v_id, v_next, v_new->'ingredients', v_new->'steps',
            nullif(btrim(coalesce(p->>'version_note', '')), ''), auth.uid());
    update public.concept set lab_version = v_next where id = v_id;
    v_changed := v_changed || 'lines'::text;
  end if;

  if p ? 'assessments' then
    delete from public.lab_assessment where subject_id = v_id;
    insert into public.lab_assessment (subject_id, criterion, source, sign, score, note, source_ref, journal_entry_id)
    select v_id, x->>'criterion', x->>'source', x->>'sign', nullif(x->>'score', '')::smallint, nullif(btrim(x->>'note'), ''),
           nullif(btrim(x->>'source_ref'), ''), nullif(x->>'journal_entry_id', '')::bigint
      from jsonb_array_elements(p->'assessments') x;
    v_changed := v_changed || 'assessments'::text;
  end if;
  if p ? 'facts' then
    delete from public.lab_fact where subject_id = v_id;
    insert into public.lab_fact (subject_id, position, fact, value, unit, source_ref, source_id, journal_entry_id)
    select v_id, i::int, btrim(x->>'fact'), btrim(x->>'value'), nullif(btrim(x->>'unit'), ''), nullif(btrim(x->>'source_ref'), ''),
           nullif(x->>'source_id', '')::uuid, nullif(x->>'journal_entry_id', '')::bigint
      from jsonb_array_elements(p->'facts') with ordinality t(x, i);
    v_changed := v_changed || 'facts'::text;
  end if;

  if cardinality(v_changed) = 0 then
    v_answer := jsonb_build_object('unchanged', true);
  else
    update public.concept set updated_at = now() where id = v_id returning updated_at into v_c.updated_at;
    v_answer := jsonb_build_object('ok', true, 'changed', to_jsonb(v_changed), 'updated_at', v_c.updated_at);
    if v_lines_changed then v_answer := v_answer || jsonb_build_object('version', v_next); end if;
  end if;
  if p ? 'version' and nullif(p->>'version', '') is not null
     and (p->>'version')::smallint is distinct from v_c.lab_version          -- the number the screen showed: an echo
     and (p->>'version')::smallint is distinct from coalesce(v_next, v_c.lab_version) then
    v_answer := v_answer || jsonb_build_object('version_ignored', true);
  end if;
  return v_answer;
end;
$$;
revoke execute on function public.save_recipe(jsonb) from public, anon;
grant execute on function public.save_recipe(jsonb) to authenticated;

commit;
