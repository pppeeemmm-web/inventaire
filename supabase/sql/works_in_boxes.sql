-- LIVE 2026-11-29 (migration `works_in_boxes`, Pem « apply works_in_boxes.sql »). Works in boxes (docs/archive/design/2026-11-28/WorksInBoxes.md §4, Pem 2026-11-28/29). Two rules on Oeuvres:
--
--   A. The stage rule keeps a box. `oeuvre_location_by_stage` moves a work of Pem's to Pem's place labelled for its
--      stage (« atelier » / « principal ») unless it already sits inside that place's tree. A work placed in a zone, a
--      piece of furniture or a box of ANY studio tree (place_in_studio, not the studio itself) now stays where it is.
--      A work at the top of a studio still moves as today (Pem: « works follow the artist if they are not sold »).
--   B. « Sorti de … » never goes stale. New BEFORE trigger `trg_oeuvre_m_home_place_clear` clears home_place_id when
--      the holder is not Pem (LocalisationID ≠ 13), or when place_id changes while home_place_id is left as it was
--      (orders, the form, batch edit, version restore of the place only, the stage rule). The scan door `place_works`
--      sets / clears home_place_id itself in the same update, so it is not affected.
--      Name chosen so it fires after trg_oeuvre_location_by_stage (BEFORE triggers run in name order) and before
--      trg_zz_oeuvre_history; oeuvre_version_snap keeps the row before, as today.
--
-- Built from the live body of oeuvre_location_by_stage (md5 checked below: stops if it changed since 2026-11-29).
-- Proof: works_in_boxes.test.sql on a throwaway Postgres; the stress copy in a rolled-back transaction.

do $$
begin
  if (select md5(pg_get_functiondef('public.oeuvre_location_by_stage()'::regprocedure)))
     is distinct from 'd43c2e66a599ba17396582dec5fbbcd9' then
    raise exception 'oeuvre_location_by_stage changed since 2026-11-29 — rebuild works_in_boxes.sql from the live body';
  end if;
end $$;

-- A. Live body + one early return (marked « Rule A »).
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

  -- Rule A (works_in_boxes.sql, Pem 2026-11-28): a work placed in a zone, piece of furniture or box of a studio stays.
  if new.place_id is not null
     and exists (select 1 from place p where p.id = new.place_id and p.kind in ('zone', 'furniture', 'container'))
     and place_in_studio(new.place_id) then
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

-- B. « Sorti de … » cleared by every writer but the scan door.
create or replace function public.oeuvre_home_place_clear()
returns trigger
language plpgsql
set search_path to ''
as $$
begin
  if new.home_place_id is null then
    return new;
  end if;
  if new."LocalisationID" is distinct from 13
     or (tg_op = 'UPDATE' and new.place_id is distinct from old.place_id
         and new.home_place_id is not distinct from old.home_place_id) then
    new.home_place_id := null;
  end if;
  return new;
end;
$$;

-- No column list: the stage rule changes place_id inside an update that does not name it.
drop trigger if exists trg_oeuvre_m_home_place_clear on public."Oeuvres";
create trigger trg_oeuvre_m_home_place_clear
  before insert or update on public."Oeuvres"
  for each row execute function public.oeuvre_home_place_clear();

-- Trigger functions are not doors (principle 4).
revoke all on function public.oeuvre_home_place_clear() from public, anon, authenticated;
