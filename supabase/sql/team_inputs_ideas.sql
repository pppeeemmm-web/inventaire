-- Team inputs, part 2 (design docs/archive/design/2026-11-29/TeamInputs.md §10). LIVE 2026-11-29 on Pem's OK of these exact
-- statements (« Yes, apply both », A and B together), proven first on the throwaway Docker copy; applied without the
-- begin / commit lines. Checked after: 31 / 31 ideas still shown to the team; journal_scale md5 now 207c9643….
-- A. An idea a team member plants waits with its first moment.
-- B. Day counts (journal_scale) agree with the day read: the author's own waiting / refused input counts on its day for
--    them (it shows to them), and a team scan's stand-in entry (`document_id`) is not counted as a note (its card is the
--    scan's; scans are not counted by journal_scale).
-- Rule: an idea a team member plants waits with its first moment. Pem (admin) and its planter see it at once; the rest of
-- the team sees it once one of its moments is in the stream (accepted) with its link to the idea confirmed. Accepting the
-- planter's moment confirms that link (the door decideTeamInput), so one « Accepter » brings in both.
-- Live check 29/11: 31 ideas, 1 planted by a non-admin — it already has a confirmed moment, so nothing that exists is hidden.
-- Live body read 29/11: concept_select = « is_team() » (roles authenticated).

begin;

do $$
begin
  if (select qual from pg_policies where schemaname = 'public' and tablename = 'concept' and policyname = 'concept_select') <> 'is_team()' then
    raise exception 'concept_select changed since 2026-11-29: re-read before applying';
  end if;
end $$;

create or replace function public._concept_shown(p_concept uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (
    select 1 from public.concept c
    where c.id = p_concept
      and (c.created_by is null
           or exists (select 1 from public."Contact" k where k.auth_user_id = c.created_by and k.is_admin)
           or exists (select 1 from public.journal_entry_link l
                        join public.journal_entry e on e.id = l.entry_id
                       where l.concept_id = c.id and l.validated_at is not null and l.rejected_at is null
                         and e.review is null and e.hidden_at is null)))
$$;
revoke all on function public._concept_shown(uuid) from public, anon;
grant execute on function public._concept_shown(uuid) to authenticated;

drop policy concept_select on public.concept;
create policy concept_select on public.concept for select to authenticated using (
  is_team() and (is_admin() or created_by = (select auth.uid()) or _concept_shown(id))
);

-- B. journal_scale, rebuilt from its live body (md5 0ea1ef428d2e51b8ce47fca5363e8fd6, read 29/11 = team_inputs.sql S6).
do $$
begin
  if md5(pg_get_functiondef('public.journal_scale(date,integer,text)'::regprocedure)) <> '0ea1ef428d2e51b8ce47fca5363e8fd6' then
    raise exception 'journal_scale changed since 2026-11-29: re-read before applying';
  end if;
end $$;

create or replace function public.journal_scale(p_before date default null::date, p_limit integer default 14, p_grain text default 'day'::text)
 returns table(bucket date, entries integer, voices integer, photos integer, remarks integer, creation integer, proposals integer)
 language sql
 stable
 set search_path to 'public'
as $function$
  with src as (
    select e.event_on as d, case when e.photo_id is null and e.document_id is null then 1 else 0 end as e, 0 as v, 0 as p, 0 as r, 0 as c,
      (select count(*) from journal_entry_link l
        where l.entry_id = e.id and l.proposed_by = 'ai' and l.validated_at is null and l.rejected_at is null)::int as s
    from journal_entry e
    where e.corrects_id is null and e.hidden_at is null
      and (e.review is null or e.review = 'parked' or e.author_id = (select auth.uid()))
    union all
    select (v.created_at at time zone 'Europe/Paris')::date, 0, 1, 0, 0, 0, 0
    from voice_note v
    where not exists (select 1 from journal_entry e where e.voice_note_id = v.id)
    union all
    select p.day, 0, 0, 1, 0, 0, 0 from inspiration_photo p
    where p.hidden_at is null
      and not exists (select 1 from journal_entry e
                      where e.photo_id = p.id and e.corrects_id is null and e.review in ('pending', 'refused')
                        and e.author_id is distinct from (select auth.uid()))
    union all
    select (n.created_at at time zone 'Europe/Paris')::date, 0, 0, 0, 1, 0, 0 from note_line n where n.discarded_at is null
    union all
    select (k.created_at at time zone 'Europe/Paris')::date, 0, 0, 0, 0, 1, 0 from kaizen_item k where k.section = 'creation'
  ),
  b as (
    select (case p_grain
              when 'month' then date_trunc('month', d)
              when 'year' then date_trunc('year', d)
              else d end)::date as bucket,
           e, v, p, r, c, s
    from src
  )
  select bucket, sum(e)::int, sum(v)::int, sum(p)::int, sum(r)::int, sum(c)::int, sum(s)::int
  from b
  where p_before is null or bucket < p_before
  group by bucket
  order by bucket desc
  limit least(greatest(coalesce(p_limit, 14), 1), 400)
$function$;

commit;
