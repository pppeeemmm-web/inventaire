-- LIVE 2026-11-28 (Pem « Yes, apply both », migration `place_works`). The tidy-up session's door (docs/archive/design/2026-11-28/QrLabels.md §14; Places.md §5 `placeWorks`).
-- Proven on a throwaway Postgres with place_works.test.sql and on the stress copy (rolled back) before it went live.
--
-- One call = one batch of scans (from the phone, maybe sent late after a cellar without signal). One answer per line
-- (principle 3): moved · already_there · taken_out · already_out · refused (+ reason). Rules here, not in the screen
-- (principle 1):
--   • team only (is_team); a team member's scan moves the work at once (Pem 2026-11-28 « at once »), not through review;
--   • the target is a live place of the studio tree (place_in_studio, the Stock rule);
--   • only works held by Pem (LocalisationID 13, as oeuvre_location_by_stage) and not in the bin — a work out with
--     someone else moves through an order;
--   • « moved meanwhile »: if someone else changed the work's place after the scan time (oeuvre_versions keeps the
--     row before each change, who and when), the old scan is refused — it never overwrites a newer move;
--   • « Sortir » (place_id null): home_place_id := the box it leaves, place_id := that box's studio (« sorti de … »);
--     « Ranger » clears home_place_id (the work has a place again).
-- Each move is one version of the work through the existing trigger (snapshot_oeuvre: who = the caller).
-- Readers of what it writes (Oeuvres.place_id / home_place_id): QrLabels.md §14 flow trace.
-- rows: [{ "line": "<uuid from the phone>", "work_id": 1234, "place_id": 101 | null, "scanned_at": "<iso>" }, …]

create or replace function public.place_works(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_me     uuid := auth.uid();
  v_out    jsonb := '[]'::jsonb;
  r        record;
  w        record;
  v_at     timestamptz;
  v_studio bigint;
  v_by     uuid;
begin
  if not public.is_team() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 500 then
    return jsonb_build_object('refused', 'bad_rows');
  end if;

  for r in
    select x.line, x.work_id, x.place_id, x.scanned_at
      from jsonb_to_recordset(p_rows) as x(line text, work_id int, place_id bigint, scanned_at timestamptz)
     order by x.scanned_at nulls last, x.line
  loop
    -- A clock ahead of the server, or no time: the scan counts as now.
    v_at := least(coalesce(r.scanned_at, clock_timestamp()), clock_timestamp());

    select o."OeuvreID" as id, o.place_id, o.home_place_id, o."LocalisationID" as holder, o.deleted_at
      into w from public."Oeuvres" o where o."OeuvreID" = r.work_id for update;
    if not found or w.deleted_at is not null then
      v_out := v_out || jsonb_build_object('line', r.line, 'work_id', r.work_id, 'outcome', 'refused', 'reason', 'no_work');
      continue;
    end if;
    if w.holder is distinct from 13 then
      v_out := v_out || jsonb_build_object('line', r.line, 'work_id', r.work_id, 'outcome', 'refused', 'reason', 'not_held_by_pem');
      continue;
    end if;
    if r.place_id is not null and not public.place_in_studio(r.place_id) then
      v_out := v_out || jsonb_build_object('line', r.line, 'work_id', r.work_id, 'outcome', 'refused', 'reason', 'place_not_studio');
      continue;
    end if;

    -- Already as asked (also a line sent twice): say so, change nothing.
    if r.place_id is not null and w.place_id = r.place_id and w.home_place_id is null then
      v_out := v_out || jsonb_build_object('line', r.line, 'work_id', r.work_id, 'outcome', 'already_there', 'place_id', w.place_id);
      continue;
    end if;
    if r.place_id is null and w.home_place_id is not null then
      v_out := v_out || jsonb_build_object('line', r.line, 'work_id', r.work_id, 'outcome', 'already_out', 'home_place_id', w.home_place_id);
      continue;
    end if;

    -- Moved by someone else after the scan? Each version holds the row before a change; the row after it is the next
    -- version's snapshot, or the live row for the last one.
    select v.changed_by into v_by
      from (
        select ov.changed_at, ov.changed_by, ov.id,
               ov.snapshot ->> 'place_id' as before,
               coalesce(lead(ov.snapshot ->> 'place_id') over (order by ov.changed_at, ov.id), w.place_id::text) as after
          from public.oeuvre_versions ov
         where ov.oeuvre_id = w.id
      ) v
     where v.changed_at > v_at and v.before is distinct from v.after and v.changed_by is distinct from v_me
     order by v.changed_at desc, v.id desc
     limit 1;
    if found then
      v_out := v_out || jsonb_build_object('line', r.line, 'work_id', r.work_id, 'outcome', 'refused', 'reason', 'moved_meanwhile',
                                           'place_id', w.place_id, 'moved_by', v_by);
      continue;
    end if;

    if r.place_id is not null then
      update public."Oeuvres" set place_id = r.place_id, home_place_id = null where "OeuvreID" = w.id;
      v_out := v_out || jsonb_build_object('line', r.line, 'work_id', r.work_id, 'outcome', 'moved',
                                           'place_id', r.place_id, 'was', w.place_id);
    else
      if w.place_id is null or not public.place_in_studio(w.place_id) then
        v_out := v_out || jsonb_build_object('line', r.line, 'work_id', r.work_id, 'outcome', 'refused', 'reason', 'not_in_a_studio_place');
        continue;
      end if;
      with recursive up as (
        select pl.id, pl.parent_id, pl.kind, 0 as depth from public.place pl where pl.id = w.place_id
        union all
        select q.id, q.parent_id, q.kind, up.depth + 1 from public.place q join up on q.id = up.parent_id
         where up.kind <> 'studio' and up.depth < 20
      )
      select up.id into v_studio from up where up.kind = 'studio' limit 1;
      update public."Oeuvres" set home_place_id = w.place_id, place_id = v_studio where "OeuvreID" = w.id;
      v_out := v_out || jsonb_build_object('line', r.line, 'work_id', r.work_id, 'outcome', 'taken_out',
                                           'home_place_id', w.place_id, 'place_id', v_studio);
    end if;
  end loop;

  return jsonb_build_object('rows', v_out);
end;
$$;

comment on function public.place_works(jsonb) is
  'Tidy-up session door (QrLabels.md §14): a batch of scans into / out of studio places; one answer per line.';

revoke all on function public.place_works(jsonb) from public, anon;
grant execute on function public.place_works(jsonb) to authenticated;
