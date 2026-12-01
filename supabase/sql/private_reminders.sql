-- A reminder is private by default (Pem 01/12, docs/design/inputs/KaizenAppOnly.md « Builds asked by Pem »;
-- scope sheet docs/design/inputs/PrivateReminders.scope.md). NOT applied live: Pem's OK comes through the lead.
-- Proved on the throwaway Docker copy with private_reminders.test.sql.
--
-- A reminder's privacy IS its Journal line's lock (Kaizen #43, `journal_entry.visibility`, door set_journal_visibility):
-- no second kind of private. « Either everybody or private » (Pem):
--   R1  « + Rappel » writes its line locked unless « Équipe » is chosen (p_private, default true).
--   R2  « ⏰ → Rappel » on an existing line follows the line.
--   R4  a reminder « Pour » someone else is shared: refused on a private line (`private_for_other`); the lock door keeps
--       refusing a line whose reminder someone else writes or reads (`reminder_for_other`), now only that case.
--   R5  a `rappel` row is read only by who reads its line (`_stream_entry_readable`, the one existing rule).
--   On a private line only its author changes or ticks the reminder (Pem included: « I'm not supposed to see them »).
-- Rebuilt functions start from their LIVE body (md5 read 2026-12-01, below); the lines marked « PR » change.
-- Existing reminders keep their line's visibility (live: 1 rappel, shared — stays shared).

begin;
-- The policy text below is deparsed under the session's search_path (`auth` in it prints `uid()`): pinned.
set local search_path to public, extensions;

do $$
begin
  if md5(pg_get_functiondef('public.reminder_add(text,date,integer,bigint)'::regprocedure)) <> '6f770718d96ad793aaa9e4b1ccffe97a'
     or md5(pg_get_functiondef('public.reminder_set(bigint,date,integer,text)'::regprocedure)) <> '35dceab321fd0e9417363f19f38194d6'
     or md5(pg_get_functiondef('public.reminder_done(bigint,boolean)'::regprocedure)) <> 'c1dfb9d19ab69f3e7ab2c9834890f1a6'
     or md5(pg_get_functiondef('public.set_journal_visibility(bigint,boolean)'::regprocedure)) <> '278c163c25cdca6c706bf4e66ada66a7'
     or md5(pg_get_functiondef('public.todo_list(text,integer)'::regprocedure)) <> '216718ba8ec44c1d15350d69b47dfeb8'
     or md5(pg_get_functiondef('public.reminder_row(public.studio_task)'::regprocedure)) <> '21ce2be5a03efbb404e730cba1a47c46'
     or md5(pg_get_functiondef('public._stream_entry_readable(bigint)'::regprocedure)) <> '3e36fcb13a2a544203adc134b3d7d2e1' then
    raise exception 'live body changed since 2026-12-01: re-read before applying';
  end if;
  if (select qual from pg_policies where tablename = 'studio_task' and policyname = 'studio_task_team_read')
     <> '((( SELECT auth.uid() AS uid) IS NOT NULL) AND is_team())' then
    raise exception 'studio_task_team_read changed since 2026-12-01: re-read before applying';
  end if;
end $$;

-- ── 1. R5: a reminder is read by who reads its line. `field` (and any other kind) rows: as before.
drop policy if exists studio_task_team_read on public.studio_task;
create policy studio_task_team_read on public.studio_task for select to authenticated
  using ((select auth.uid()) is not null and is_team()
         -- PR: was « true » for every kind; a rappel with no line is read by nobody (service key only).
         and (kind <> 'rappel' or (journal_entry_id is not null and public._stream_entry_readable(journal_entry_id))));

-- ── 2. reminder_row: + `private` (its line's lock), for the 🔒 the doors' answer shows.
create or replace function public.reminder_row(t studio_task)
 returns jsonb
 language sql
 stable
 set search_path to 'public'
as $function$
  select jsonb_build_object(
    'source', 'rappel', 'id', t.id, 'text', t.action,
    'due', (t.due_at at time zone 'Europe/Paris')::date,
    'for_user_id', coalesce(t.for_user_id, t.author_id), 'author_id', t.author_id,
    'entry_id', t.journal_entry_id, 'done_at', t.completed_at,
    -- PR
    'private', coalesce((select e.visibility = 'private' from public.journal_entry e where e.id = t.journal_entry_id), false));
$function$;

-- ── 3. reminder_add: + p_private (default true). The old 4-argument door goes (one door, no overload).
drop function if exists public.reminder_add(text, date, integer, bigint);
create or replace function public.reminder_add(p_text text default null, p_due date default null,
                                               p_for_contact integer default null, p_entry bigint default null,
                                               p_private boolean default true)  -- PR
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_uid    uuid := auth.uid();
  v_text   text := left(btrim(coalesce(p_text, '')), 500);
  v_for    uuid;
  v_entry  bigint;
  v_body   text;
  v_vis    text;
  v_review text;
  v_author uuid;
  v_task   public.studio_task;
  v_lock   jsonb;  -- PR
begin
  if v_uid is null or not is_team() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_for := reminder_for_user(p_for_contact);

  if p_entry is not null then
    select e.id, e.body, e.visibility, e.review, e.author_id into v_entry, v_body, v_vis, v_review, v_author
      from public.journal_entry e
     where e.id = p_entry and e.corrects_id is null and (e.visibility = 'team' or e.author_id = v_uid) and e.hidden_at is null
     for share;
    if v_entry is null then
      raise exception 'not_found' using errcode = 'P0002', detail = 'entry';
    end if;
    -- PR: was « refused private » for any private line. R2: one's own private line gives a private reminder — for
    -- nobody else (R4).
    if v_vis <> 'team' and nullif(v_for, v_uid) is not null then
      raise exception 'private_for_other' using errcode = '42501', detail = 'a reminder for someone else is shared: unlock the line first';
    end if;
    if v_review = 'refused' or (v_review is not null and v_author <> v_uid and not is_admin()) then
      raise exception 'held' using errcode = '42501', detail = 'this line waits for Pem';
    end if;
    if exists (select 1 from public.studio_task s where s.kind = 'rappel' and s.journal_entry_id = v_entry and s.completed_at is null) then
      raise exception 'exists' using errcode = '23505', detail = 'open reminder on this line';
    end if;
    if v_text = '' then v_text := left(btrim(reminder_line_text(v_entry, v_body)), 500); end if;
  else
    if v_text = '' then
      raise exception 'empty' using errcode = '22023';
    end if;
    -- PR: R1 + R4 — a private reminder is for its author only.
    if coalesce(p_private, true) and nullif(v_for, v_uid) is not null then
      raise exception 'private_for_other' using errcode = '42501', detail = 'a reminder for someone else is shared';
    end if;
    insert into public.journal_entry (kind, body, provenance, verification, visibility, author_id)
      values ('note', v_text, 'typed', 'verified', 'team', v_uid)
      returning id into v_entry;
    -- PR: R1 — locked through the #43 door, in this transaction (nothing reads it shared): all or nothing.
    if coalesce(p_private, true) then
      v_lock := set_journal_visibility(v_entry, true);
      if not (coalesce((v_lock->>'ok')::boolean, false) or coalesce((v_lock->>'unchanged')::boolean, false)) then
        raise exception 'lock_failed' using errcode = '42501', detail = coalesce(v_lock->>'refused', 'unknown');
      end if;
    end if;
  end if;

  insert into public.studio_task (kind, action, status, due_at, author_id, for_user_id, journal_entry_id)
    values ('rappel', v_text, 'active',
            case when p_due is null then null else (p_due::timestamp + time '12:00') at time zone 'Europe/Paris' end,
            v_uid, nullif(v_for, v_uid), v_entry)
    returning * into v_task;

  return reminder_row(v_task);
end;
$function$;
revoke execute on function public.reminder_add(text, date, integer, bigint, boolean) from public, anon;
grant execute on function public.reminder_add(text, date, integer, bigint, boolean) to authenticated;

-- ── 4. reminder_set: on a private line, its author only; nobody else named (R4). The line is read `for share`:
--       a lock (`for update` in set_journal_visibility) and a change of person never cross.
create or replace function public.reminder_set(p_id bigint, p_due date, p_for_contact integer, p_text text default null::text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_uid  uuid := auth.uid();
  v_for  uuid;
  v_old  public.studio_task;
  v_task public.studio_task;
  v_text text := nullif(left(btrim(coalesce(p_text, '')), 500), '');
  v_line public.journal_entry;  -- PR
begin
  if v_uid is null or not is_team() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_old from public.studio_task where id = p_id and kind = 'rappel' for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- PR: someone else's private line: as if it did not exist (admin included).
  select * into v_line from public.journal_entry where id = v_old.journal_entry_id for share;
  if v_line.visibility = 'private' and v_line.author_id is distinct from v_uid then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not (v_old.author_id = v_uid or coalesce(v_old.for_user_id, v_old.author_id) = v_uid or is_admin()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_old.status = 'dismissed' then
    raise exception 'closed' using errcode = '42501', detail = 'its line was refused or hidden';
  end if;
  v_for := case when p_for_contact is null then v_old.author_id else reminder_for_user(p_for_contact) end;
  -- PR: R4.
  if v_line.visibility = 'private' and nullif(v_for, v_old.author_id) is not null then
    raise exception 'private_for_other' using errcode = '42501', detail = 'a reminder for someone else is shared: unlock the line first';
  end if;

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
$function$;

-- ── 5. reminder_done: on a private line, its author only.
create or replace function public.reminder_done(p_id bigint, p_done boolean default true)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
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
  -- PR: someone else's private line: as if it did not exist (admin included).
  if exists (select 1 from public.journal_entry e where e.id = v_old.journal_entry_id
               and e.visibility = 'private' and e.author_id is distinct from v_uid) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not (v_old.author_id = v_uid or coalesce(v_old.for_user_id, v_old.author_id) = v_uid or is_admin()) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_old.status = 'dismissed' then
    raise exception 'closed' using errcode = '42501', detail = 'its line was refused or hidden';
  end if;
  if not p_done and exists (select 1 from public.journal_entry e
                             where e.id = v_old.journal_entry_id and (e.hidden_at is not null or e.review = 'refused')) then
    raise exception 'closed' using errcode = '42501', detail = 'its line was refused or hidden: not reopened';
  end if;

  update public.studio_task
     set completed_at = case when p_done then now() else null end,
         status = case when p_done then 'completed' else 'active' end
   where id = p_id and (completed_at is not null) is distinct from p_done
  returning * into v_task;

  return reminder_row(case when v_task.id is null then v_old else v_task end) || jsonb_build_object('changed', v_task.id is not null);
end;
$function$;

-- ── 6. todo_list: + `private` on each row (invoker: a private line already drops out for anyone but its author).
create or replace function public.todo_list(p_filter text default 'all'::text, p_limit integer default 100)
 returns jsonb
 language sql
 stable
 set search_path to 'public'
as $function$
  with today as (select (now() at time zone 'Europe/Paris')::date d),
  r as (
    select 'rappel'::text source, t.id::text id, reminder_line_text(e.id, t.action) text, (t.due_at at time zone 'Europe/Paris')::date due,
           coalesce(t.for_user_id, t.author_id) for_user_id, t.author_id, t.journal_entry_id entry_id, e.event_on entry_day,
           null::uuid process_id, null::text process_name,
           e.visibility = 'private' as private  -- PR
      from public.studio_task t join public.journal_entry e on e.id = t.journal_entry_id and (e.hidden_at is null or is_admin())
     where t.kind = 'rappel' and t.completed_at is null and is_team()
    union all
    select 'pipeline', s.id::text, s.message, s.remind_at, null, null, null, null, p.id, p.nom,
           false  -- PR
      from public.suivi_reminder s left join public.suivi_process p on p.id = s.process_id
     where not coalesce(s.lu, false) and is_team()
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
                 'later', count(*) filter (where grp = 'later'), 'none', count(*) filter (where grp = 'none'),
                 'mine_late', count(*) filter (where grp = 'late' and source = 'rappel' and for_user_id = auth.uid()),
                 'mine_today', count(*) filter (where grp = 'today' and source = 'rappel' and for_user_id = auth.uid()),
                 'given_to_me', count(*) filter (where source = 'rappel' and for_user_id = auth.uid() and author_id <> auth.uid())) from f),
    'rows', coalesce((select jsonb_agg(to_jsonb(x)) from (
                 select f.* from f order by f.due nulls last, f.text limit least(greatest(coalesce(p_limit, 100), 1), 500)) x), '[]'::jsonb));
$function$;

-- ── 7. The lock door: a line locks with its author's own reminders (R1, R3); refused only when a reminder on it is
--       written by, or for, someone else (R4). The line is held `for update` before this check; reminder_add and
--       reminder_set read it `for share`: no reminder for someone else lands in between.
create or replace function public.set_journal_visibility(p_entry bigint, p_private boolean)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_uid  uuid := auth.uid();
  v_root public.journal_entry;
  v_to   text := case when p_private then 'private' else 'team' end;
  v_n    integer;
  v_roots bigint[];  -- #43s2: the line, and on unlock any line that followed the media
begin
  if v_uid is null or not is_team() or p_private is null then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  select * into v_root from public.journal_entry where id = p_entry for update;
  if not found or (v_root.visibility = 'private' and v_root.author_id is distinct from v_uid) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  if v_root.corrects_id is not null then
    return jsonb_build_object('refused', 'is_correction');
  end if;
  if v_root.author_id is distinct from v_uid then
    return jsonb_build_object('refused', 'not_author');
  end if;
  if v_root.hidden_at is not null then
    return jsonb_build_object('refused', 'hidden');
  end if;
  -- #43s2: was « refused carries_media » for any voice note, photo or scan.
  if v_root.visibility = v_to then
    return jsonb_build_object('unchanged', true, 'visibility', v_to);
  end if;
  if p_private then
    if v_root.reviewed_at is not null or v_root.review in ('parked', 'refused') then
      return jsonb_build_object('refused', 'decided');
    end if;
    -- PR: was « any reminder on the line ». The author's own reminders (written by them, for them) lock with it.
    if exists (select 1 from public.studio_task s where s.kind = 'rappel' and s.journal_entry_id = v_root.id
                 and (s.author_id is distinct from v_uid or s.for_user_id is not null)) then
      return jsonb_build_object('refused', 'reminder_for_other');
    end if;
    -- #43s2: the media must be the author's own and carried by this line only.
    if v_root.voice_note_id is not null
       and not exists (select 1 from public.voice_note v where v.id = v_root.voice_note_id and v.user_id = v_uid) then
      return jsonb_build_object('refused', 'media_not_yours');
    end if;
    if v_root.photo_id is not null
       and not exists (select 1 from public.inspiration_photo p where p.id = v_root.photo_id and p.author_id = v_uid) then
      return jsonb_build_object('refused', 'media_not_yours');
    end if;
    -- a paper has no author column: the file ledger says who uploaded it; a line put on someone else's scan (« Mettre
    -- dans le Journal ») does not make it one's own (review miss 4). No ledger row (older files): the line's author.
    if v_root.document_id is not null and exists (
         select 1 from public.document d join public.storage_object_ledger l on l.object_key = d.storage_path
          where d.id = v_root.document_id and l.uploaded_by is not null and l.uploaded_by <> v_uid) then
      return jsonb_build_object('refused', 'media_not_yours');
    end if;
    if v_root.document_id is not null and (
         not exists (select 1 from public.document d where d.id = v_root.document_id
                       and d.kind in ('scan', 'recherche') and d.cert_id is null)
         or exists (select 1 from public.work_order_work w where w.coa_document_id = v_root.document_id)
         or exists (select 1 from public.moment m where m.document_id = v_root.document_id)) then
      return jsonb_build_object('refused', 'media_shared');
    end if;
    if exists (select 1 from public.journal_entry o
                where o.corrects_id is null and o.id <> v_root.id
                  and ((v_root.voice_note_id is not null and o.voice_note_id = v_root.voice_note_id)
                    or (v_root.photo_id is not null and o.photo_id = v_root.photo_id)
                    or (v_root.document_id is not null and o.document_id = v_root.document_id))) then
      return jsonb_build_object('refused', 'media_shared');
    end if;
    v_roots := array[v_root.id];
  else
    -- #43s2: unlocking frees the media, and every line of its author that followed it (section 6).
    v_roots := array(select o.id from public.journal_entry o
                      where o.corrects_id is null and o.visibility = 'private' and o.author_id = v_uid
                        and (o.id = v_root.id
                          or (v_root.voice_note_id is not null and o.voice_note_id = v_root.voice_note_id)
                          or (v_root.photo_id is not null and o.photo_id = v_root.photo_id)
                          or (v_root.document_id is not null and o.document_id = v_root.document_id)));
  end if;

  perform set_config('pem.journal_visibility', 'on', true);
  update public.journal_entry set visibility = v_to where id = any(v_roots) or corrects_id = any(v_roots);
  get diagnostics v_n = row_count;
  -- #43s2: the media follow their line.
  update public.voice_note set private_by = case when p_private then v_uid end where id = v_root.voice_note_id;
  update public.inspiration_photo set private_by = case when p_private then v_uid end where id = v_root.photo_id;
  update public.document set private_by = case when p_private then v_uid end where id = v_root.document_id;
  perform set_config('pem.journal_visibility', '', true);

  if p_private then
    delete from public.ai_job
     where kind = 'web' and status = 'waiting' and payload->>'mode' = 'name' and payload->>'entry_id' = v_root.id::text;
    update public.ai_job set payload = jsonb_set(payload, '{context}', '""'::jsonb)
     where kind = 'web' and payload->>'mode' = 'name' and payload->>'entry_id' = v_root.id::text
       and coalesce(payload->>'context', '') <> '';
    delete from public.ai_job where kind = 'stream' and status = 'waiting' and target_id = 'entry:' || v_root.id;
    -- #43s2: what the PC has not started yet on the media is dropped (a colour guess, a scan's reading).
    delete from public.ai_job where kind = 'stream' and status = 'waiting'
       and target_id in ('voice:' || v_root.voice_note_id, 'document:' || v_root.document_id);
    delete from public.ai_job where kind = 'scan' and status = 'waiting' and target_id = v_root.document_id::text;
  end if;
  return jsonb_build_object('ok', true, 'visibility', v_to, 'lines', v_n);
end;
$function$;

commit;
