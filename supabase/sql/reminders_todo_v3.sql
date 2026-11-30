-- « À faire » v3 — the lead's flow review of 2026-11-30 (reminders_todo.sql + v2 are live; run this after them).
-- Live when written: 0 reminders, 3 login accounts, all team — nothing leaked; these close the holes before the screens land.
-- 1. Held team inputs (team_inputs.sql): a reminder is only ever read through its Journal line.
--    · reminder_add refuses another author's line that is held (review pending / refused / parked) — `held`.
--    · todo_list reads a reminder only when its line is visible to the reader (inner join under RLS): a held line's
--      reminder is seen by its author and the admin only, like the line.
--    · todo_done (new) gives the « ✓ Fait » lines of a run, same rule.
--    · A line refused (decideTeamInput) or hidden (setJournalEntryHidden; deleteVoiceNote hides its note's line too)
--      closes its open reminder
--      (status 'dismissed', completed_at set; never a « ✓ Fait »). A parked line keeps its reminder open, seen by its
--      author and the admin only (parked = « later », not « no »). Un-hiding or accepting the line later does not
--      reopen it. A closed reminder is never changed (reminder_set) nor reopened (reminder_done); a ticked one is not
--      reopened while its line is hidden or refused. No reminder goes on a refused line, its author's included.
--    · A hidden line's reminders (open or ticked) are read by the admin only, in todo_list / todo_done / todo_done_days.
-- 2. studio_task is read by the team only (select policy + is_team()); todo_list / todo_done answer nothing outside it.
-- 3. A reminder's text is its line's latest correction (else the line, else the copied text): a corrected line never
--    shows its old words in « À faire » or « ✓ Fait ».
-- 4. One open reminder per line, in the database (unique partial index).
-- 5. The Test purge counts the reminders its cascade deletes (dry run + answer); rebuilt from the LIVE body
--    (2026-11-30, with the @name lookups delete).
-- Safe to run twice.

-- ═════════ 2. Team read ═════════
drop policy if exists studio_task_team_read on public.studio_task;
create policy studio_task_team_read on public.studio_task for select to authenticated
  using ((select auth.uid()) is not null and is_team());
-- Visitors held SELECT on the table (0 rows by the rule); closed at the grant too (lead, live check 2026-11-30).
revoke select on public.studio_task from anon;

-- ═════════ 4. One open reminder per line ═════════
create unique index if not exists studio_task_rappel_one_open_uq
  on public.studio_task (journal_entry_id)
  where kind = 'rappel' and completed_at is null;

-- ═════════ 3. The line's latest words ═════════
-- Latest visible correction of a line, else the line itself (security invoker: RLS decides what the reader sees).
create or replace function public.reminder_line_text(p_entry bigint, p_fallback text)
returns text
language sql
stable
security invoker
set search_path to 'public'
as $$
  select coalesce(
    (select c.body from public.journal_entry c where c.corrects_id = p_entry and c.hidden_at is null order by c.created_at desc limit 1),
    (select e.body from public.journal_entry e where e.id = p_entry),
    p_fallback);
$$;
revoke execute on function public.reminder_line_text(bigint, text) from public, anon;
grant execute on function public.reminder_line_text(bigint, text) to authenticated;

-- ═════════ 1. reminder_add: no held line of someone else ═════════
create or replace function public.reminder_add(p_text text default null, p_due date default null,
                                               p_for_contact integer default null, p_entry bigint default null)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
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
begin
  if v_uid is null or not is_team() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_for := reminder_for_user(p_for_contact);

  if p_entry is not null then
    select e.id, e.body, e.visibility, e.review, e.author_id into v_entry, v_body, v_vis, v_review, v_author
      from public.journal_entry e
     where e.id = p_entry and e.corrects_id is null and (e.visibility = 'team' or e.author_id = v_uid) and e.hidden_at is null;
    if v_entry is null then
      raise exception 'not_found' using errcode = 'P0002', detail = 'entry';
    end if;
    if v_vis <> 'team' then
      raise exception 'private' using errcode = '42501', detail = 'a reminder is read by the team: not on a private line';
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
    -- A team member's line is held (journal_entry_submit): its reminder is seen as the line is.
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

-- ═════════ 1 + 2 + 3. todo_list: lines the reader can see, latest words, team only ═════════
create or replace function public.todo_list(p_filter text default 'all', p_limit integer default 100)
returns jsonb
language sql
stable
security invoker
set search_path to 'public'
as $$
  with today as (select (now() at time zone 'Europe/Paris')::date d),
  r as (
    select 'rappel'::text source, t.id::text id, reminder_line_text(e.id, t.action) text, (t.due_at at time zone 'Europe/Paris')::date due,
           coalesce(t.for_user_id, t.author_id) for_user_id, t.author_id, t.journal_entry_id entry_id, e.event_on entry_day,
           null::uuid process_id, null::text process_name
      from public.studio_task t join public.journal_entry e on e.id = t.journal_entry_id and (e.hidden_at is null or is_admin())
     where t.kind = 'rappel' and t.completed_at is null and is_team()
    union all
    select 'pipeline', s.id::text, s.message, s.remind_at, null, null, null, null, p.id, p.nom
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
$$;

-- « ✓ Fait » lines of a run: reminders ticked between p_from and p_to whose line the reader can see.
create or replace function public.todo_done(p_from timestamptz, p_to timestamptz, p_limit integer default 400)
returns jsonb
language sql
stable
security invoker
set search_path to 'public'
as $$
  select jsonb_build_object(
    'total', (select count(*) from public.studio_task t join public.journal_entry e on e.id = t.journal_entry_id and (e.hidden_at is null or is_admin())
               where t.kind = 'rappel' and t.status = 'completed' and t.completed_at >= p_from and t.completed_at < p_to and is_team()),
    'rows', coalesce((select jsonb_agg(to_jsonb(x)) from (
               select t.id, reminder_line_text(e.id, t.action) text, t.completed_at, t.journal_entry_id entry_id
                 from public.studio_task t join public.journal_entry e on e.id = t.journal_entry_id and (e.hidden_at is null or is_admin())
                where t.kind = 'rappel' and t.status = 'completed' and t.completed_at >= p_from and t.completed_at < p_to and is_team()
                order by t.completed_at
                limit least(greatest(coalesce(p_limit, 400), 1), 1000)) x), '[]'::jsonb));
$$;

revoke execute on function public.reminder_add(text, date, integer, bigint) from public, anon;
revoke execute on function public.todo_list(text, integer) from public, anon;
revoke execute on function public.todo_done(timestamptz, timestamptz, integer) from public, anon;
grant execute on function public.reminder_add(text, date, integer, bigint) to authenticated;
grant execute on function public.todo_list(text, integer) to authenticated;
grant execute on function public.todo_done(timestamptz, timestamptz, integer) to authenticated;

-- ═════════ 1. A refused or hidden line closes its reminder ═════════
create or replace function public.reminder_close_with_line()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if (new.review = 'refused' and old.review is distinct from 'refused')
     or (new.hidden_at is not null and old.hidden_at is null) then
    update public.studio_task
       set status = 'dismissed', completed_at = now()
     where kind = 'rappel' and journal_entry_id = new.id and completed_at is null;
  end if;
  return null;
end;
$$;
revoke execute on function public.reminder_close_with_line() from public, anon, authenticated;
drop trigger if exists trg_reminder_close_with_line on public.journal_entry;
create trigger trg_reminder_close_with_line
  after update of review, hidden_at on public.journal_entry
  for each row execute function public.reminder_close_with_line();

-- reminder_done: a dismissed reminder (its line refused / hidden) is not ticked or reopened.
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
$$;
revoke execute on function public.reminder_done(bigint, boolean) from public, anon;
grant execute on function public.reminder_done(bigint, boolean) to authenticated;

-- ═════════ 5. Test purge: count the reminders the cascade deletes (live body 2026-11-30 + the count) ═════════
create or replace function public.journal_purge_tests(p_dry_run boolean default true)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_ids bigint[];
  v_kept jsonb;
  v_list jsonb;
  v_voice uuid[];
  v_photo uuid[];
  v_docs uuid[];
  v_keys text[];
  v_vault_keys text[];
  v_lookups int := 0;
  v_reminders int := 0;
begin
  if auth.uid() is null or not is_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;

  with recursive t as (
    select e.id from journal_entry e where journal_entry_is_test(e.id)
  ), seed as (
    select t.id, 'laboratoire'::text as reason from t
    where exists (select 1 from lab_assessment a where a.journal_entry_id = t.id)
       or exists (select 1 from lab_fact f where f.journal_entry_id = t.id)
    union all
    select t.id, 'linked' from t
    where exists (select 1 from journal_entry_link l
                  where l.target_entry_id = t.id and l.entry_id is not null and not journal_entry_is_test(l.entry_id))
    union all
    select t.id, 'document_filed' from t
    join journal_entry e on e.id = t.id
    join document d on d.id = e.document_id
    where d.oeuvre_id is not null or coalesce(cardinality(d.oeuvre_ids), 0) > 0 or d.contact_id is not null
       or d.concept_id is not null or d.cert_id is not null or d.expense_id is not null or d.process_id is not null
       or d.stock_item_id is not null or d.supply_order_id is not null or d.work_order_id is not null
  ), kept as (
    select id, reason from seed
    union
    select e.corrects_id, 'corrected' from journal_entry e join kept on e.id = kept.id where e.corrects_id is not null
  ), kept1 as (
    select distinct on (id) id, reason from kept
    order by id, array_position(array['laboratoire', 'linked', 'document_filed', 'corrected'], reason)
  )
  select array(select id from t except select id from kept1 order by 1),
         coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'reason', k.reason, 'day', e.event_on,
                    'first_line', left(split_part(e.body, E'\n', 1), 120)) order by e.event_on desc, e.id)
                   from kept1 k join journal_entry e on e.id = k.id), '[]'::jsonb)
    into v_ids, v_kept;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'day', e.event_on, 'kind', e.kind, 'first_line', left(split_part(e.body, E'\n', 1), 120),
           'voice', e.voice_note_id is not null, 'photo', e.photo_id is not null, 'document', e.document_id is not null,
           'links', (select count(*) from journal_entry_link l where l.entry_id = e.id),
           'correction', e.corrects_id is not null)
         order by e.event_on desc, e.id), '[]'::jsonb)
    into v_list
  from journal_entry e where e.id = any(v_ids);

  -- « À faire » reminders on these lines go with them (studio_task.journal_entry_id on delete cascade).
  select count(*) into v_reminders from studio_task where kind = 'rappel' and journal_entry_id = any(v_ids);

  if p_dry_run then
    return jsonb_build_object('count', coalesce(array_length(v_ids, 1), 0), 'entries', v_list, 'kept', v_kept, 'reminders', v_reminders);
  end if;

  select array(select distinct e.voice_note_id from journal_entry e where e.id = any(v_ids) and e.voice_note_id is not null
               and not exists (select 1 from journal_entry o where o.voice_note_id = e.voice_note_id and not o.id = any(v_ids)))
    into v_voice;
  select array(select distinct e.photo_id from journal_entry e where e.id = any(v_ids) and e.photo_id is not null
               and not exists (select 1 from journal_entry o where o.photo_id = e.photo_id and not o.id = any(v_ids)))
    into v_photo;
  select array(select distinct e.document_id from journal_entry e where e.id = any(v_ids) and e.document_id is not null
               and not exists (select 1 from journal_entry o where o.document_id = e.document_id and not o.id = any(v_ids))
               and not exists (select 1 from work_order_work w where w.coa_document_id = e.document_id)
               and not exists (select 1 from moment m where m.document_id = e.document_id))
    into v_docs;
  select array(
    select k from (
      select v.audio_r2_key as k from voice_note v where v.id = any(v_voice)
      union all select p.image_key from inspiration_photo p where p.id = any(v_photo)
    ) x where k is not null and k <> '')
    into v_keys;
  select array(select d.storage_path from document d where d.id = any(v_docs) and coalesce(d.storage_path, '') <> '')
    into v_vault_keys;

  perform set_config('pem.journal_purge_ids', v_ids::text, true);
  delete from journal_entry_link where entry_id = any(v_ids) or target_entry_id = any(v_ids);
  delete from journal_entry_label where entry_id = any(v_ids);
  delete from journal_entry_day_change where entry_id = any(v_ids);
  delete from recipe_trial where entry_id = any(v_ids);
  delete from nodes where node_type = 'journal_entry' and source_pk = any(select id::text from unnest(v_ids) id);
  loop
    delete from journal_entry e
     where e.id = any(v_ids)
       and not exists (select 1 from journal_entry c where c.corrects_id = e.id);
    exit when not found;
  end loop;
  if exists (select 1 from journal_entry where id = any(v_ids)) then
    raise exception 'journal_purge_stuck' using errcode = '23503';
  end if;
  perform set_config('pem.journal_purge_ids', '', true);

  delete from voice_note where id = any(v_voice);
  delete from inspiration_photo where id = any(v_photo);
  delete from ai_job where kind = 'scan' and target_id = any(select id::text from unnest(v_docs) id);
  delete from ai_job where kind = 'web' and payload->>'mode' = 'name'
     and payload->>'entry_id' = any(select id::text from unnest(v_ids) id);
  get diagnostics v_lookups = row_count;
  delete from document where id = any(v_docs);

  return jsonb_build_object('deleted', coalesce(array_length(v_ids, 1), 0), 'kept', v_kept, 'r2_keys', to_jsonb(v_keys), 'vault_keys', to_jsonb(v_vault_keys),
                            'voice', coalesce(array_length(v_voice, 1), 0), 'photos', coalesce(array_length(v_photo, 1), 0),
                            'documents', coalesce(array_length(v_docs, 1), 0), 'lookups', v_lookups, 'reminders', v_reminders);
end;
$function$;

-- ═════════ reminder_set: a closed reminder is not changed ═════════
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
  if v_old.status = 'dismissed' then
    raise exception 'closed' using errcode = '42501', detail = 'its line was refused or hidden';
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
revoke execute on function public.reminder_set(bigint, date, integer, text) from public, anon;
grant execute on function public.reminder_set(bigint, date, integer, text) to authenticated;

-- ═════════ The stream's days: a day whose only trace is a « ✓ Fait » ═════════
-- The latest p_n Paris days before p_upper with a reminder ticked on a line the reader can see (lib/journal/stream.ts).
create or replace function public.todo_done_days(p_upper date, p_n integer default 30)
returns jsonb
language sql
stable
security invoker
set search_path to 'public'
as $$
  select coalesce(jsonb_agg(d order by d desc), '[]'::jsonb) from (
    select distinct (t.completed_at at time zone 'Europe/Paris')::date d
      from public.studio_task t join public.journal_entry e on e.id = t.journal_entry_id and (e.hidden_at is null or is_admin())
     where t.kind = 'rappel' and t.status = 'completed' and is_team()
       and (t.completed_at at time zone 'Europe/Paris')::date < p_upper
     order by 1 desc
     limit least(greatest(coalesce(p_n, 30), 1), 400)
  ) x;
$$;
revoke execute on function public.todo_done_days(date, integer) from public, anon;
grant execute on function public.todo_done_days(date, integer) to authenticated;
