-- Test for place_works.sql — throwaway Postgres only, NEVER live:
--   createdb qr_test; psql -d qr_test -v ON_ERROR_STOP=1 -f place_works.test.sql   (from supabase/sql/)
-- Minimal copies of the live shapes it touches (2026-11-28): place, Oeuvres (the columns used), oeuvre_versions,
-- the version trigger (snapshot of the row before, who = auth.uid()), place_in_studio (live body).
create schema if not exists auth;
do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
create or replace function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('t.uid', true), '')::uuid $$;
create or replace function public.is_team() returns boolean language sql stable as $$ select current_setting('t.team', true) = '1' $$;

create table public.place (id bigint primary key, name text not null, kind text not null, parent_id bigint references public.place(id),
  archived_at timestamptz);
create table public."Oeuvres" ("OeuvreID" int primary key, place_id bigint references public.place(id),
  home_place_id bigint references public.place(id), "LocalisationID" int, deleted_at timestamptz);
create table public.oeuvre_versions (id bigint generated always as identity primary key, oeuvre_id int, snapshot jsonb,
  changed_by uuid, changed_at timestamptz not null default clock_timestamp());
create function public.snapshot_oeuvre() returns trigger language plpgsql as $$
begin
  if to_jsonb(new) = to_jsonb(old) then return new; end if;
  insert into public.oeuvre_versions (oeuvre_id, snapshot, changed_by) values (old."OeuvreID", to_jsonb(old), auth.uid());
  return new;
end $$;
create trigger oeuvre_version_snap before update on public."Oeuvres" for each row execute function public.snapshot_oeuvre();

create or replace function public.place_in_studio(p_id bigint)
 returns boolean language sql stable set search_path to '' as $function$
  with recursive up as (
    select pl.id, pl.parent_id, pl.kind, 0 as depth
      from public.place pl
     where pl.id = p_id and pl.archived_at is null and pl.kind in ('studio', 'zone', 'furniture', 'container')
    union all
    select q.id, q.parent_id, q.kind, up.depth + 1
      from public.place q join up on q.id = up.parent_id
     where up.kind <> 'studio' and up.depth < 20 and q.kind in ('studio', 'zone', 'furniture', 'container')
  )
  select exists (select 1 from up where up.kind = 'studio');
$function$;

-- Tree: 1 studio MRS › 2 zone › 3 shelf › 4 box; 9 address › 10 zone (a contact's floor, not studio tree).
insert into public.place values (1, 'Marseille', 'studio', null, null), (2, 'Coin broyage', 'zone', 1, null),
  (3, 'Étagère 3', 'furniture', 2, null), (4, 'Pinceaux', 'container', 3, null),
  (9, 'Rue X', 'address', null, null), (10, '3e étage', 'zone', 9, null);
insert into public."Oeuvres" values (1234, 1, null, 13, null), (1241, 1, null, 13, null), (1250, 1, null, 77, null),
  (1260, 1, null, 13, null);

\i place_works.sql

do $$
declare r jsonb; o jsonb; me text := '00000000-0000-0000-0000-00000000000a'; clara text := '00000000-0000-0000-0000-00000000000c';
  t0 timestamptz := now() - interval '1 hour';
begin
  perform set_config('t.uid', me, true);

  -- Not team → refused, nothing written.
  perform set_config('t.team', '0', true);
  r := public.place_works('[{"line":"a","work_id":1234,"place_id":3}]');
  assert r->>'refused' = 'forbidden', 'forbidden: ' || r;
  perform set_config('t.team', '1', true);

  -- Into the shelf → moved, one version by me.
  r := public.place_works(jsonb_build_array(jsonb_build_object('line','a','work_id',1234,'place_id',3,'scanned_at',t0)));
  o := r->'rows'->0;
  assert o->>'outcome' = 'moved' and (o->>'was')::int = 1, 'moved: ' || r;
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 1234) = 3, 'placed';
  assert (select count(*) from public.oeuvre_versions where oeuvre_id = 1234 and changed_by = me::uuid) = 1, 'one version';

  -- Same line sent again (phone retry) → already_there, no new version.
  r := public.place_works(jsonb_build_array(jsonb_build_object('line','a','work_id',1234,'place_id',3,'scanned_at',t0)));
  assert r->'rows'->0->>'outcome' = 'already_there', 'retry: ' || r;
  assert (select count(*) from public.oeuvre_versions where oeuvre_id = 1234) = 1, 'no extra version';

  -- Clara moves 1241 to the box now; my older scan (t0) of 1241 → refused moved_meanwhile, Clara's move kept.
  perform set_config('t.uid', clara, true);
  update public."Oeuvres" set place_id = 4 where "OeuvreID" = 1241;
  perform set_config('t.uid', me, true);
  r := public.place_works(jsonb_build_array(jsonb_build_object('line','b','work_id',1241,'place_id',3,'scanned_at',t0)));
  o := r->'rows'->0;
  assert o->>'outcome' = 'refused' and o->>'reason' = 'moved_meanwhile' and o->>'moved_by' = clara, 'meanwhile: ' || r;
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 1241) = 4, 'Clara kept';
  -- A scan made after Clara's move (clock ahead of the server → counted as now) → moved.
  r := public.place_works(jsonb_build_array(jsonb_build_object('line','c','work_id',1241,'place_id',3,'scanned_at',now() + interval '1 day')));
  assert r->'rows'->0->>'outcome' = 'moved', 'later scan: ' || r;

  -- My own two lines in one batch, out of order in the list: in (t0+1m) then out (t0+2m) → moved, taken_out.
  r := public.place_works(jsonb_build_array(
    jsonb_build_object('line','e','work_id',1260,'place_id',null,'scanned_at',t0 + interval '2 minutes'),
    jsonb_build_object('line','d','work_id',1260,'place_id',4,'scanned_at',t0 + interval '1 minute')));
  assert r->'rows'->0->>'line' = 'd' and r->'rows'->0->>'outcome' = 'moved', 'ordered in: ' || r;
  assert r->'rows'->1->>'outcome' = 'taken_out', 'own out not blocked: ' || r;
  assert (select home_place_id from public."Oeuvres" where "OeuvreID" = 1260) = 4
     and (select place_id from public."Oeuvres" where "OeuvreID" = 1260) = 1, 'out: home = box, place = studio';
  -- « Sortir » sent again → already_out.
  r := public.place_works(jsonb_build_array(jsonb_build_object('line','e','work_id',1260,'place_id',null,'scanned_at',t0 + interval '2 minutes')));
  assert r->'rows'->0->>'outcome' = 'already_out', 'out retry: ' || r;
  -- Put back → home cleared.
  r := public.place_works(jsonb_build_array(jsonb_build_object('line','f','work_id',1260,'place_id',4)));
  assert r->'rows'->0->>'outcome' = 'moved' and (select home_place_id from public."Oeuvres" where "OeuvreID" = 1260) is null, 'back: ' || r;

  -- Refusals: not Pem's, a contact's floor, an archived box, no such work.
  r := public.place_works('[{"line":"g","work_id":1250,"place_id":3},{"line":"h","work_id":1234,"place_id":10},{"line":"i","work_id":9999,"place_id":3}]');
  assert r->'rows'->0->>'reason' = 'not_held_by_pem', 'holder: ' || r;
  assert r->'rows'->1->>'reason' = 'place_not_studio', 'floor: ' || r;
  assert r->'rows'->2->>'reason' = 'no_work', 'missing: ' || r;
  update public.place set archived_at = now() where id = 4;
  r := public.place_works('[{"line":"j","work_id":1234,"place_id":4}]');
  assert r->'rows'->0->>'reason' = 'place_not_studio', 'archived: ' || r;
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 1250) = 1, 'refused wrote nothing';

  -- Bad input.
  r := public.place_works('{"x":1}');
  assert r->>'refused' = 'bad_rows', 'bad: ' || r;

  raise notice 'place_works.test.sql: all checks passed';
end $$;

-- Grants as proposed.
select has_function_privilege('anon', 'public.place_works(jsonb)', 'execute') as anon_exec,
       has_function_privilege('authenticated', 'public.place_works(jsonb)', 'execute') as auth_exec;
