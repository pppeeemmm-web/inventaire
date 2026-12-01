-- « À faire » — a plain reminder from the Journal or the overview card (Pem 2026-11-30).
-- Design: docs/archive/design/2026-11-30/Reminders.md (scenario + Flow trace) · mockup Reminders.mockup.html.
-- Home: studio_task, kind 'rappel' (PRINCIPLES (map of homes) « any other task »). No new table.
-- A reminder is a Journal line with a date and a person on it: every rappel points to a journal_entry.
-- Doors: reminder_add · reminder_set · reminder_done (write), todo_list (read: rappels + open Pipeline reminders).
-- Kind 'rappel' is written only through its doors: the table policies refuse it from a browser.
-- Moving the one open reminder with no process: reminders_todo_move_loose.sql (its own OK).
-- Safe to run twice.

-- ═════════ A. Schema ═════════
alter table public.studio_task
  add column if not exists for_user_id uuid references auth.users(id),
  add column if not exists journal_entry_id bigint references public.journal_entry(id) on delete set null;

comment on column public.studio_task.for_user_id is 'Rappel: the team member it is for (null = its author).';
comment on column public.studio_task.journal_entry_id is 'Rappel: the Journal line it belongs to.';

create index if not exists studio_task_rappel_open_idx
  on public.studio_task (due_at nulls last)
  where kind = 'rappel' and completed_at is null;
create index if not exists studio_task_rappel_done_idx
  on public.studio_task (completed_at)
  where kind = 'rappel' and completed_at is not null;
create index if not exists studio_task_journal_entry_idx
  on public.studio_task (journal_entry_id) where journal_entry_id is not null;

-- Browser writes keep working for field reports; never for a rappel (its doors are security definer).
drop policy if exists studio_task_team_insert on public.studio_task;
create policy studio_task_team_insert on public.studio_task for insert to authenticated
  with check ((select auth.uid()) is not null and kind <> 'rappel');
drop policy if exists studio_task_team_update on public.studio_task;
create policy studio_task_team_update on public.studio_task for update to authenticated
  using ((select auth.uid()) is not null and kind <> 'rappel')
  with check ((select auth.uid()) is not null and kind <> 'rappel');

-- ═════════ Doors ═════════
-- The team member a reminder is for: a Contact who is on the team and has an account.
create or replace function public.reminder_for_user(p_contact integer)
returns uuid
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare v uuid;
begin
  if p_contact is null then return auth.uid(); end if;
  select c.auth_user_id into v from public."Contact" c
   where c."ContactID" = p_contact and c.is_team_member and c.auth_user_id is not null;
  if v is null then
    raise exception 'not_team' using errcode = '22023', detail = 'for';
  end if;
  return v;
end;
$$;
revoke execute on function public.reminder_for_user(integer) from public, anon, authenticated;

-- Shape of one reminder as every door returns it.
create or replace function public.reminder_row(t public.studio_task)
returns jsonb
language sql
stable
set search_path to 'public'
as $$
  select jsonb_build_object(
    'source', 'rappel', 'id', t.id, 'text', t.action,
    'due', (t.due_at at time zone 'Europe/Paris')::date,
    'for_user_id', coalesce(t.for_user_id, t.author_id), 'author_id', t.author_id,
    'entry_id', t.journal_entry_id, 'done_at', t.completed_at);
$$;
revoke execute on function public.reminder_row(public.studio_task) from public, anon, authenticated;

-- Add. No p_entry: writes the Journal line on today first (all or nothing).
-- With p_entry: the line stays as it is; its text is the reminder's text unless p_text is given.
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
  v_task  public.studio_task;
begin
  if v_uid is null or not is_team() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_for := reminder_for_user(p_for_contact);

  if p_entry is not null then
    select e.id, e.body into v_entry, v_body from public.journal_entry e
     where e.id = p_entry and (e.visibility = 'team' or e.author_id = v_uid) and e.hidden_at is null;
    if v_entry is null then
      raise exception 'not_found' using errcode = 'P0002', detail = 'entry';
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

-- Change date / person / text. Its author, the person it is for, or an admin.
-- p_due and p_for_contact are always applied (null = no date / for its author); p_text null = unchanged.
create or replace function public.reminder_set(p_id bigint, p_due date, p_for_contact integer, p_text text default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid  uuid := auth.uid();
  v_for  uuid;
  v_old  public.studio_task;
  v_task public.studio_task;
  v_text text := nullif(left(btrim(coalesce(p_text, '')), 500), '');
begin
  if v_uid is null or not is_team() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_old from public.studio_task where id = p_id and kind = 'rappel' for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not (v_old.author_id = v_uid or coalesce(v_old.for_user_id, v_old.author_id) = v_uid or is_admin()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_for := case when p_for_contact is null then v_old.author_id else reminder_for_user(p_for_contact) end;

  update public.studio_task
     set due_at = case when p_due is null then null else (p_due::timestamp + time '12:00') at time zone 'Europe/Paris' end,
         for_user_id = nullif(v_for, v_old.author_id),
         action = coalesce(v_text, action)
   where id = p_id
     and (due_at is distinct from case when p_due is null then null else (p_due::timestamp + time '12:00') at time zone 'Europe/Paris' end
          or for_user_id is distinct from nullif(v_for, v_old.author_id)
          or (v_text is not null and v_text <> action))
  returning * into v_task;

  return reminder_row(case when v_task.id is null then v_old else v_task end) || jsonb_build_object('changed', v_task.id is not null);
end;
$$;

-- ✓ (p_done true) and ↩ (false). Its author, the person it is for, or an admin.
create or replace function public.reminder_done(p_id bigint, p_done boolean default true)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid  uuid := auth.uid();
  v_old  public.studio_task;
  v_task public.studio_task;
begin
  if v_uid is null or not is_team() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_old from public.studio_task where id = p_id and kind = 'rappel' for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not (v_old.author_id = v_uid or coalesce(v_old.for_user_id, v_old.author_id) = v_uid or is_admin()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  update public.studio_task
     set completed_at = case when p_done then now() else null end,
         status = case when p_done then 'completed' else 'active' end
   where id = p_id and (completed_at is not null) is distinct from p_done
  returning * into v_task;

  return reminder_row(case when v_task.id is null then v_old else v_task end) || jsonb_build_object('changed', v_task.id is not null);
end;
$$;

-- Read: the « À faire » list — open rappels + open Pipeline reminders, counts asked of the database.
-- p_filter: all · me (for me) · given (by me, for someone else) · pipe (Pipeline only). Rows by date, undated last.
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
           coalesce(t.for_user_id, t.author_id) for_user_id, t.author_id, t.journal_entry_id entry_id,
           null::uuid process_id, null::text process_name
      from public.studio_task t
     where t.kind = 'rappel' and t.completed_at is null
    union all
    select 'pipeline', s.id::text, s.message, s.remind_at, null, null, null, p.id, p.nom
      from public.suivi_reminder s join public.suivi_process p on p.id = s.process_id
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
    'rows', coalesce((select jsonb_agg(to_jsonb(x) - 'ord') from (
                 select f.*, 0 ord from f order by f.due nulls last, f.text limit least(greatest(coalesce(p_limit, 100), 1), 500)) x), '[]'::jsonb));
$$;

revoke execute on function public.reminder_add(text, date, integer, bigint) from public, anon;
revoke execute on function public.reminder_set(bigint, date, integer, text) from public, anon;
revoke execute on function public.reminder_done(bigint, boolean) from public, anon;
revoke execute on function public.todo_list(text, integer) from public, anon;
grant execute on function public.reminder_add(text, date, integer, bigint) to authenticated;
grant execute on function public.reminder_set(bigint, date, integer, text) to authenticated;
grant execute on function public.reminder_done(bigint, boolean) to authenticated;
grant execute on function public.todo_list(text, integer) to authenticated;
