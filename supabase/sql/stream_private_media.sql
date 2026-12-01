-- Private voice notes, photos and scans — Kaizen #43 slice 2 (design docs/design/streams/StreamPrivate.md §6,
-- scope sheet docs/archive/design/2026-12-01/StreamPrivate.slice2.scope.md). NOT applied live: Pem's OK comes through the lead.
-- Proved on the throwaway Docker copy with stream_private_media.test.sql (one transaction, rolled back).
--
-- Rule (Pem 30/11): « it shouldn't disappear, but it should be locked ». A voice note, photo or scan is locked with the
-- Journal line that carries it, through the same door (`set_journal_visibility`). Locked = its row is read, changed and
-- deleted by its author only (Pem included in « the others »); everyone else gets « 🔒 Privé · <name> » from one read
-- door (`locked_media`) and nothing more: no words, no audio, no image, no R2 key.
--
-- How: each of the three tables gets `private_by uuid` (null = shared; else the author who locked it), written only by
-- the door (flag `pem.journal_visibility`, the same as slice 1). The read rules ask `private_by` on the row itself — no
-- join, so the Vault, Idées, a work's papers, search and the stream all follow without a change of their own.
--
-- What stays shared (never lockable): a voice note or photo someone else made; a scan that is not a scan / research
-- paper, a certificate, an order's certificate (COA), a moment's paper; any media carried by a second Journal line.
-- Rebuilt functions start from their LIVE body (md5 read 2026-12-01, below) — only the lines marked « #43s2 » change.

begin;

do $$
begin
  if md5(pg_get_functiondef('public.set_journal_visibility(bigint,boolean)'::regprocedure)) <> '41efbb9b94c32b69ba714297f80704aa'
     or md5(pg_get_functiondef('public.journal_entry_visibility_follow()'::regprocedure)) <> 'e62e35893eeee1d15f3ff41592ede143'
     or md5(pg_get_functiondef('public._inspiration_photo_shown(uuid)'::regprocedure)) <> 'f89a042bbdb92fc9f5e369a4a2cff97a'
     or md5(pg_get_functiondef('public._stream_item_readable(bigint,uuid,uuid)'::regprocedure)) <> '9e955b91e73981fd6722fb0118334d53'
     or md5(pg_get_functiondef('public._stream_item_markable(bigint,uuid,uuid)'::regprocedure)) <> '844db44732d3c31ef32d9914357bdcc4' then
    raise exception 'live body changed since 2026-12-01: re-read before applying';
  end if;
  if (select md5(string_agg(policyname||'|'||cmd||'|'||coalesce(qual,'')||'|'||coalesce(with_check,''), ';' order by policyname))
        from pg_policies where schemaname = 'public' and tablename = 'voice_note') <> 'fb8085af1f428dbbdc37fe94551d756d'
     or (select md5(string_agg(policyname||'|'||cmd||'|'||coalesce(qual,'')||'|'||coalesce(with_check,''), ';' order by policyname))
        from pg_policies where schemaname = 'public' and tablename = 'inspiration_photo') <> '3ed0cdb60f57274ec50fc70245bffe99'
     or (select md5(string_agg(policyname||'|'||cmd||'|'||coalesce(qual,'')||'|'||coalesce(with_check,''), ';' order by policyname))
        from pg_policies where schemaname = 'public' and tablename = 'document') <> 'c1aff4e7ec34f88869bb747668b08d57'
     or (select md5(string_agg(policyname||'|'||cmd||'|'||coalesce(qual,'')||'|'||coalesce(with_check,''), ';' order by policyname))
        from pg_policies where schemaname = 'public' and tablename = 'ai_job') <> '8d3cf0aea9e5822cccc041cb2429237f'
     or (select md5(string_agg(policyname||'|'||cmd||'|'||coalesce(qual,'')||'|'||coalesce(with_check,''), ';' order by policyname))
        from pg_policies where schemaname = 'public' and tablename = 'storage_object_ledger') <> '7c282ebb6dfc729f40e78e3c1a09aa22' then
    raise exception 'read rules changed since 2026-12-01: re-read before applying';
  end if;
  if exists (select 1 from public.document where storage_path is not null group by storage_path having count(*) > 1) then
    raise exception 'two papers share a file key: sort them before the unique index';
  end if;
end $$;

-- ── 1. The marker. Null = shared. Nothing in the app sets it but the door.
alter table public.voice_note        add column if not exists private_by uuid;
alter table public.inspiration_photo add column if not exists private_by uuid;
alter table public.document          add column if not exists private_by uuid;
comment on column public.voice_note.private_by is 'Kaizen #43: locked by this author (with its Journal line); null = shared. Written only by set_journal_visibility.';
comment on column public.inspiration_photo.private_by is 'Kaizen #43: locked by this author (with its Journal line); null = shared. Written only by set_journal_visibility.';
comment on column public.document.private_by is 'Kaizen #43: locked by this author (with its Journal line); null = shared. Written only by set_journal_visibility.';
create index if not exists voice_note_private_by_idx on public.voice_note (private_by) where private_by is not null;
create index if not exists inspiration_photo_private_by_idx on public.inspiration_photo (private_by) where private_by is not null;
create index if not exists document_private_by_idx on public.document (private_by) where private_by is not null;
-- One paper per file (#43s2, review B5): a Vault upload can no longer point a second row at someone's file (then read
-- it through its own row, or delete the file with it). Live had no two rows on one key on 2026-12-01 (checked above).
create unique index if not exists document_storage_path_uq on public.document (storage_path) where storage_path is not null;

-- ── 2. The guard: `private_by` only through the door; a locked row's content is changed, and the row deleted, by its
--       author only — also by the server's own functions (inspiration_photo_remove / _set_text run as owner, past the
--       read rules). Where it is filed may change (review B3): deleting a work, an idea, a process, an expense… clears
--       the link (« on delete set null »), merging two people moves `contact_id`, the Vault moves `folder`. The service
--       key (auth.uid() null) is not stopped, as in slice 1: no app writer sends `private_by` with it.
create or replace function public.media_private_guard()
returns trigger language plpgsql set search_path to 'public' as $$
declare
  v_door boolean := coalesce(current_setting('pem.journal_visibility', true), '') = 'on';
  -- where a media is filed, never what it holds (#43s2 review B3)
  v_place text[] := array['oeuvre_id', 'oeuvre_ids', 'contact_id', 'concept_id', 'process_id', 'sketchbook_id',
                          'condition_report_id', 'expense_id', 'supply_order_id', 'stock_item_id', 'work_order_id',
                          'folder', 'updated_at'];
begin
  if tg_op = 'INSERT' then
    if new.private_by is not null and not v_door and auth.uid() is not null then
      raise exception 'media_private_door' using errcode = '42501', detail = 'A media is locked with its Journal line, through set_journal_visibility.';
    end if;
    return new;
  end if;
  if old.private_by is not null and auth.uid() is not null and auth.uid() is distinct from old.private_by and not v_door
     and (tg_op = 'DELETE'
          or (to_jsonb(new) - v_place) is distinct from (to_jsonb(old) - v_place)) then
    raise exception 'media_private' using errcode = '42501', detail = 'Locked by its author.';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  if new.private_by is distinct from old.private_by and auth.uid() is not null and not v_door then
    raise exception 'media_private_door' using errcode = '42501', detail = 'A media is locked with its Journal line, through set_journal_visibility.';
  end if;
  return new;
end;
$$;
revoke all on function public.media_private_guard() from public, anon, authenticated;
drop trigger if exists trg_voice_note_private_guard on public.voice_note;
create trigger trg_voice_note_private_guard before insert or update or delete on public.voice_note
  for each row execute function public.media_private_guard();
drop trigger if exists trg_inspiration_photo_private_guard on public.inspiration_photo;
create trigger trg_inspiration_photo_private_guard before insert or update or delete on public.inspiration_photo
  for each row execute function public.media_private_guard();
drop trigger if exists trg_document_private_guard on public.document;
create trigger trg_document_private_guard before insert or update or delete on public.document
  for each row execute function public.media_private_guard();

-- ── 3. Read rules: a locked row is read, changed, deleted by its author only. Each rule = its live text + « private_by
--       is null or private_by = me » (#43s2).
drop policy if exists voice_note_team_select on public.voice_note;
create policy voice_note_team_select on public.voice_note for select to authenticated
  using (is_team() and ((user_id = (select auth.uid())) or is_admin())
         and (private_by is null or private_by = (select auth.uid())));
drop policy if exists voice_note_team_update on public.voice_note;
create policy voice_note_team_update on public.voice_note for update to authenticated
  using (is_team() and ((user_id = (select auth.uid())) or is_admin())
         and (private_by is null or private_by = (select auth.uid())))
  with check (is_team() and ((user_id = (select auth.uid())) or is_admin())
              and (private_by is null or private_by = (select auth.uid())));
drop policy if exists voice_note_team_delete on public.voice_note;
create policy voice_note_team_delete on public.voice_note for delete to authenticated
  using (is_team() and ((user_id = (select auth.uid())) or is_admin())
         and (private_by is null or private_by = (select auth.uid())));

drop policy if exists inspiration_photo_team_select on public.inspiration_photo;
create policy inspiration_photo_team_select on public.inspiration_photo for select to authenticated
  using (is_team() and (is_admin() or (author_id = (select auth.uid())) or _inspiration_photo_shown(id))
         and (private_by is null or private_by = (select auth.uid())));
drop policy if exists inspiration_photo_admin_update on public.inspiration_photo;
create policy inspiration_photo_admin_update on public.inspiration_photo for update to authenticated
  using (is_admin() and (private_by is null or private_by = (select auth.uid())))
  with check (is_admin() and (private_by is null or private_by = (select auth.uid())));
drop policy if exists inspiration_photo_admin_delete on public.inspiration_photo;
create policy inspiration_photo_admin_delete on public.inspiration_photo for delete to authenticated
  using (is_admin() and (private_by is null or private_by = (select auth.uid())));

-- document: the one « team does all » rule becomes four, each with the lock (a new paper is never born locked).
drop policy if exists document_team_all on public.document;
drop policy if exists document_team_select on public.document;
create policy document_team_select on public.document for select to authenticated
  using ((select is_team()) and (private_by is null or private_by = (select auth.uid())));
drop policy if exists document_team_insert on public.document;
create policy document_team_insert on public.document for insert to authenticated
  with check ((select is_team()) and private_by is null);
drop policy if exists document_team_update on public.document;
create policy document_team_update on public.document for update to authenticated
  using ((select is_team()) and (private_by is null or private_by = (select auth.uid())))
  with check ((select is_team()) and (private_by is null or private_by = (select auth.uid())));
drop policy if exists document_team_delete on public.document;
create policy document_team_delete on public.document for delete to authenticated
  using ((select is_team()) and (private_by is null or private_by = (select auth.uid())));

-- ai_job: Pem reads every job (Bureau IA) — but not what the PC read or guessed about an item someone else locked: a
-- scan's reading (its text), a colour guess's reason (`result.why`, review miss 1) on a locked voice note / scan or a
-- private line.
create or replace function public._ai_job_open(p_kind text, p_target text)
returns boolean language sql stable security definer set search_path to '' as $$
  with k as (
    select case when p_kind = 'scan' then p_target
                when p_kind = 'stream' and p_target like 'voice:%' then substr(p_target, 7)
                when p_kind = 'stream' and p_target like 'document:%' then substr(p_target, 10) end as u,
           case when p_kind = 'stream' and p_target ~ '^entry:[0-9]{1,18}$' then substr(p_target, 7)::bigint end as e
  ), id as (
    select case when k.u ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then k.u::uuid end as u, k.e from k
  )
  select not exists (select 1 from id, public.document d where d.id = id.u and d.private_by is not null
                       and d.private_by is distinct from (select auth.uid()))
     and not exists (select 1 from id, public.voice_note v where v.id = id.u and v.private_by is not null
                       and v.private_by is distinct from (select auth.uid()))
     and not exists (select 1 from id, public.journal_entry j where j.id = id.e and j.visibility = 'private'
                       and j.author_id is distinct from (select auth.uid()))
$$;
revoke all on function public._ai_job_open(text, text) from public, anon;
grant execute on function public._ai_job_open(text, text) to authenticated;
drop policy if exists ai_job_admin_all on public.ai_job;
create policy ai_job_admin_all on public.ai_job for all to authenticated
  using (is_admin() and (kind not in ('scan', 'stream') or _ai_job_open(kind, target_id)))
  with check (is_admin() and (kind not in ('scan', 'stream') or _ai_job_open(kind, target_id)));

-- storage_object_ledger (review B2): the list of every file key, with paper names and who uploaded. Read by Pem only
-- (no screen reads it; the app writes it with the service key) — and never the keys of an item someone else locked.
create or replace function public._ledger_key_open(p_key text)
returns boolean language sql stable security definer set search_path to '' as $$
  select not exists (select 1 from public.voice_note v
                      where v.audio_r2_key = p_key and v.private_by is not null and v.private_by is distinct from (select auth.uid()))
     and not exists (select 1 from public.inspiration_photo p
                      where p_key in (p.image_key, 'thumbs/' || p.image_key)
                        and p.private_by is not null and p.private_by is distinct from (select auth.uid()))
     and not exists (select 1 from public.document d
                      where d.private_by is not null and d.private_by is distinct from (select auth.uid())
                        and (d.storage_path = p_key
                             or (d.storage_path ~ '^scans/[^/]+/p[0-9]+\.avif$'
                                 and p_key like regexp_replace(d.storage_path, '/[^/]+$', '/') || '%')))
$$;
revoke all on function public._ledger_key_open(text) from public, anon;
grant execute on function public._ledger_key_open(text) to authenticated;
drop policy if exists storage_object_ledger_team_select on public.storage_object_ledger;
drop policy if exists storage_object_ledger_admin_select on public.storage_object_ledger;
create policy storage_object_ledger_admin_select on public.storage_object_ledger for select to authenticated
  using (is_admin() and _ledger_key_open(object_key));

-- Photos the team sees: Pem's own, or a line's photo once accepted — and shared (#43s2).
create or replace function public._inspiration_photo_shown(p_photo uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.inspiration_photo p
    where p.id = p_photo
      and (exists (select 1 from public."Contact" c where c.auth_user_id = p.author_id and c.is_admin)
           or exists (select 1 from public.journal_entry e
                      where e.photo_id = p.id and e.corrects_id is null and e.review is null
                        and e.visibility = 'team')))  -- #43s2
$function$;

-- The stream's colours: a voice note Pem reads as admin is not read once locked (#43s2).
create or replace function public._stream_item_readable(p_entry bigint, p_voice uuid, p_document uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select public.is_team() and case
    when p_entry is not null then public._stream_entry_readable(p_entry)
    when p_voice is not null then
      exists (select 1 from public.voice_note v
               where v.id = p_voice and (v.user_id = (select auth.uid()) or public.is_admin())
                 and (v.private_by is null or v.private_by = (select auth.uid())))  -- #43s2
      or exists (select 1 from public.journal_entry e
                  where e.voice_note_id = p_voice and e.corrects_id is null and public._stream_entry_readable(e.id))
    when p_document is not null then
      exists (select 1 from public.document d where d.id = p_document
                and (d.private_by is null or d.private_by = (select auth.uid())))  -- #43s2
      and not exists (select 1 from public.journal_entry e
                       where e.document_id = p_document and not public._stream_entry_readable(e.id))
    else false end
$function$;

-- Colourable: a locked voice note / scan only by its author; the PC (service key, no one) never (#43s2).
create or replace function public._stream_item_markable(p_entry bigint, p_voice uuid, p_document uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select case
    when p_entry is not null then exists (
      select 1 from public.journal_entry e
       where e.id = p_entry and e.voice_note_id is null and e.document_id is null and e.photo_id is null
         and e.corrects_id is null)
    when p_voice is not null then exists (select 1 from public.voice_note v where v.id = p_voice
                                            and (v.private_by is null or v.private_by = (select auth.uid())))  -- #43s2
    when p_document is not null then exists (
      select 1 from public.document d where d.id = p_document and d.kind in ('scan', 'recherche')
        and (d.private_by is null or d.private_by = (select auth.uid())))  -- #43s2
    else false end
$function$;

-- ── 4. Colours on a locked item: set, guessed (the PC) or decided by its author only. One trigger covers set_stream_mark,
--       guess_stream_mark and decide_stream_mark (all run as owner). The PC (service key) never marks a private item.
create or replace function public.stream_mark_private_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_owner uuid;
begin
  if new.entry_id is not null then
    select case when e.visibility = 'private' then e.author_id end into v_owner from journal_entry e where e.id = new.entry_id;
  elsif new.voice_note_id is not null then
    select v.private_by into v_owner from voice_note v where v.id = new.voice_note_id;
  elsif new.document_id is not null then
    select d.private_by into v_owner from document d where d.id = new.document_id;
  end if;
  if v_owner is not null and auth.uid() is distinct from v_owner then
    raise exception 'private' using errcode = '42501', detail = 'Locked by its author.';
  end if;
  return new;
end;
$$;
revoke all on function public.stream_mark_private_guard() from public, anon, authenticated;
drop trigger if exists trg_stream_mark_private_guard on public.stream_mark;
create trigger trg_stream_mark_private_guard before insert or update on public.stream_mark
  for each row execute function public.stream_mark_private_guard();

-- ── 5. A moment never takes a paper locked by someone else (save_moment, save_provenance_step run as owner).
create or replace function public.moment_document_private_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.document_id is not null and (tg_op = 'INSERT' or new.document_id is distinct from old.document_id)
     and exists (select 1 from document d where d.id = new.document_id and d.private_by is not null
                   and d.private_by is distinct from auth.uid()) then
    raise exception 'not_found' using errcode = 'P0002', detail = 'document';
  end if;
  return new;
end;
$$;
revoke all on function public.moment_document_private_guard() from public, anon, authenticated;
drop trigger if exists trg_moment_document_private_guard on public.moment;
create trigger trg_moment_document_private_guard before insert or update of document_id on public.moment
  for each row execute function public.moment_document_private_guard();

-- ── 5b. No one but its author links a private line (inspiration_photo_set_text runs as owner and links before it
--        writes; review miss 3). The service key is not stopped (the PC's links are refused upstream by visibility).
create or replace function public.journal_entry_link_private_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.entry_id is not null and auth.uid() is not null
     and exists (select 1 from journal_entry e where e.id = new.entry_id and e.visibility = 'private'
                   and e.author_id is distinct from auth.uid()) then
    raise exception 'private' using errcode = '42501', detail = 'Locked by its author.';
  end if;
  return new;
end;
$$;
revoke all on function public.journal_entry_link_private_guard() from public, anon, authenticated;
drop trigger if exists trg_journal_entry_link_private_guard on public.journal_entry_link;
create trigger trg_journal_entry_link_private_guard before insert or update of entry_id on public.journal_entry_link
  for each row execute function public.journal_entry_link_private_guard();

-- ── 6. New lines. A correction takes its line's visibility (slice 1) and, on a private line, is written by its author
--       only (#43s2: inspiration_photo_set_text runs as owner). A new line carrying a locked media is private, and only
--       its author writes one (the PC's second transcript of a locked voice note, a race).
create or replace function public.journal_entry_visibility_follow()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_vis    text;   -- #43s2
  v_author uuid;   -- #43s2
  v_owner  uuid;   -- #43s2
begin
  if new.corrects_id is not null then
    select r.visibility, r.author_id into v_vis, v_author from public.journal_entry r where r.id = new.corrects_id;
    new.visibility := v_vis;
    -- #43s2: nobody but its author corrects a private line.
    if v_vis = 'private' and auth.uid() is not null and new.author_id is distinct from v_author then
      raise exception 'private' using errcode = '42501', detail = 'Locked by its author.';
    end if;
  else
    new.visibility := 'team';
    -- #43s2: a line carrying a locked media follows it.
    v_owner := coalesce((select v.private_by from public.voice_note v where v.id = new.voice_note_id),
                        (select p.private_by from public.inspiration_photo p where p.id = new.photo_id),
                        (select d.private_by from public.document d where d.id = new.document_id));
    if v_owner is not null then
      if new.author_id is distinct from v_owner then
        raise exception 'media_private' using errcode = '42501', detail = 'Locked by its author.';
      end if;
      new.visibility := 'private';
    end if;
  end if;
  return new;
end;
$function$;

-- ── 7. The door: slice 1's body; a line carrying a voice note, a photo or a scan now locks with it (#43s2).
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
    if exists (select 1 from public.studio_task s where s.kind = 'rappel' and s.journal_entry_id = v_root.id) then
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

drop function if exists public.locked_media(uuid[], uuid[], uuid[], integer, integer, uuid, text);
-- ── 8. « 🔒 Privé · <name> »: what others may know of a locked media — that it is there, whose it is, where it is
--       filed. No words, no key. Asked by ids (a screen holding a link), by home (a work, a person, an idea, a folder),
--       or with no argument at all: every media locked by someone else (the Vault reads all its papers at once).
create or replace function public.locked_media(
  p_voice uuid[] default null, p_photo uuid[] default null, p_document uuid[] default null,
  p_oeuvre integer default null, p_contact integer default null, p_concept uuid default null, p_folder text default null,
  p_kinds text[] default null)
returns table (kind text, id uuid, author text, created_at timestamptz,
               oeuvre_id integer, contact_id integer, concept_id uuid, folder text)
language sql stable security definer set search_path to '' as $$
  -- Never more than the reader saw before the lock (review B4): a voice note was read by its author and Pem only; a
  -- photo by Pem, or by the team once its line was accepted or when Pem took it; a paper by the whole team.
  with me as (select (select auth.uid()) as uid, public.is_admin() as admin,
                     num_nonnulls(p_voice, p_photo, p_document, p_oeuvre, p_contact, p_concept, p_folder) = 0 as every
               where public.is_team()),
  m as (
    select 'voice'::text as kind, v.id, v.private_by, v.created_at, v.oeuvre_id, null::integer as contact_id, v.concept_id, null::text as folder
      from public.voice_note v, me
     where v.private_by is not null and v.private_by is distinct from me.uid and me.admin
       and (p_kinds is null or 'voice' = any(p_kinds))
       and (me.every or v.id = any(p_voice)
            or (p_oeuvre is not null and v.oeuvre_id = p_oeuvre)
            or (p_concept is not null and v.concept_id = p_concept))
    union all
    select 'photo', p.id, p.private_by, p.created_at, p.oeuvre_id, null, p.concept_id, null
      from public.inspiration_photo p, me
     where p.private_by is not null and p.private_by is distinct from me.uid
       and (p_kinds is null or 'photo' = any(p_kinds))
       and (me.admin
            or exists (select 1 from public."Contact" c where c.auth_user_id = p.author_id and c.is_admin)
            or exists (select 1 from public.journal_entry e where e.photo_id = p.id and e.corrects_id is null and e.review is null))
       and (me.every or p.id = any(p_photo)
            or (p_oeuvre is not null and p.oeuvre_id = p_oeuvre)
            or (p_concept is not null and p.concept_id = p_concept))
    union all
    select 'document', d.id, d.private_by, d.created_at, d.oeuvre_id, d.contact_id, d.concept_id, d.folder
      from public.document d, me
     where d.private_by is not null and d.private_by is distinct from me.uid
       and (p_kinds is null or 'document' = any(p_kinds))
       and (me.every or d.id = any(p_document)
            or (p_oeuvre is not null and (d.oeuvre_id = p_oeuvre or p_oeuvre = any(coalesce(d.oeuvre_ids, '{}'))))
            or (p_contact is not null and d.contact_id = p_contact)
            or (p_concept is not null and d.concept_id = p_concept)
            or (p_folder is not null and d.folder = p_folder))
  )
  select m.kind, m.id,
         coalesce(nullif(btrim(c."Prénom"), ''), nullif(btrim(concat_ws(' ', c."Prénom", c."Nom")), ''), '?'),
         m.created_at, m.oeuvre_id, m.contact_id, m.concept_id, m.folder
    from m
    left join lateral (select c."Prénom", c."Nom" from public."Contact" c where c.auth_user_id = m.private_by limit 1) c on true
   order by m.created_at desc
   limit 200
$$;
revoke all on function public.locked_media(uuid[], uuid[], uuid[], integer, integer, uuid, text, text[]) from public, anon;
grant execute on function public.locked_media(uuid[], uuid[], uuid[], integer, integer, uuid, text, text[]) to authenticated;

-- ── 9. A locked recording or photo gets a new file name (review B1). Both sit in the public image bucket: whoever once
--       had the address could still open it. After a lock the app copies the file to a fresh random key, records it
--       here, then deletes the old file (and the photo's thumbnail): the old address dies. Author only, locked only.
create or replace function public.move_locked_media_key(p_kind text, p_id uuid, p_key text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_uid uuid := auth.uid();
  v_old text;
begin
  if v_uid is null or not is_team() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  if p_kind = 'voice' then
    select audio_r2_key into v_old from voice_note where id = p_id and private_by = v_uid for update;
    if not found or v_old is null then return jsonb_build_object('refused', 'not_found'); end if;
    if p_key is null or p_key !~ ('^voice-note/' || p_id::text || '/[0-9a-f]{32}\.(webm|m4a|ogg|mp4|mp3|wav)$') then
      return jsonb_build_object('refused', 'bad_key');
    end if;
    update voice_note set audio_r2_key = p_key where id = p_id;
  elsif p_kind = 'photo' then
    select image_key into v_old from inspiration_photo where id = p_id and private_by = v_uid for update;
    if not found then return jsonb_build_object('refused', 'not_found'); end if;
    if p_key is null or p_key !~ '^inspiration/[A-Za-z0-9_-]{8,120}\.avif$' then
      return jsonb_build_object('refused', 'bad_key');
    end if;
    update inspiration_photo set image_key = p_key where id = p_id;
  else
    return jsonb_build_object('refused', 'kind');
  end if;
  if p_key = v_old then
    return jsonb_build_object('unchanged', true);
  end if;
  return jsonb_build_object('ok', true, 'old_key', v_old);
end;
$$;
revoke all on function public.move_locked_media_key(text, uuid, text) from public, anon;
grant execute on function public.move_locked_media_key(text, uuid, text) to authenticated;

commit;
