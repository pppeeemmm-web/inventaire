-- Test for works_in_boxes.sql — throwaway Postgres only, NEVER live:
--   createdb wib_test; psql -d wib_test -v ON_ERROR_STOP=1 -f works_in_boxes.test.sql   (from supabase/sql/)
-- Minimal copies of the live shapes (2026-11-29): place, contact_place, Oeuvres (columns used), oeuvre_stage_key,
-- place_in_studio and oeuvre_location_by_stage (live bodies, so the md5 guard passes), the live trigger column list.

do $$ begin create role anon; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

create table public.place (id bigint primary key, name text not null, kind text not null, parent_id bigint references public.place(id),
  archived_at timestamptz);
create table public.contact_place (id bigint generated always as identity primary key, contact_id int, place_id bigint,
  label text, position smallint, until date);
create table public."Oeuvres" ("OeuvreID" int primary key, "Titre" text, "statusId" int, "Catalogué" boolean, "NeedsPhotograph" boolean,
  fate text, "LocalisationID" int, place_id bigint references public.place(id), home_place_id bigint references public.place(id));

CREATE OR REPLACE FUNCTION public.oeuvre_stage_key(status integer, catalogued boolean, needs_photo boolean)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select case
    when status = 1 then 'atelier'
    when status = 2 and (not coalesce(catalogued, false) or coalesce(needs_photo, false)) then 'atelier'
    when status in (2, 3, 4, 6, 11) then 'principal'
    else null
  end
$function$;

CREATE OR REPLACE FUNCTION public.place_in_studio(p_id bigint)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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

CREATE OR REPLACE FUNCTION public.oeuvre_location_by_stage()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  holder        int := new."LocalisationID";
  stage_new     text;
  stage_changed boolean;
  picked        boolean;
  want          bigint;
begin
  if holder is distinct from 13 then
    if new.place_id is null and holder is not null then
      select min(c.place_id) into want
        from contact_place c join place p on p.id = c.place_id
       where c.contact_id = holder and c.until is null and p.archived_at is null
      having count(distinct c.place_id) = 1;
      new.place_id := want;
    end if;
    return new;
  end if;

  stage_new := oeuvre_stage_key(new."statusId", new."Catalogué", new."NeedsPhotograph");
  if stage_new is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    stage_changed := true;
    picked := new.place_id is not null;
  else
    stage_changed := old."LocalisationID" is distinct from 13
      or stage_new is distinct from oeuvre_stage_key(old."statusId", old."Catalogué", old."NeedsPhotograph");
    picked := new.place_id is not null and new.place_id is distinct from old.place_id;
  end if;

  if (stage_changed and not picked) or new.place_id is null then
    select c.place_id into want
      from contact_place c join place p on p.id = c.place_id
     where c.contact_id = 13 and c.until is null and c.label ilike stage_new and p.archived_at is null
     order by c.position nulls last, c.id
     limit 1;
    if want is not null and (new.place_id is null or not exists (
      with recursive up as (
        select p.id, p.parent_id from place p where p.id = new.place_id
        union all
        select p.id, p.parent_id from place p join up on p.id = up.parent_id
      )
      select 1 from up where up.id = want
    )) then
      new.place_id := want;
    end if;
  end if;

  return new;
end;
$function$;
create trigger trg_oeuvre_location_by_stage before insert or update of "statusId", "Catalogué", "NeedsPhotograph", "LocalisationID", place_id, fate
  on public."Oeuvres" for each row execute function public.oeuvre_location_by_stage();

-- 1 MRS studio › 2 zone › 3 shelf › 4 box ; 5 TOO studio (not linked to Pem) › 6 box ; 20 Pem's « principal » address.
insert into public.place values (1, 'Marseille', 'studio', null, null), (2, 'Coin broyage', 'zone', 1, null),
  (3, 'Étagère 3', 'furniture', 2, null), (4, 'MRS-1-3', 'container', 3, null),
  (5, 'Tooreeney', 'studio', null, null), (6, 'TOO-1', 'container', 5, null), (20, 'Rue X', 'address', null, null);
insert into public.contact_place (contact_id, place_id, label, position) values (13, 1, 'atelier', 1), (13, 20, 'principal', 2);

-- The rule before the change: a box at Tooreeney is undone by a stage change (the bug).
insert into public."Oeuvres" values (900, 't', 1, false, false, null, 13, 6, null);
update public."Oeuvres" set "statusId" = 3, "Catalogué" = true where "OeuvreID" = 900;
do $$ begin assert (select place_id from public."Oeuvres" where "OeuvreID" = 900) = 20, 'before: box undone (the bug)'; end $$;

\i works_in_boxes.sql

do $$
begin
  -- A. Boxes stay through a stage change.
  insert into public."Oeuvres" values (1, 'a', 1, false, false, null, 13, 6, null),   -- box at Tooreeney
                                      (2, 'b', 1, false, false, null, 13, 5, null),   -- top of Tooreeney
                                      (3, 'c', 1, false, false, null, 13, 4, null),   -- box at Marseille
                                      (4, 'd', 1, false, false, null, 13, 2, null);   -- zone at Marseille
  update public."Oeuvres" set "statusId" = 3, "Catalogué" = true where "OeuvreID" in (1, 2, 3, 4);
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 1) = 6, 'A: box at Tooreeney kept';
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 2) = 20, 'A: top of a studio follows the artist';
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 3) = 4, 'A: box at Marseille kept';
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 4) = 2, 'A: zone kept';
  -- Insert straight into a box: kept.
  insert into public."Oeuvres" values (5, 'e', 3, true, false, null, 13, 6, null);
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 5) = 6, 'A: insert into a box kept';
  -- An archived box is no longer a studio place: the stage rule applies.
  update public.place set archived_at = now() where id = 6;
  update public."Oeuvres" set "statusId" = 1 where "OeuvreID" = 1;
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 1) = 1, 'A: archived box → stage place';
  update public.place set archived_at = null where id = 6;
  -- Another holder: unchanged behaviour (place left alone).
  insert into public."Oeuvres" values (6, 'f', 3, true, false, null, 77, 6, null);
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 6) = 6, 'A: other holder untouched';

  -- B. « Sorti de … ».
  insert into public."Oeuvres" values (10, 'g', 3, true, false, null, 13, 4, null), (11, 'h', 3, true, false, null, 13, 4, null),
    (12, 'i', 3, true, false, null, 13, 4, null), (13, 'j', 1, false, false, null, 13, 4, null), (14, 'k', 3, true, false, null, 13, 4, null);
  -- The door's « Sortir »: both columns in one update → kept.
  update public."Oeuvres" set home_place_id = 4, place_id = 1 where "OeuvreID" in (10, 11, 12, 13, 14);
  assert (select count(*) from public."Oeuvres" where "OeuvreID" between 10 and 14 and home_place_id = 4 and place_id = 1) = 5, 'B: Sortir sets both';
  -- Title edit: kept.
  update public."Oeuvres" set "Titre" = 'g2' where "OeuvreID" = 10;
  assert (select home_place_id from public."Oeuvres" where "OeuvreID" = 10) = 4, 'B: unrelated edit keeps sorti';
  -- The form moves it to an address: cleared.
  update public."Oeuvres" set place_id = 20 where "OeuvreID" = 10;
  assert (select home_place_id from public."Oeuvres" where "OeuvreID" = 10) is null, 'B: form move clears';
  -- Lent through an order (holder ≠ Pem): cleared.
  update public."Oeuvres" set "LocalisationID" = 77, place_id = null where "OeuvreID" = 11;
  assert (select home_place_id from public."Oeuvres" where "OeuvreID" = 11) is null, 'B: holder change clears';
  -- Holder change alone (place untouched): cleared.
  update public."Oeuvres" set "LocalisationID" = 77 where "OeuvreID" = 12;
  assert (select home_place_id from public."Oeuvres" where "OeuvreID" = 12) is null, 'B: holder alone clears';
  -- Stage rule moves an out work (top of studio, update names no place): cleared.
  update public."Oeuvres" set "statusId" = 3, "Catalogué" = true where "OeuvreID" = 13;
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 13) = 20
     and (select home_place_id from public."Oeuvres" where "OeuvreID" = 13) is null, 'B: stage move clears';
  -- The door's « Ranger »: place + home null → back in a box.
  update public."Oeuvres" set place_id = 4, home_place_id = null where "OeuvreID" = 14;
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 14) = 4
     and (select home_place_id from public."Oeuvres" where "OeuvreID" = 14) is null, 'B: Ranger';
  -- Insert with another holder and a home: cleared.
  insert into public."Oeuvres" values (15, 'l', 3, true, false, null, 77, 20, 4);
  assert (select home_place_id from public."Oeuvres" where "OeuvreID" = 15) is null, 'B: insert other holder clears';

  raise notice 'works_in_boxes.test.sql: all checks passed';
end $$;

-- The md5 guard stops on a changed body.
select md5(pg_get_functiondef('public.oeuvre_location_by_stage()'::regprocedure)) as new_md5;
select has_function_privilege('authenticated', 'public.oeuvre_home_place_clear()', 'execute') as auth_exec;
