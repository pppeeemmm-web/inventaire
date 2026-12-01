-- Private lines on the Journal stream — slice 1 (Kaizen #43, design docs/design/streams/StreamPrivate.md §6,
-- scope sheet docs/archive/design/2026-12-01/StreamPrivate.slice1.scope.md). NOT applied live: Pem's OK comes through the lead.
-- Proved on the throwaway Docker copy with stream_private.test.sql.
--
-- Rule (Pem 30/11, §6): private = only its author, Pem included. A line is locked or unlocked by its author only,
-- through one door (`set_journal_visibility`); its corrections follow it. Rebuilt functions start from their LIVE body
-- (md5 of pg_get_functiondef read 2026-11-30, below) — only the lines marked « #43 » change.
--
-- What stays shared (never lockable): a line Pem has already decided on (accepted / parked / refused — it went to him),
-- a line that has (or had) a reminder: `studio_task.action` carries the line's words and the team reads studio_task. A team member's line still waiting for Pem may be
-- locked: `review` is left as it is (« review is null » means accepted to other rules: photos, ideas, scans), and the
-- read rule takes it out of Pem's queue; unlocked, it is there again. Slice 1 locks a plain line only: one carrying a
-- voice note, a photo or a scan waits for slice 2 (their own rules read the line's `review`, not its visibility).

begin;

do $$
begin
  if md5(pg_get_functiondef('public.journal_entry_guard()'::regprocedure)) <> 'd64e6a8857e4b7e75e1423833bfd953f'
     or md5(pg_get_functiondef('public._stream_entry_readable(bigint)'::regprocedure)) <> 'dd68a47ee9a5218b9abbcc92741d470b'
     or md5(pg_get_functiondef('public.queue_name_lookup(bigint,text,text)'::regprocedure)) <> '44a0ca7bba9e7ee5778ab8d1920d1f7b'
     or md5(pg_get_functiondef('public.journal_move_entry(bigint,date,text,boolean)'::regprocedure)) <> '257249cc1868cca8687ebdf6d05c246b'
     or md5(pg_get_functiondef('public.journal_purge_tests(boolean)'::regprocedure)) <> '63f92ea24525d4a027126fdc6ba6c905'
     or md5(pg_get_functiondef('public.decide_web_job(bigint,text,integer)'::regprocedure)) <> 'bb78cbc32945f57963ce5091505c84e8'
     or md5(pg_get_functiondef('public.reminder_add(text,date,integer,bigint)'::regprocedure)) <> '05a61d0a5392a4320ec46dbc748498c4' then
    raise exception 'live body changed since 2026-11-30: re-read before applying';
  end if;
  if (select qual from pg_policies where tablename = 'journal_entry' and policyname = 'journal_entry_team_select')
     <> '(is_team() AND ((visibility = ''team''::text) OR (author_id = ( SELECT auth.uid() AS uid)) OR is_admin() OR ((corrects_id IS NOT NULL) AND _journal_entry_mine(corrects_id))) AND (is_admin() OR (author_id = ( SELECT auth.uid() AS uid)) OR ((review IS NULL) AND ((corrects_id IS NULL) OR (NOT _journal_entry_held(corrects_id)))) OR ((corrects_id IS NOT NULL) AND _journal_entry_mine(corrects_id))))' then
    raise exception 'journal_entry_team_select changed since 2026-11-30: re-read before applying';
  end if;
end $$;

-- ── 1. Who reads a private line: its author only (#43). A correction is private with its line and read by the line's
--       author only — never by whoever wrote the correction (Pem's correction of a line later locked stays with it).
create or replace function public._journal_entry_private_ok(p_author uuid, p_corrects bigint)
returns boolean language sql stable security definer set search_path to '' as $$
  select case when p_corrects is null then p_author = (select auth.uid())
              else exists (select 1 from public.journal_entry r where r.id = p_corrects and r.author_id = (select auth.uid())) end
$$;
revoke all on function public._journal_entry_private_ok(uuid, bigint) from public, anon;
grant execute on function public._journal_entry_private_ok(uuid, bigint) to authenticated;

drop policy if exists journal_entry_team_select on public.journal_entry;
create policy journal_entry_team_select on public.journal_entry
  for select to authenticated
  using (is_team()
         -- #43: was « visibility = 'team' or author = me or is_admin() or (correction of mine) »
         and (visibility = 'team' or _journal_entry_private_ok(author_id, corrects_id))
         and (is_admin() or (author_id = (select auth.uid()))
              or ((review is null) and ((corrects_id is null) or (not _journal_entry_held(corrects_id))))
              or ((corrects_id is not null) and _journal_entry_mine(corrects_id))));

-- The stream's colours follow the same rule (stream_mark.sql: marks of an unreadable line are not read).
create or replace function public._stream_entry_readable(p_entry bigint)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select public.is_team() and exists (
    select 1 from public.journal_entry e
     where e.id = p_entry
       -- #43: was « e.visibility = 'team' or author = me or is_admin() or (correction of mine) »
       and (e.visibility = 'team' or public._journal_entry_private_ok(e.author_id, e.corrects_id))
       and (public.is_admin() or e.author_id = (select auth.uid())
            or (e.review is null and (e.corrects_id is null or not public._journal_entry_held(e.corrects_id)))
            or (e.corrects_id is not null and public._journal_entry_mine(e.corrects_id)))
       and (e.hidden_at is null or public.is_admin()))
$function$;

-- ── 2. The guard: visibility changes only through the door (#43); hidden / review stay admin-only.
create or replace function public.journal_entry_guard()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_moving boolean := coalesce(current_setting('pem.journal_move', true), '') = 'on';
  v_locking boolean := coalesce(current_setting('pem.journal_visibility', true), '') = 'on';  -- #43
begin
  if tg_op = 'DELETE' then
    if old.id = any(journal_purge_ids()) then
      return old;
    end if;
    raise exception 'journal_no_delete' using errcode = '42501',
      detail = 'Journal entries are never deleted; an admin can hide one.';
  end if;

  if new.body is distinct from old.body
     or new.kind is distinct from old.kind
     or ((new.event_on is distinct from old.event_on or new.event_precision is distinct from old.event_precision or new.event_circa is distinct from old.event_circa) and not v_moving)
     or new.created_at is distinct from old.created_at
     or new.author_id is distinct from old.author_id
     or new.provenance is distinct from old.provenance
     or new.corrects_id is distinct from old.corrects_id
     or new.voice_note_id is distinct from old.voice_note_id
     or new.photo_id is distinct from old.photo_id
     or new.document_id is distinct from old.document_id
     or new.source_key is distinct from old.source_key
     or new.engine is distinct from old.engine then
    raise exception 'journal_append_only' using errcode = '23514',
      detail = 'An entry is never edited; write a new entry that corrects it.';
  end if;

  -- #43: visibility only through set_journal_visibility (author only), for everyone, Pem included. The service key
  -- (auth.uid() null) is not stopped: no app writer sends visibility with it.
  if new.visibility is distinct from old.visibility and auth.uid() is not null and not v_locking then
    raise exception 'journal_visibility_door' using errcode = '42501',
      detail = 'Only its author locks or unlocks a line, through set_journal_visibility.';
  end if;

  if (new.hidden_at is distinct from old.hidden_at
      or new.hidden_by is distinct from old.hidden_by
      or new.review is distinct from old.review
      or new.reviewed_at is distinct from old.reviewed_at
      or new.reviewed_by is distinct from old.reviewed_by)
     and auth.uid() is not null and not is_admin() then
    raise exception 'journal_admin_only' using errcode = '42501',
      detail = 'Only an admin hides an entry or decides on a submitted one.';
  end if;

  return new;
end;
$function$;

-- ── 3. A new correction takes its line's visibility (whoever writes it, whatever it sends); a new line is shared —
--       private only through the door (#43).
create or replace function public.journal_entry_visibility_follow()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.corrects_id is not null then
    select r.visibility into new.visibility from public.journal_entry r where r.id = new.corrects_id;
  else
    new.visibility := 'team';
  end if;
  return new;
end;
$$;
revoke all on function public.journal_entry_visibility_follow() from public, anon, authenticated;
drop trigger if exists trg_journal_entry_visibility_follow on public.journal_entry;
create trigger trg_journal_entry_visibility_follow before insert on public.journal_entry
  for each row execute function public.journal_entry_visibility_follow();

-- ── 4. The door: lock or unlock one's own line. Refusals in words; « unchanged » when nothing moves.
create or replace function public.set_journal_visibility(p_entry bigint, p_private boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_uid  uuid := auth.uid();
  v_root public.journal_entry;
  v_to   text := case when p_private then 'private' else 'team' end;
  v_n    integer;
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
  -- Slice 1: a plain line. A voice note, a photo or a scan carried by the line comes with slice 2.
  if v_root.voice_note_id is not null or v_root.photo_id is not null or v_root.document_id is not null then
    return jsonb_build_object('refused', 'carries_media');
  end if;
  if v_root.visibility = v_to then
    return jsonb_build_object('unchanged', true, 'visibility', v_to);
  end if;
  if p_private then
    -- Sent to Pem: once he has decided on it (accepted / parked / refused), it is shared.
    if v_root.reviewed_at is not null or v_root.review in ('parked', 'refused') then
      return jsonb_build_object('refused', 'decided');
    end if;
    -- A reminder, open or done, the author's own included: its text (`studio_task.action`) is the line's words, and the
    -- team reads studio_task. reminder_add reads the line `for share`, so none lands between this check and the update.
    if exists (select 1 from public.studio_task s where s.kind = 'rappel' and s.journal_entry_id = v_root.id) then
      return jsonb_build_object('refused', 'reminder_for_other');
    end if;
  end if;

  perform set_config('pem.journal_visibility', 'on', true);
  update public.journal_entry set visibility = v_to where id = v_root.id or corrects_id = v_root.id;
  get diagnostics v_n = row_count;
  perform set_config('pem.journal_visibility', '', true);

  if p_private then
    -- A name lookup not yet run would send the line's words to the PC: dropped (nothing was found yet). The others,
    -- whatever their state, lose the words around the name (`context`) — Bureau IA shows them.
    delete from public.ai_job
     where kind = 'web' and status = 'waiting' and payload->>'mode' = 'name' and payload->>'entry_id' = v_root.id::text;
    update public.ai_job set payload = jsonb_set(payload, '{context}', '""'::jsonb)
     where kind = 'web' and payload->>'mode' = 'name' and payload->>'entry_id' = v_root.id::text
       and coalesce(payload->>'context', '') <> '';
    -- A colour guess not yet run would read the line on the PC: dropped.
    delete from public.ai_job where kind = 'stream' and status = 'waiting' and target_id = 'entry:' || v_root.id;
  end if;
  return jsonb_build_object('ok', true, 'visibility', v_to, 'lines', v_n);
end;
$$;
revoke all on function public.set_journal_visibility(bigint, boolean) from public, anon;
grant execute on function public.set_journal_visibility(bigint, boolean) to authenticated;

-- ── 5. Doors that act on someone else's line: not on a private one (#43).
-- queue_name_lookup: the live body + « and visibility = 'team' » (a lookup sends the words around a name to the PC).
create or replace function public.queue_name_lookup(p_entry bigint, p_name text, p_context text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_target text;
  v_id bigint;
begin
  if not public.is_team() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 or v_name ~ '[#@[:space:]]' then
    return jsonb_build_object('refused', 'bad_name');
  end if;
  if not exists (
    select 1 from public.journal_entry e
     where e.id = p_entry and (e.author_id = (select auth.uid()) or public.is_admin())
  ) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  -- #43: never from a private line (its words would reach the PC and Bureau IA).
  if exists (select 1 from public.journal_entry e where e.id = p_entry and e.visibility <> 'team') then
    return jsonb_build_object('refused', 'private');
  end if;
  if not exists (
    select 1 from public.journal_entry e
      left join public.voice_note v on v.id = e.voice_note_id
     where (e.id = p_entry or e.corrects_id = p_entry)
       and (position(lower('@' || v_name) in lower(coalesce(e.body, ''))) > 0
            or position(lower('@' || v_name) in lower(coalesce(v.subject, ''))) > 0)
  ) then
    return jsonb_build_object('refused', 'not_in_text');
  end if;
  v_target := 'name:' || p_entry || ':' || lower(v_name);
  select id into v_id from public.ai_job
   where kind = 'web' and target_id = v_target and status <> 'failed'
   order by id desc limit 1;
  if v_id is not null then
    return jsonb_build_object('ok', true, 'job_id', v_id, 'already', true);
  end if;
  if (select count(*) from public.ai_job
       where kind = 'web' and status in ('waiting', 'running') and target_id like 'name:' || p_entry || ':%') >= 10
     or (select count(*) from public.ai_job
          where kind = 'web' and status = 'waiting' and requested_by = (select auth.uid())) >= 50 then
    return jsonb_build_object('refused', 'too_many');
  end if;
  insert into public.ai_job (kind, target_id, payload, requested_by)
  values ('web', v_target,
          jsonb_build_object('mode', 'name', 'name', v_name, 'context', left(btrim(coalesce(p_context, '')), 300), 'entry_id', p_entry),
          (select auth.uid()))
  on conflict (kind, coalesce(target_id, '')) where status in ('waiting', 'running') do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.ai_job where kind = 'web' and target_id = v_target and status in ('waiting', 'running') limit 1;
    return jsonb_build_object('ok', true, 'job_id', v_id, 'already', true);
  end if;
  return jsonb_build_object('ok', true, 'job_id', v_id, 'already', false);
end;
$function$;

-- journal_move_entry: the live body; Pem moves someone else's line only while it is shared (#43).
create or replace function public.journal_move_entry(p_entry bigint, p_day date, p_precision text DEFAULT 'day'::text, p_circa boolean DEFAULT false)
 returns integer
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_uid   uuid := auth.uid();
  v_root  public.journal_entry;
  v_day   date;
  v_n     integer;
begin
  if v_uid is null or not is_team() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  select * into v_root from public.journal_entry where id = p_entry for update;
  if not found or (v_root.visibility <> 'team' and v_root.author_id is distinct from v_uid) then  -- #43
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_root.corrects_id is not null then
    raise exception 'is_correction' using errcode = '23514', detail = 'Move the entry it corrects.';
  end if;
  if not (is_admin() or v_root.author_id = v_uid) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_precision not in ('day', 'month', 'year', 'decade') or p_day is null or p_day > (now() at time zone 'Europe/Paris')::date then
    raise exception 'bad_day' using errcode = '22023';
  end if;
  v_day := case p_precision when 'decade' then make_date((extract(year from p_day)::int / 10) * 10, 1, 1) when 'year' then date_trunc('year', p_day)::date when 'month' then date_trunc('month', p_day)::date else p_day end;
  if v_day = v_root.event_on and p_precision = v_root.event_precision and coalesce(p_circa, false) = v_root.event_circa then
    raise exception 'same_day' using errcode = '23514';
  end if;

  perform set_config('pem.journal_move', 'on', true);
  insert into public.journal_entry_day_change (entry_id, from_day, from_precision, to_day, to_precision, changed_by, from_circa, to_circa)
    values (v_root.id, v_root.event_on, v_root.event_precision, v_day, p_precision, v_uid, v_root.event_circa, coalesce(p_circa, false));
  update public.journal_entry set event_on = v_day, event_precision = p_precision, event_circa = coalesce(p_circa, false)
    where id = v_root.id or corrects_id = v_root.id;
  get diagnostics v_n = row_count;
  perform set_config('pem.journal_move', '', true);
  return v_n;
end;
$function$;

-- journal_purge_tests (Test purge, admin): the live body; a test line that is private and not Pem's own is neither
-- listed (its first line) nor deleted by him (#43, the `t` set below). Its author un-stamps it, or unlocks it.
create or replace function public.journal_purge_tests(p_dry_run boolean DEFAULT true)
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
  v_colours int := 0;
begin
  if auth.uid() is null or not is_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;

  with recursive t as (
    select e.id from journal_entry e where journal_entry_is_test(e.id)
      and (e.visibility = 'team' or _journal_entry_private_ok(e.author_id, e.corrects_id))  -- #43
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

  select count(*) into v_reminders from studio_task where kind = 'rappel' and journal_entry_id = any(v_ids);

  select array(select distinct e.voice_note_id from journal_entry e where e.id = any(v_ids) and e.voice_note_id is not null
               and not exists (select 1 from journal_entry o where o.voice_note_id = e.voice_note_id and not o.id = any(v_ids)))
    into v_voice;
  select array(select distinct e.document_id from journal_entry e where e.id = any(v_ids) and e.document_id is not null
               and not exists (select 1 from journal_entry o where o.document_id = e.document_id and not o.id = any(v_ids))
               and not exists (select 1 from work_order_work w where w.coa_document_id = e.document_id)
               and not exists (select 1 from moment m where m.document_id = e.document_id))
    into v_docs;
  select count(*) into v_colours from stream_mark
   where entry_id = any(v_ids) or voice_note_id = any(v_voice) or document_id = any(v_docs);

  if p_dry_run then
    return jsonb_build_object('count', coalesce(array_length(v_ids, 1), 0), 'entries', v_list, 'kept', v_kept,
                              'reminders', v_reminders, 'colours', v_colours);
  end if;

  select array(select distinct e.photo_id from journal_entry e where e.id = any(v_ids) and e.photo_id is not null
               and not exists (select 1 from journal_entry o where o.photo_id = e.photo_id and not o.id = any(v_ids)))
    into v_photo;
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
  delete from stream_mark where entry_id = any(v_ids);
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
  delete from ai_job where kind = 'stream' and target_id = any(
    select 'entry:' || id from unnest(v_ids) id
    union all select 'voice:' || id from unnest(v_voice) id
    union all select 'document:' || id from unnest(v_docs) id);

  return jsonb_build_object('deleted', coalesce(array_length(v_ids, 1), 0), 'kept', v_kept, 'r2_keys', to_jsonb(v_keys), 'vault_keys', to_jsonb(v_vault_keys),
                            'voice', coalesce(array_length(v_voice, 1), 0), 'photos', coalesce(array_length(v_photo, 1), 0),
                            'documents', coalesce(array_length(v_docs, 1), 0), 'lookups', v_lookups, 'reminders', v_reminders,
                            'colours', v_colours);
end;
$function$;

-- decide_web_job: the live body; a lookup from a line that is no longer shared cannot be accepted (it would link a
-- card to a private line) — it can still be closed (« rejected ») (#43).
create or replace function public.decide_web_job(p_id bigint, p_decision text, p_contact integer DEFAULT NULL::integer)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_payload jsonb;
  v_entry bigint;
  v_n int := 0;
begin
  if not public.is_admin() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  if p_decision is null or p_decision not in ('accepted', 'rejected') then
    return jsonb_build_object('refused', 'decision');
  end if;
  select payload into v_payload from public.ai_job
   where id = p_id and kind = 'web' and status in ('done', 'failed') and decision is null
   for update;
  if not found then
    return jsonb_build_object('refused', 'gone');
  end if;
  if p_decision = 'accepted' and v_payload->>'mode' = 'name' then
    if p_contact is null or not exists (select 1 from public."Contact" c where c."ContactID" = p_contact) then
      return jsonb_build_object('refused', 'contact');
    end if;
    v_entry := (v_payload->>'entry_id')::bigint;
    if not exists (select 1 from public.journal_entry e where e.id = v_entry) then
      return jsonb_build_object('refused', 'entry_gone');
    end if;
    -- #43: not on a private line.
    if exists (select 1 from public.journal_entry e where e.id = v_entry and e.visibility <> 'team') then
      return jsonb_build_object('refused', 'private');
    end if;
    insert into public.journal_entry_link (entry_id, contact_id, relation, created_by, proposed_by, validated_at)
    values (v_entry, p_contact, 'about', (select auth.uid()), 'pem', now())
    on conflict (entry_id, contact_id) where contact_id is not null do nothing;
    get diagnostics v_n = row_count;
  end if;
  update public.ai_job
     set decision = p_decision, decided_by = (select auth.uid()), decided_at = now()
   where id = p_id;
  return jsonb_build_object('ok', true, 'linked', v_n = 1);
end;
$function$;

-- reminder_add: the live body; the line is read `for share` (#43), so a lock (`for update` in set_journal_visibility)
-- and a new reminder never cross.
create or replace function public.reminder_add(p_text text DEFAULT NULL::text, p_due date DEFAULT NULL::date, p_for_contact integer DEFAULT NULL::integer, p_entry bigint DEFAULT NULL::bigint)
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
begin
  if v_uid is null or not is_team() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  v_for := reminder_for_user(p_for_contact);

  if p_entry is not null then
    select e.id, e.body, e.visibility, e.review, e.author_id into v_entry, v_body, v_vis, v_review, v_author
      from public.journal_entry e
     where e.id = p_entry and e.corrects_id is null and (e.visibility = 'team' or e.author_id = v_uid) and e.hidden_at is null
     for share;  -- #43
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
$function$;

commit;
