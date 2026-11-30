-- « À faire » v2 — three fixes from the flow review of 2026-11-30 (reminders_todo.sql is live; run this after it).
-- 1. todo_list kept only Pipeline reminders WITH a process (inner join): reminders written with no process (voice-note
--    follow-ups, field-inbox routing, order custody / cooling-off) vanished from the card. Now a left join; such a row
--    has process_id / process_name null. Each row also carries its Journal line's day (`entry_day`), so the card can open it.
-- 2. reminder_add copied a PRIVATE line's text into studio_task, which every team member reads: a reminder now goes only
--    on a line the team can see (refused « private » otherwise).
-- 3. A reminder is its Journal line: deleting the line (or purging a Test line) now deletes its reminder instead of
--    leaving an open reminder with no line (FK on delete cascade, was set null).
-- Safe to run twice.

-- ═════════ 3. FK: the line goes, its reminder goes ═════════
alter table public.studio_task drop constraint if exists studio_task_journal_entry_id_fkey;
alter table public.studio_task
  add constraint studio_task_journal_entry_id_fkey foreign key (journal_entry_id)
  references public.journal_entry(id) on delete cascade;

-- ═════════ 2. reminder_add: team lines only ═════════
create or replace function public.reminder_add(p_text text default null, p_due date default null,
                                               p_for_contact integer default null, p_entry bigint default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid   uuid := auth.uid();
  v_text  text := left(btrim(coalesce(p_text, '')), 500);
  v_for   uuid;
  v_entry bigint;
  v_body  text;
  v_vis   text;
  v_task  public.studio_task;
begin
  if v_uid is null or not is_team() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_for := reminder_for_user(p_for_contact);

  if p_entry is not null then
    select e.id, e.body, e.visibility into v_entry, v_body, v_vis from public.journal_entry e
     where e.id = p_entry and (e.visibility = 'team' or e.author_id = v_uid) and e.hidden_at is null;
    if v_entry is null then
      raise exception 'not_found' using errcode = 'P0002', detail = 'entry';
    end if;
    if v_vis <> 'team' then
      raise exception 'private' using errcode = '42501', detail = 'a reminder is read by the team: not on a private line';
    end if;
    if exists (select 1 from public.studio_task s where s.kind = 'rappel' and s.journal_entry_id = v_entry and s.completed_at is null) then
      raise exception 'exists' using errcode = '23505', detail = 'open reminder on this line';
    end if;
    if v_text = '' then v_text := left(btrim(v_body), 500); end if;
  else
    if v_text = '' then
      raise exception 'empty' using errcode = '22023';
    end if;
    insert into public.journal_entry (kind, body, provenance, verification, visibility, author_id)
      values ('note', v_text, 'typed', 'verified', 'team', v_uid)
      returning id into v_entry;
  end if;

  insert into public.studio_task (kind, action, status, due_at, author_id, for_user_id, journal_entry_id)
    values ('rappel', v_text, 'active',
            case when p_due is null then null else (p_due::timestamp + time '12:00') at time zone 'Europe/Paris' end,
            v_uid, nullif(v_for, v_uid), v_entry)
    returning * into v_task;

  return reminder_row(v_task);
end;
$$;

-- ═════════ 1. todo_list: Pipeline reminders with or without a process; the line's day ═════════
create or replace function public.todo_list(p_filter text default 'all', p_limit integer default 100)
returns jsonb
language sql
stable
security invoker
set search_path to 'public'
as $$
  with today as (select (now() at time zone 'Europe/Paris')::date d),
  r as (
    select 'rappel'::text source, t.id::text id, t.action text, (t.due_at at time zone 'Europe/Paris')::date due,
           coalesce(t.for_user_id, t.author_id) for_user_id, t.author_id, t.journal_entry_id entry_id, e.event_on entry_day,
           null::uuid process_id, null::text process_name
      from public.studio_task t left join public.journal_entry e on e.id = t.journal_entry_id
     where t.kind = 'rappel' and t.completed_at is null
    union all
    select 'pipeline', s.id::text, s.message, s.remind_at, null, null, null, null, p.id, p.nom
      from public.suivi_reminder s left join public.suivi_process p on p.id = s.process_id
     where not coalesce(s.lu, false)
  ),
  f as (
    select r.*, case
             when r.due is null then 'none'
             when r.due < (select d from today) then 'late'
             when r.due = (select d from today) then 'today'
             when r.due = (select d from today) + 1 then 'tomorrow'
             when r.due <= (select d from today) + 6 then 'week'
             else 'later' end as grp
      from r
     where case coalesce(p_filter, 'all')
             when 'me' then r.source = 'pipeline' or r.for_user_id = auth.uid()
             when 'given' then r.source = 'rappel' and r.author_id = auth.uid() and r.for_user_id <> auth.uid()
             when 'pipe' then r.source = 'pipeline'
             else true end
  )
  select jsonb_build_object(
    'counts', (select jsonb_build_object(
                 'open', count(*), 'late', count(*) filter (where grp = 'late'), 'today', count(*) filter (where grp = 'today'),
                 'tomorrow', count(*) filter (where grp = 'tomorrow'), 'week', count(*) filter (where grp = 'week'),
                 'later', count(*) filter (where grp = 'later'), 'none', count(*) filter (where grp = 'none')) from f),
    'rows', coalesce((select jsonb_agg(to_jsonb(x)) from (
                 select f.* from f order by f.due nulls last, f.text limit least(greatest(coalesce(p_limit, 100), 1), 500)) x), '[]'::jsonb));
$$;

revoke execute on function public.reminder_add(text, date, integer, bigint) from public, anon;
revoke execute on function public.todo_list(text, integer) from public, anon;
grant execute on function public.reminder_add(text, date, integer, bigint) to authenticated;
grant execute on function public.todo_list(text, integer) to authenticated;
