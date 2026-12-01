-- Active studios (docs/archive/design/2026-11-29/ActiveStudios.md). Applied on live 2026-11-29 on Pem's « Apply both » (migration active_studios), verified by a live re-read.
-- Proven on the throwaway copy with active_studios.test.sql. Supersedes place_validity_dates.sql (same column pair,
-- never applied): applying this file makes that one a no-op.
--
--   1. place.valid_from / valid_to: « in use from / until » (null = open-ended). « Active » is read from today, never
--      stored. Already read by placeFitsDate (rule R3, creation-place pickers) and saveCreationStep.
--   2. Only Pem decides (QrLabels.md §11, 2026-11-28): a signed-in non-admin may not create a studio, turn a place
--      into one, or change a place's dates (trigger, 42501). No auth.uid() (service role, migrations) passes.
--   3. make_studio — an address becomes a studio: one studio place inside the address (copies its town / country /
--      street / coordinates), its dates, and if asked a work_period pointing at it. All or nothing.
--   4. set_place_active — a studio's dates (Tooreeney, Waterford: past dates Pem enters).
-- Both doors answer the truth (principle 3): a refusal names its reason, « unchanged » when nothing changed.
-- Grants: execute to authenticated only; both check is_admin() first. place keeps RLS place_team_all.

-- 1. The column pair ----------------------------------------------------------------------------------------------
alter table public.place
  add column if not exists valid_from date,
  add column if not exists valid_to   date;

alter table public.place drop constraint if exists place_valid_range_ck;
alter table public.place
  add constraint place_valid_range_ck
  check (valid_from is null or valid_to is null or valid_from <= valid_to);

comment on column public.place.valid_from is 'First day the place was in use (null = unknown / always). Active studios + R3 place-vs-date. Admin only.';
comment on column public.place.valid_to   is 'Last day the place was in use (null = still in use). Active studios + R3 place-vs-date. Admin only.';

-- 2. Only Pem ------------------------------------------------------------------------------------------------------
create or replace function public.place_studio_admin()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.kind = 'studio' and (tg_op = 'INSERT' or old.kind is distinct from 'studio') then
    raise exception 'studio_admin_only' using errcode = '42501', hint = 'Seul Pem crée un atelier.';
  end if;
  if tg_op = 'INSERT' and (new.valid_from is not null or new.valid_to is not null) then
    raise exception 'place_dates_admin_only' using errcode = '42501', hint = 'Seul Pem fixe les dates d''un lieu.';
  end if;
  if tg_op = 'UPDATE' and (new.valid_from is distinct from old.valid_from or new.valid_to is distinct from old.valid_to) then
    raise exception 'place_dates_admin_only' using errcode = '42501', hint = 'Seul Pem fixe les dates d''un lieu.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_place_studio_admin on public.place;
create trigger trg_place_studio_admin
  before insert or update of kind, valid_from, valid_to on public.place
  for each row execute function public.place_studio_admin();

revoke all on function public.place_studio_admin() from public, anon, authenticated;

-- 3. make_studio ---------------------------------------------------------------------------------------------------
create or replace function public.make_studio(
  p_address_id  bigint,
  p_name        text,
  p_code        text default null,
  p_from        date default null,
  p_until       date default null,
  p_period_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  a        record;
  v_name   text := btrim(coalesce(p_name, ''));
  v_code   text := nullif(upper(regexp_replace(btrim(coalesce(p_code, '')), '\s+', '-', 'g')), '');
  v_pname  text := nullif(btrim(coalesce(p_period_name, '')), '');
  v_exist  record;
  v_studio record;
  v_period record;
begin
  if not public.is_admin() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  select p.id, p.kind, p.town, p.country, p.address, p.postcode, p.latitude, p.longitude, p.archived_at
    into a from public.place p where p.id = p_address_id for update;
  if not found or a.archived_at is not null or a.kind is distinct from 'address' then
    return jsonb_build_object('refused', 'not_address');
  end if;
  select s.id, s.name into v_exist from public.place s
   where s.parent_id = a.id and s.kind = 'studio' and s.archived_at is null
   order by s.id limit 1;
  if found then
    return jsonb_build_object('refused', 'already_studio', 'studio_id', v_exist.id, 'studio_name', v_exist.name);
  end if;
  if v_name = '' or length(v_name) > 120 then
    return jsonb_build_object('refused', 'bad_name');
  end if;
  if v_code is not null and not (v_code ~ '^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*$' and length(v_code) <= 16) then
    return jsonb_build_object('refused', 'bad_code');
  end if;
  if v_code is not null and exists (select 1 from public.place c where lower(c.code) = lower(v_code) and c.archived_at is null) then
    return jsonb_build_object('refused', 'code_taken');
  end if;
  if p_from is not null and p_until is not null and p_until < p_from then
    return jsonb_build_object('refused', 'bad_range');
  end if;
  if v_pname is not null and p_from is null then
    return jsonb_build_object('refused', 'period_needs_start');
  end if;
  if v_pname is not null and length(v_pname) > 120 then
    return jsonb_build_object('refused', 'bad_period_name');
  end if;

  insert into public.place (name, kind, parent_id, code, town, country, address, postcode, latitude, longitude, valid_from, valid_to)
  values (v_name, 'studio', a.id, v_code, a.town, a.country, a.address, a.postcode, a.latitude, a.longitude, p_from, p_until)
  returning id, name, kind, parent_id, code, valid_from, valid_to into v_studio;

  if v_pname is not null then
    insert into public.work_period (name, start_on, end_on, start_year, end_year, default_place_id)
    values (v_pname, p_from, p_until, extract(year from p_from)::int, extract(year from p_until)::int, v_studio.id)
    returning id, name, start_on, end_on, default_place_id into v_period;
  end if;

  return jsonb_build_object(
    'studio', to_jsonb(v_studio),
    'period', case when v_pname is null then null else to_jsonb(v_period) end
  );
end;
$$;

revoke all on function public.make_studio(bigint, text, text, date, date, text) from public, anon;
grant execute on function public.make_studio(bigint, text, text, date, date, text) to authenticated;

-- 4. set_place_active ----------------------------------------------------------------------------------------------
create or replace function public.set_place_active(p_id bigint, p_from date, p_until date)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  s      record;
  v_row  record;
begin
  if not public.is_admin() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  select p.id, p.kind, p.valid_from, p.valid_to, p.archived_at into s from public.place p where p.id = p_id for update;
  if not found or s.archived_at is not null then
    return jsonb_build_object('refused', 'not_found');
  end if;
  if s.kind is distinct from 'studio' then
    return jsonb_build_object('refused', 'not_studio');
  end if;
  if p_from is not null and p_until is not null and p_until < p_from then
    return jsonb_build_object('refused', 'bad_range');
  end if;
  if s.valid_from is not distinct from p_from and s.valid_to is not distinct from p_until then
    return jsonb_build_object('unchanged', true);
  end if;
  update public.place set valid_from = p_from, valid_to = p_until where id = p_id
  returning id, name, kind, parent_id, code, valid_from, valid_to into v_row;
  return jsonb_build_object('place', to_jsonb(v_row));
end;
$$;

revoke all on function public.set_place_active(bigint, date, date) from public, anon;
grant execute on function public.set_place_active(bigint, date, date) to authenticated;
