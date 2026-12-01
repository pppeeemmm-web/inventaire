-- Laboratoire as a network — build step 1 (docs/design/laboratoire-network/TechniqueBook.md §4, §6; Pem « GO step 1 » 2026-11-29).
-- Applied on live 2026-11-29 on Pem's « Apply lab network » (migration laboratoire_network), after the throwaway test
-- laboratoire_network.test.sql passed 2026-11-29 (scratch database in the Docker stress
-- Postgres, all checks + grants; re-run of this file is clean).
--
-- Safe before any code change: every addition is optional; today's screens never send the new keys or roles.
--
-- 1. concept.lab_role: new kinds effet (a master's effect) · melange (mixture / medium) · procede (process) · support ·
--    fond (ground) · source (one article / book / sheet). Kept: but (goal) · conjecture (shown « Question ») ·
--    regle (shown « Finding ») · recette · matiere · terme; champ / chapitre stay allowed until step 3 retires them.
--    concept.lab_url: a source node's address (http / https).
-- 2. lab_link: a typed link from a Laboratoire node to another node, a contact (supplier) or a Stock item (tool).
--    Team reads; nobody writes it directly. Doors: save_lab_link, delete_lab_link (admin only).
-- 3. lab_assessment: grid criteria added — gloss_retention, embu, yellowing, wrinkling, darkening, cracking, blooming.
--    The grid may sit on any working node (recipe, question, material, mixture, process, ground, support, effect).
-- 4. recipe_ingredient: amount_text (« a pinch », « reconstructed ») and material_id (the line is a material node).
-- 5. lab_fact: facts on a node (oil absorption, refractive index, opacity, toxicity, drying… any), each with its
--    source (text and / or a source node). Written through save_recipe's new « facts » kind.
-- 6. save_recipe: accepts amount_text, material_id, facts; the grid on the wider set of roles. Still replaces a kind
--    it is sent (versions are step 2).

begin;

-- ── 1. Kinds ──────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.concept drop constraint if exists concept_lab_role_ck;
alter table public.concept add constraint concept_lab_role_ck
  check (lab_role is null or lab_role in ('champ', 'chapitre', 'but', 'conjecture', 'regle', 'recette', 'matiere', 'terme',
                                          'effet', 'melange', 'procede', 'support', 'fond', 'source'));
alter table public.concept add column if not exists lab_url text;
alter table public.concept drop constraint if exists concept_lab_url_ck;
alter table public.concept add constraint concept_lab_url_ck
  check (lab_url is null or (lab_role is not null and lab_url ~* '^https?://[^[:space:]]+$'));

-- ── 2. Typed links ────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.lab_link (
  id               bigint generated always as identity primary key,
  from_id          uuid not null references public.concept(id) on delete cascade,
  to_id            uuid references public.concept(id) on delete cascade,
  to_contact_id    integer references public."Contact"("ContactID") on delete cascade,
  to_stock_item_id bigint references public.stock_item(id) on delete cascade,
  kind             text not null check (kind in ('contains', 'serves', 'explains', 'seen_in', 'comes_from', 'variant_of',
                     'replaces', 'reacts_with', 'failed_because', 'needs', 'sold_by')),
  note             text,
  created_at       timestamptz not null default now(),
  created_by       uuid,
  constraint lab_link_one_target_ck check (num_nonnulls(to_id, to_contact_id, to_stock_item_id) = 1),
  constraint lab_link_not_self_ck check (to_id is null or to_id <> from_id),
  constraint lab_link_target_kind_ck check (
    case kind when 'sold_by' then to_contact_id is not null
              when 'needs'   then to_contact_id is null
              else to_id is not null end)
);
create unique index if not exists lab_link_node_uq on public.lab_link (from_id, to_id, kind) where to_id is not null;
create unique index if not exists lab_link_contact_uq on public.lab_link (from_id, to_contact_id, kind) where to_contact_id is not null;
create unique index if not exists lab_link_stock_uq on public.lab_link (from_id, to_stock_item_id, kind) where to_stock_item_id is not null;
create index if not exists lab_link_to_idx on public.lab_link (to_id) where to_id is not null;

alter table public.lab_link enable row level security;
drop policy if exists lab_link_select on public.lab_link;
create policy lab_link_select on public.lab_link for select to authenticated using (public.is_team());
revoke all on public.lab_link from public, anon, authenticated;
grant select on public.lab_link to authenticated;

-- p = { from_id, kind, to_id | to_contact_id | to_stock_item_id, note? }
-- → { ok, id, created } | { ok, id, changed: ['note'] } | { unchanged, id } | { refused: forbidden | not_found | bad_field | self }
create or replace function public.save_lab_link(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_from uuid := nullif(p->>'from_id', '')::uuid;
  v_to uuid := nullif(p->>'to_id', '')::uuid;
  v_contact integer := nullif(p->>'to_contact_id', '')::integer;
  v_stock bigint := nullif(p->>'to_stock_item_id', '')::bigint;
  v_kind text := p->>'kind';
  v_note text := nullif(btrim(coalesce(p->>'note', '')), '');
  v_row public.lab_link;
begin
  if not public.is_admin() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  if v_kind is null or v_kind not in ('contains', 'serves', 'explains', 'seen_in', 'comes_from', 'variant_of',
                                      'replaces', 'reacts_with', 'failed_because', 'needs', 'sold_by')
     or num_nonnulls(v_to, v_contact, v_stock) <> 1
     or (v_kind = 'sold_by') <> (v_contact is not null)
     or (v_kind not in ('sold_by', 'needs') and v_to is null) then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'kind_target');
  end if;
  if v_to = v_from then
    return jsonb_build_object('refused', 'self');
  end if;
  if not exists (select 1 from public.concept where id = v_from and lab_role is not null)
     or (v_to is not null and not exists (select 1 from public.concept where id = v_to and lab_role is not null))
     or (v_contact is not null and not exists (select 1 from public."Contact" where "ContactID" = v_contact))
     or (v_stock is not null and not exists (select 1 from public.stock_item where id = v_stock)) then
    return jsonb_build_object('refused', 'not_found');
  end if;

  select * into v_row from public.lab_link
   where from_id = v_from and kind = v_kind
     and to_id is not distinct from v_to and to_contact_id is not distinct from v_contact
     and to_stock_item_id is not distinct from v_stock
   for update;
  if found then
    if v_row.note is not distinct from v_note then
      return jsonb_build_object('unchanged', true, 'id', v_row.id);
    end if;
    update public.lab_link set note = v_note where id = v_row.id;
    return jsonb_build_object('ok', true, 'id', v_row.id, 'changed', jsonb_build_array('note'));
  end if;
  insert into public.lab_link (from_id, to_id, to_contact_id, to_stock_item_id, kind, note, created_by)
  values (v_from, v_to, v_contact, v_stock, v_kind, v_note, auth.uid())
  returning * into v_row;
  return jsonb_build_object('ok', true, 'id', v_row.id, 'created', true);
end;
$$;
revoke execute on function public.save_lab_link(jsonb) from public, anon;
grant execute on function public.save_lab_link(jsonb) to authenticated;

create or replace function public.delete_lab_link(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not public.is_admin() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  delete from public.lab_link where id = p_id;
  if not found then
    return jsonb_build_object('refused', 'not_found');
  end if;
  return jsonb_build_object('ok', true, 'deleted', p_id);
end;
$$;
revoke execute on function public.delete_lab_link(bigint) from public, anon;
grant execute on function public.delete_lab_link(bigint) to authenticated;

-- ── 3. Grid criteria ──────────────────────────────────────────────────────────────────────────────────────────────
alter table public.lab_assessment drop constraint if exists lab_assessment_criterion_check;
alter table public.lab_assessment add constraint lab_assessment_criterion_check
  check (criterion in ('adhesion', 'flexibility', 'ageing', 'compatibility', 'layering', 'max_thickness', 'supports',
                       'drying', 'optical', 'solubility', 'handling', 'batch_life', 'health_cost',
                       'gloss_retention', 'embu', 'yellowing', 'wrinkling', 'darkening', 'cracking', 'blooming'));

-- ── 4. Ingredient lines: amount as known, a material node ─────────────────────────────────────────────────────────
alter table public.recipe_ingredient add column if not exists amount_text text;
alter table public.recipe_ingredient add column if not exists material_id uuid references public.concept(id) on delete set null;
alter table public.recipe_ingredient drop constraint if exists recipe_ingredient_what_ck;
alter table public.recipe_ingredient add constraint recipe_ingredient_what_ck
  check (stock_item_id is not null or material_id is not null or nullif(btrim(label), '') is not null);
create index if not exists recipe_ingredient_material_idx on public.recipe_ingredient (material_id) where material_id is not null;

-- ── 5. Facts on a node ────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.lab_fact (
  id               bigint generated always as identity primary key,
  subject_id       uuid not null references public.concept(id) on delete cascade,
  position         integer not null,
  fact             text not null check (length(btrim(fact)) > 0),
  value            text not null check (length(btrim(value)) > 0),
  unit             text,
  source_ref       text,
  source_id        uuid references public.concept(id) on delete set null,
  journal_entry_id bigint references public.journal_entry(id) on delete set null
);
create index if not exists lab_fact_subject_idx on public.lab_fact (subject_id, position);
alter table public.lab_fact enable row level security;
drop policy if exists lab_fact_select on public.lab_fact;
create policy lab_fact_select on public.lab_fact for select to authenticated using (public.is_team());
revoke all on public.lab_fact from public, anon, authenticated;
grant select on public.lab_fact to authenticated;

-- ── 6. The node door ──────────────────────────────────────────────────────────────────────────────────────────────
-- p = { id: uuid, read_updated_at?: timestamptz (stale check), version?: int,
--       ingredients?: [{stock_item_id?, material_id?, label?, amount?, amount_text?, unit?, ratio_pct?, note?}],  -- recipes
--       steps?: [{body, duration?, equipment_stock_item_id?, warning?}],                                         -- recipes
--       assessments?: [{criterion, source, sign, score?, note?, source_ref?, journal_entry_id?}],                -- graded nodes
--       facts?: [{fact, value, unit?, source_ref?, source_id?, journal_entry_id?}] }                              -- any node but champ / chapitre
-- A kind left out is not touched; a kind sent replaces that kind's rows.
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
begin
  if not public.is_admin() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  select * into v_c from public.concept where id = v_id for update;
  if not found or v_c.lab_role is null then
    return jsonb_build_object('refused', 'not_found');
  end if;
  if v_c.lab_role <> 'recette' and (p ? 'ingredients' or p ? 'steps' or p ? 'version') then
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
    delete from public.recipe_ingredient where recipe_id = v_id;
    insert into public.recipe_ingredient (recipe_id, position, stock_item_id, material_id, label, amount, amount_text, unit, ratio_pct, note)
    select v_id, i::int, nullif(x->>'stock_item_id', '')::bigint, nullif(x->>'material_id', '')::uuid, nullif(btrim(x->>'label'), ''),
           nullif(x->>'amount', '')::numeric, nullif(btrim(x->>'amount_text'), ''), nullif(btrim(x->>'unit'), ''),
           nullif(x->>'ratio_pct', '')::numeric, nullif(btrim(x->>'note'), '')
      from jsonb_array_elements(p->'ingredients') with ordinality t(x, i);
    v_changed := v_changed || 'ingredients'::text;
  end if;
  if p ? 'steps' then
    delete from public.recipe_step where recipe_id = v_id;
    insert into public.recipe_step (recipe_id, position, body, duration, equipment_stock_item_id, warning)
    select v_id, i::int, btrim(x->>'body'), nullif(btrim(x->>'duration'), ''), nullif(x->>'equipment_stock_item_id', '')::bigint,
           nullif(btrim(x->>'warning'), '')
      from jsonb_array_elements(p->'steps') with ordinality t(x, i);
    v_changed := v_changed || 'steps'::text;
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
    if exists (select 1 from jsonb_array_elements(p->'facts') x
                where nullif(x->>'source_id', '') is not null
                  and not exists (select 1 from public.concept c
                                   where c.id = (x->>'source_id')::uuid and c.lab_role = 'source')) then
      return jsonb_build_object('refused', 'bad_field', 'detail', 'fact_source');
    end if;
    delete from public.lab_fact where subject_id = v_id;
    insert into public.lab_fact (subject_id, position, fact, value, unit, source_ref, source_id, journal_entry_id)
    select v_id, i::int, btrim(x->>'fact'), btrim(x->>'value'), nullif(btrim(x->>'unit'), ''), nullif(btrim(x->>'source_ref'), ''),
           nullif(x->>'source_id', '')::uuid, nullif(x->>'journal_entry_id', '')::bigint
      from jsonb_array_elements(p->'facts') with ordinality t(x, i);
    v_changed := v_changed || 'facts'::text;
  end if;
  if p ? 'version' then
    update public.concept set lab_version = (p->>'version')::smallint where id = v_id;
    v_changed := v_changed || 'version'::text;
  end if;
  if cardinality(v_changed) = 0 then
    return jsonb_build_object('unchanged', true);
  end if;
  update public.concept set updated_at = now() where id = v_id returning updated_at into v_c.updated_at;
  return jsonb_build_object('ok', true, 'changed', to_jsonb(v_changed), 'updated_at', v_c.updated_at);
end;
$$;
revoke execute on function public.save_recipe(jsonb) from public, anon;
grant execute on function public.save_recipe(jsonb) to authenticated;

commit;
