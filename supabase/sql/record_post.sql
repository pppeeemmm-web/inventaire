-- record_post — record an Instagram (or other) post by hand, one door (FreezeSteps.md step 9, MasterPlan §11).
-- Pem 2026-11-29 « GO, both SQL OK ». Idempotent; proved on a throwaway Postgres before live.
--
-- Home: the existing `oeuvre_broadcasts` (one row per work per platform — live key UNIQUE (oeuvre_id, platform),
-- which the Make routes /api/inventory/broadcast/{queue,confirm,feed} rely on and which stays). A post with several
-- works writes one row per work, all or nothing:
--   · no row for (work, platform)      → insert, status 'posted'
--   · a 'queued' row (Make's lock)     → that row becomes 'posted' with the link (Make's confirm would do the same)
--   · a 'posted' row                   → refused: « already recorded » with the link it holds (nothing written)
-- metadata.source = 'manual' (+ recorded_by). Make keeps writing through its routes with the service key, unchanged.
--
-- Also: UNIQUE (oeuvre_id, external_url) where a link is set — the same link is never recorded twice for a work.
-- Live 2026-11-29: 2 rows, no duplicate (work, link).

create unique index if not exists oeuvre_broadcasts_oeuvre_url_key
  on public.oeuvre_broadcasts (oeuvre_id, external_url)
  where external_url is not null;

create or replace function public.record_post(
  p_url text,
  p_platform text,
  p_posted_on date,
  p_works integer[],
  p_caption text default null
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
  v_platform text := lower(regexp_replace(btrim(coalesce(p_platform, '')), '[^a-zA-Z0-9_-]', '', 'g'));
  v_caption text := nullif(btrim(coalesce(p_caption, '')), '');
  v_works integer[];
  v_at timestamptz;
  v_missing integer[];
  v_taken jsonb;
  v_ids uuid[];
begin
  if not public.is_team() then
    raise exception 'record_post: team only' using errcode = '42501';
  end if;

  if v_url is null then
    return jsonb_build_object('ok', false, 'reason', 'url_required');
  end if;
  if v_url !~* '^https?://[^\s/]+\.[^\s]+$' or length(v_url) > 2000 then
    return jsonb_build_object('ok', false, 'reason', 'url_invalid');
  end if;
  if v_platform = '' or length(v_platform) > 64 then
    return jsonb_build_object('ok', false, 'reason', 'platform_required');
  end if;
  if p_posted_on is null then
    return jsonb_build_object('ok', false, 'reason', 'date_required');
  end if;
  if p_posted_on > (now() at time zone 'Europe/Paris')::date then
    return jsonb_build_object('ok', false, 'reason', 'date_future');
  end if;
  if v_caption is not null and length(v_caption) > 2200 then
    return jsonb_build_object('ok', false, 'reason', 'caption_too_long');
  end if;

  select coalesce(array_agg(distinct w order by w), '{}') into v_works
  from unnest(coalesce(p_works, '{}')) as w where w is not null;
  if cardinality(v_works) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'works_required');
  end if;
  if cardinality(v_works) > 50 then
    return jsonb_build_object('ok', false, 'reason', 'too_many_works');
  end if;

  select coalesce(array_agg(w order by w), '{}') into v_missing
  from unnest(v_works) as w
  where not exists (select 1 from "Oeuvres" o where o."OeuvreID" = w and o.deleted_at is null);
  if cardinality(v_missing) > 0 then
    return jsonb_build_object('ok', false, 'reason', 'work_missing', 'works', to_jsonb(v_missing));
  end if;

  -- Already posted on this platform (or this very link already recorded for the work): refuse by name.
  select jsonb_agg(jsonb_build_object('work', b.oeuvre_id, 'url', b.external_url, 'same_url', b.external_url = v_url)
                   order by b.oeuvre_id)
    into v_taken
  from public.oeuvre_broadcasts b
  where b.oeuvre_id = any (v_works)
    and ((b.platform = v_platform and b.status = 'posted') or b.external_url = v_url);
  if v_taken is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_recorded', 'taken', v_taken);
  end if;

  -- Today → now; an earlier day → noon that day in Paris (the day is what Pem knows).
  v_at := case
    when p_posted_on = (now() at time zone 'Europe/Paris')::date then now()
    else (p_posted_on::timestamp + time '12:00') at time zone 'Europe/Paris'
  end;

  begin
    with up as (
      update public.oeuvre_broadcasts b
         set status = 'posted',
             external_url = v_url,
             broadcast_at = v_at,
             caption_final = v_caption,
             queued_at = null,
             metadata = coalesce(b.metadata, '{}'::jsonb)
                        || jsonb_build_object('source', 'manual', 'recorded_by', auth.uid())
       where b.oeuvre_id = any (v_works) and b.platform = v_platform and b.status = 'queued'
      returning b.id, b.oeuvre_id
    ), ins as (
      insert into public.oeuvre_broadcasts (oeuvre_id, platform, status, external_url, broadcast_at, caption_final, metadata)
      select w, v_platform, 'posted', v_url, v_at, v_caption,
             jsonb_build_object('source', 'manual', 'recorded_by', auth.uid())
      from unnest(v_works) as w
      where not exists (select 1 from public.oeuvre_broadcasts b where b.oeuvre_id = w and b.platform = v_platform)
      returning id, oeuvre_id
    )
    select array_agg(id) into v_ids from (select id from up union all select id from ins) s;
  exception when unique_violation then
    -- Someone (Make) wrote the same work at the same moment: nothing from this call is kept.
    return jsonb_build_object('ok', false, 'reason', 'already_recorded', 'taken', '[]'::jsonb);
  end;

  if coalesce(cardinality(v_ids), 0) <> cardinality(v_works) then
    raise exception 'record_post: wrote % of % works', coalesce(cardinality(v_ids), 0), cardinality(v_works);
  end if;

  return jsonb_build_object('ok', true, 'ids', to_jsonb(v_ids), 'works', to_jsonb(v_works),
                            'platform', v_platform, 'url', v_url, 'broadcast_at', v_at);
end;
$$;

revoke all on function public.record_post(text, text, date, integer[], text) from public, anon;
grant execute on function public.record_post(text, text, date, integer[], text) to authenticated;

comment on function public.record_post(text, text, date, integer[], text) is
  'Record a post by hand (FreezeSteps step 9): one oeuvre_broadcasts row per work, all or nothing; team only; refuses a work already posted on that platform or the same link twice.';
