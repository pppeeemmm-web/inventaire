-- Stream colours, step 2 — the colours of the day's items, guessed by the studio PC and changed by hand.
-- Design: docs/archive/design/2026-11-30/StreamDecide.md (Pem's answers of 30/11: « I'll trust your guesses, but I will be
-- able to change them »), scope sheet docs/archive/design/2026-11-30/StreamColours2.scope.md (part 1: this file + its test).
-- Step 1 (colours by kind, no SQL): docs/archive/design/2026-11-29/StreamColours.md.
--
-- NOT LIVE. Written by a side session, proved on the throwaway copy (stream_mark.test.sql); the lead checks it against
-- live and asks Pem; live only on Pem's OK in the lead's conversation.
--
-- Read live 2026-11-30 before writing: ai_job_kind_ck = embed, voice, describe, card, web, equipment, scan;
-- journal_purge_tests md5(pg_get_functiondef) 21b739935d1e542860d139db7f132b8e (its body is rebuilt at the end of this
-- file with three additions, marked « stream_mark »); journal_entry_team_select, voice_note_team_select,
-- document_team_all as quoted in _stream_entry_readable / _stream_item_readable below; journal_purge_ids(),
-- _journal_entry_mine(), _journal_entry_held() present. Re-read all of these before applying: if one changed, stop.
--
-- One row = the colours of ONE item of the Journal stream. An item is keyed (exactly one of):
--   voice_note_id — a voice note, whether or not it has a Journal line;
--   document_id   — a Vault scan or research note (kind 'scan' | 'recherche'), whether or not its text is in the Journal;
--   entry_id      — any other Journal line (not a voice line, not a scan / document line, not a photo line, not a
--                   correction: those are shown through their voice note / document / photo, or as the original).
-- state:
--   guessed — written by the studio PC through guess_stream_mark (service role only); never over a hand colour;
--   set     — Pem by hand (or Pem accepting a team member's change); streams may be empty = « no colour by hand »,
--             so the PC never guesses that item again;
--   waiting — a team member's change, for Pem (« À décider »); shown only to its author and Pem.
-- What an item shows: its live set mark, else its live guessed mark, else its colour by kind (lib/journal/streams.ts).
-- A changed colour keeps the old row as history (removed_at), never deleted — except by the Test purge (its own
-- entries) and with its voice note or document when the team deletes one (cascade).
--
-- Writers: set_stream_mark, decide_stream_mark (authenticated, doors), guess_stream_mark (service role: the PC agent,
-- scripts/ai-agent/stream.mjs), journal_purge_tests (admin), the cascade from voice_note / document.
-- Readers (from part 3 on): the Journal day read (lib/journal/day-read.ts), « À décider » (lib/journal/team-inputs.ts),
-- Bureau IA's « À vérifier » (app/atelier/(portal)/ai/actions.ts), the archive export. Visitors never.

begin;

-- ── 1. The PC's run: a new ai_job kind ──────────────────────────────────────────────────────────────────────────
alter table public.ai_job drop constraint if exists ai_job_kind_ck;
alter table public.ai_job add constraint ai_job_kind_ck
  check (kind in ('embed', 'voice', 'describe', 'card', 'web', 'equipment', 'scan', 'stream'));
-- One guess run per item (target_id = 'entry:<id>' | 'voice:<uuid>' | 'document:<uuid>'); a failed one may be run again.
-- ai_job_one_open covers waiting / running only; this holds the done ones too.
create unique index if not exists ai_job_stream_one on public.ai_job (target_id)
  where kind = 'stream' and status <> 'failed';
-- A `stream` job is queued by the PC (service role); the team insert policy (card, equipment, scan) is left as it is.

-- ── 2. The table ────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.stream_mark (
  id             bigint generated always as identity primary key,
  entry_id       bigint references public.journal_entry(id) on delete restrict,
  voice_note_id  uuid   references public.voice_note(id) on delete cascade,
  document_id    uuid   references public.document(id) on delete cascade,
  streams        text[] not null,
  state          text   not null,
  set_by         uuid,
  set_at         timestamptz not null default now(),
  -- The PC run that made a guess (ai_job.id). Kept as a record, not a reference: a job row may be cleared by an admin
  -- without touching the colour history.
  from_job       bigint,
  decided_by     uuid,
  decided_at     timestamptz,
  removed_at     timestamptz,
  removed_by     uuid,
  constraint stream_mark_one_key_ck check (num_nonnulls(entry_id, voice_note_id, document_id) = 1),
  constraint stream_mark_state_ck check (state in ('guessed', 'set', 'waiting')),
  constraint stream_mark_streams_ck check (
    streams <@ array['creation', 'business', 'operations']::text[]
    and array_position(streams, null) is null
    and cardinality(streams) <= 3
    and (cardinality(streams) < 2 or streams[1] <> streams[2])
    and (cardinality(streams) < 3 or (streams[1] <> streams[3] and streams[2] <> streams[3]))
    and case state when 'guessed' then cardinality(streams) between 1 and 2
                   when 'waiting' then cardinality(streams) between 1 and 3
                   else true end),
  constraint stream_mark_who_ck check (
    case when state = 'guessed' then set_by is null and from_job is not null
         else set_by is not null and from_job is null end),
  constraint stream_mark_decided_ck check ((decided_at is null) = (decided_by is null)
                                           and (decided_at is null or state = 'set')),
  constraint stream_mark_removed_ck check ((removed_at is null) = (removed_by is null))
);

-- One live shown colour per item (one index per key: NULLs are distinct, a single index on the three would never fire).
create unique index if not exists stream_mark_shown_entry_uq on public.stream_mark (entry_id)
  where entry_id is not null and removed_at is null and state in ('guessed', 'set');
create unique index if not exists stream_mark_shown_voice_uq on public.stream_mark (voice_note_id)
  where voice_note_id is not null and removed_at is null and state in ('guessed', 'set');
create unique index if not exists stream_mark_shown_document_uq on public.stream_mark (document_id)
  where document_id is not null and removed_at is null and state in ('guessed', 'set');
-- One live waiting change per item and author.
create unique index if not exists stream_mark_waiting_entry_uq on public.stream_mark (entry_id, set_by)
  where entry_id is not null and removed_at is null and state = 'waiting';
create unique index if not exists stream_mark_waiting_voice_uq on public.stream_mark (voice_note_id, set_by)
  where voice_note_id is not null and removed_at is null and state = 'waiting';
create unique index if not exists stream_mark_waiting_document_uq on public.stream_mark (document_id, set_by)
  where document_id is not null and removed_at is null and state = 'waiting';
-- History reads by item.
create index if not exists stream_mark_entry_idx on public.stream_mark (entry_id) where entry_id is not null;
create index if not exists stream_mark_voice_idx on public.stream_mark (voice_note_id) where voice_note_id is not null;
create index if not exists stream_mark_document_idx on public.stream_mark (document_id) where document_id is not null;

-- ── 3. Guard: history is never rewritten ───────────────────────────────────────────────────────────────────────
-- An update may only remove a live row (removed_* once) or turn a waiting row into a set one (state + decided_* once);
-- every other column is frozen. A delete passes only for the Test purge's own entries (journal_purge_ids(), as the
-- labels) or when the item itself is gone (the cascade from a deleted voice note or document).
create or replace function public.stream_mark_guard()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if tg_op = 'DELETE' then
    if old.entry_id is not null and old.entry_id = any(journal_purge_ids()) then
      return old;
    end if;
    if old.voice_note_id is not null and not exists (select 1 from voice_note v where v.id = old.voice_note_id) then
      return old;
    end if;
    if old.document_id is not null and not exists (select 1 from document d where d.id = old.document_id) then
      return old;
    end if;
    raise exception 'stream_mark_no_delete' using errcode = '42501';
  end if;
  if new.id is distinct from old.id or new.entry_id is distinct from old.entry_id
     or new.voice_note_id is distinct from old.voice_note_id or new.document_id is distinct from old.document_id
     or new.streams is distinct from old.streams or new.set_by is distinct from old.set_by
     or new.set_at is distinct from old.set_at or new.from_job is distinct from old.from_job
     or old.removed_at is not null then
    raise exception 'stream_mark_append_only' using errcode = '23514',
      detail = 'A colour is only removed (once) or, waiting, decided (once); write a new row instead.';
  end if;
  if new.state is distinct from old.state
     and not (old.state = 'waiting' and new.state = 'set' and old.decided_at is null and new.decided_at is not null) then
    raise exception 'stream_mark_append_only' using errcode = '23514', detail = 'Only waiting → set, once.';
  end if;
  if (new.decided_at is distinct from old.decided_at or new.decided_by is distinct from old.decided_by)
     and not (old.decided_at is null and new.state = 'set' and old.state = 'waiting') then
    raise exception 'stream_mark_append_only' using errcode = '23514', detail = 'A decision is written once.';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_stream_mark_guard on public.stream_mark;
create trigger trg_stream_mark_guard before update or delete on public.stream_mark
  for each row execute function public.stream_mark_guard();

-- ── 4. Who may read an item (one source for the read rule and the doors) ──────────────────────────────────────
-- Definer functions skip RLS, so the item's own read rules are written out here, from the live policies of
-- 2026-11-30 (journal_entry_team_select, voice_note_team_select, document_team_all), plus: a hidden line only for an
-- admin (the app hides it from the team). If one of those policies changes, change this too.
-- An unreadable id and a missing id answer the same (false).
create or replace function public._stream_entry_readable(p_entry bigint)
returns boolean language sql stable security definer set search_path to '' as $$
  select public.is_team() and exists (
    select 1 from public.journal_entry e
     where e.id = p_entry
       and (e.visibility = 'team' or e.author_id = (select auth.uid()) or public.is_admin()
            or (e.corrects_id is not null and public._journal_entry_mine(e.corrects_id)))
       and (public.is_admin() or e.author_id = (select auth.uid())
            or (e.review is null and (e.corrects_id is null or not public._journal_entry_held(e.corrects_id)))
            or (e.corrects_id is not null and public._journal_entry_mine(e.corrects_id)))
       and (e.hidden_at is null or public.is_admin()))
$$;

-- A voice note: its own rule (its author, an admin) OR a line carrying it that the caller can read (team members see
-- each other's voice lines though voice_note_team_select hides the voice_note row from them).
-- A document: the Vault is the team's (document_team_all) — but a scan whose line is held, refused or private for the
-- caller keeps its colour to whoever may read that line.
create or replace function public._stream_item_readable(p_entry bigint, p_voice uuid, p_document uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select public.is_team() and case
    when p_entry is not null then public._stream_entry_readable(p_entry)
    when p_voice is not null then
      exists (select 1 from public.voice_note v
               where v.id = p_voice and (v.user_id = (select auth.uid()) or public.is_admin()))
      or exists (select 1 from public.journal_entry e
                  where e.voice_note_id = p_voice and e.corrects_id is null and public._stream_entry_readable(e.id))
    when p_document is not null then
      exists (select 1 from public.document d where d.id = p_document)
      and not exists (select 1 from public.journal_entry e
                       where e.document_id = p_document and not public._stream_entry_readable(e.id))
    else false end
$$;

-- An item that may carry a colour (principle 1: held here, not only by the screens).
create or replace function public._stream_item_markable(p_entry bigint, p_voice uuid, p_document uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select case
    when p_entry is not null then exists (
      select 1 from public.journal_entry e
       where e.id = p_entry and e.voice_note_id is null and e.document_id is null and e.photo_id is null
         and e.corrects_id is null)
    when p_voice is not null then exists (select 1 from public.voice_note v where v.id = p_voice)
    when p_document is not null then exists (
      select 1 from public.document d where d.id = p_document and d.kind in ('scan', 'recherche'))
    else false end
$$;

-- The streams as one fixed order (creation, business, operations), so two choices of the same colours compare equal.
create or replace function public._stream_norm(p_streams text[])
returns text[] language sql immutable set search_path to '' as $$
  select coalesce(array(select s from unnest(array['creation', 'business', 'operations']) with ordinality as o(s, n)
                         where s = any(coalesce(p_streams, '{}')) order by n), '{}')
$$;

-- ── 5. Read rule (closed) and grants ───────────────────────────────────────────────────────────────────────────
alter table public.stream_mark enable row level security;

drop policy if exists stream_mark_select on public.stream_mark;
create policy stream_mark_select on public.stream_mark for select to authenticated
  using (public.is_team()
         and public._stream_item_readable(entry_id, voice_note_id, document_id)
         and (state <> 'waiting' or set_by = (select auth.uid()) or public.is_admin()));

-- Writes only through the doors. Supabase's default privileges give new tables ALL to anon, authenticated and
-- service_role; service_role skips RLS, so its writes are taken back too: the PC writes a guess only through
-- guess_stream_mark, which refuses over a hand colour.
revoke all on public.stream_mark from anon, authenticated, public, service_role;
grant select on public.stream_mark to authenticated, service_role;

-- ── 6. Doors ───────────────────────────────────────────────────────────────────────────────────────────────────
-- set_stream_mark — Pem (admin): the colour is set; it replaces the live shown one (guessed or set), kept as history;
-- empty streams '{}' = « no colour by hand » (null is refused). A team member: their change waits for Pem (a second
-- one replaces their own waiting one; '{}', or the colour already shown, withdraws it). Exactly one key.
-- The truth on every answer:
--   { ok, mark_id, state } | { refused: 'forbidden' | 'not_found' | 'key' | 'streams' | 'nothing' }
--   'nothing' = it is already so (never « ok » when nothing changed).
create or replace function public.set_stream_mark(p_entry bigint, p_voice uuid, p_document uuid, p_streams text[])
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_me uuid := (select auth.uid());
  v_admin boolean := is_admin();
  v_streams text[] := _stream_norm(p_streams);
  v_cur record;
  v_id bigint;
begin
  if v_me is null or not is_team() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  if num_nonnulls(p_entry, p_voice, p_document) <> 1 then
    return jsonb_build_object('refused', 'key');
  end if;
  -- No colour is '{}', never null (a null list is a caller's mistake, not a choice).
  if p_streams is null or cardinality(v_streams) <> cardinality(p_streams)
     or exists (select 1 from unnest(p_streams) s where s is null) then
    return jsonb_build_object('refused', 'streams');
  end if;
  if not _stream_item_readable(p_entry, p_voice, p_document) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  if not _stream_item_markable(p_entry, p_voice, p_document) then
    return jsonb_build_object('refused', 'key');
  end if;
  -- One writer per item at a time.
  perform pg_advisory_xact_lock(hashtext('stream_mark:' || coalesce(p_entry::text, p_voice::text, p_document::text)));

  if v_admin then
    select id, state, streams into v_cur from stream_mark m
     where m.removed_at is null and m.state in ('guessed', 'set')
       and m.entry_id is not distinct from p_entry and m.voice_note_id is not distinct from p_voice
       and m.document_id is not distinct from p_document;
    if found and v_cur.state = 'set' and v_cur.streams = v_streams then
      return jsonb_build_object('refused', 'nothing');
    end if;
    if found then
      update stream_mark set removed_at = now(), removed_by = v_me where id = v_cur.id;
    end if;
    insert into stream_mark (entry_id, voice_note_id, document_id, streams, state, set_by)
    values (p_entry, p_voice, p_document, v_streams, 'set', v_me)
    returning id into v_id;
    return jsonb_build_object('ok', true, 'mark_id', v_id, 'state', 'set');
  end if;

  -- A team member.
  select id, streams into v_cur from stream_mark m
   where m.removed_at is null and m.state = 'waiting' and m.set_by = v_me
     and m.entry_id is not distinct from p_entry and m.voice_note_id is not distinct from p_voice
     and m.document_id is not distinct from p_document;
  if cardinality(v_streams) = 0 then
    if not found then
      return jsonb_build_object('refused', 'nothing');
    end if;
    update stream_mark set removed_at = now(), removed_by = v_me where id = v_cur.id;
    return jsonb_build_object('ok', true, 'mark_id', v_cur.id, 'state', 'withdrawn');
  end if;
  if found and v_cur.streams = v_streams then
    return jsonb_build_object('refused', 'nothing');
  end if;
  -- Choosing the colour already shown: nothing to ask Pem — their own waiting change, if any, is withdrawn.
  if exists (
       select 1 from stream_mark m
        where m.removed_at is null and m.state in ('guessed', 'set') and m.streams = v_streams
          and m.entry_id is not distinct from p_entry and m.voice_note_id is not distinct from p_voice
          and m.document_id is not distinct from p_document) then
    if not found then
      return jsonb_build_object('refused', 'nothing');
    end if;
    update stream_mark set removed_at = now(), removed_by = v_me where id = v_cur.id;
    return jsonb_build_object('ok', true, 'mark_id', v_cur.id, 'state', 'withdrawn');
  end if;
  if found then
    update stream_mark set removed_at = now(), removed_by = v_me where id = v_cur.id;
  end if;
  insert into stream_mark (entry_id, voice_note_id, document_id, streams, state, set_by)
  values (p_entry, p_voice, p_document, v_streams, 'waiting', v_me)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'mark_id', v_id, 'state', 'waiting');
end;
$$;

-- decide_stream_mark — Pem's answer to a team member's waiting change (« À décider »).
-- accepted: the change becomes the item's colour (the live shown one kept as history); refused: the change is removed.
--   { ok, mark_id, state } | { refused: 'forbidden' | 'decision' | 'gone' }
create or replace function public.decide_stream_mark(p_mark bigint, p_decision text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_me uuid := (select auth.uid());
  v_m stream_mark%rowtype;
begin
  if v_me is null or not is_admin() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  if p_decision is null or p_decision not in ('accepted', 'refused') then
    return jsonb_build_object('refused', 'decision');
  end if;
  select * into v_m from stream_mark where id = p_mark;
  if not found then
    return jsonb_build_object('refused', 'gone');
  end if;
  perform pg_advisory_xact_lock(hashtext('stream_mark:' ||
    coalesce(v_m.entry_id::text, v_m.voice_note_id::text, v_m.document_id::text)));
  select * into v_m from stream_mark where id = p_mark and state = 'waiting' and removed_at is null for update;
  if not found then
    return jsonb_build_object('refused', 'gone');
  end if;
  if p_decision = 'refused' then
    update stream_mark set removed_at = now(), removed_by = v_me where id = p_mark;
    return jsonb_build_object('ok', true, 'mark_id', p_mark, 'state', 'refused');
  end if;
  update stream_mark set removed_at = now(), removed_by = v_me
   where removed_at is null and state in ('guessed', 'set')
     and entry_id is not distinct from v_m.entry_id and voice_note_id is not distinct from v_m.voice_note_id
     and document_id is not distinct from v_m.document_id;
  update stream_mark set state = 'set', decided_at = now(), decided_by = v_me where id = p_mark;
  return jsonb_build_object('ok', true, 'mark_id', p_mark, 'state', 'set');
end;
$$;

-- guess_stream_mark — the studio PC's guess (service role only). Written only when the item has no live colour of
-- any state: a hand colour (set, or a team member's waiting change) always wins, and a guess is made once.
-- The job must be this item's `stream` run. 1 or 2 streams (« ? » = no call, the job alone records it).
--   { ok, mark_id } | { refused: 'hand' | 'already' | 'streams' | 'job' | 'gone' | 'key' }
create or replace function public.guess_stream_mark(p_entry bigint, p_voice uuid, p_document uuid, p_streams text[], p_job bigint)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_streams text[] := _stream_norm(p_streams);
  v_target text;
  v_state text;
  v_id bigint;
begin
  if num_nonnulls(p_entry, p_voice, p_document) <> 1 then
    return jsonb_build_object('refused', 'key');
  end if;
  if p_streams is null or cardinality(v_streams) <> cardinality(p_streams) or cardinality(v_streams) not between 1 and 2 then
    return jsonb_build_object('refused', 'streams');
  end if;
  v_target := case when p_entry is not null then 'entry:' || p_entry
                   when p_voice is not null then 'voice:' || p_voice
                   else 'document:' || p_document end;
  if not exists (select 1 from ai_job j where j.id = p_job and j.kind = 'stream' and j.target_id = v_target
                   and j.status in ('running', 'done')) then
    return jsonb_build_object('refused', 'job');
  end if;
  if not _stream_item_markable(p_entry, p_voice, p_document) then
    return jsonb_build_object('refused', 'gone');
  end if;
  perform pg_advisory_xact_lock(hashtext('stream_mark:' || coalesce(p_entry::text, p_voice::text, p_document::text)));
  select m.state into v_state from stream_mark m
   where m.removed_at is null
     and m.entry_id is not distinct from p_entry and m.voice_note_id is not distinct from p_voice
     and m.document_id is not distinct from p_document
   order by (m.state = 'guessed') limit 1;
  if found then
    return jsonb_build_object('refused', case when v_state = 'guessed' then 'already' else 'hand' end);
  end if;
  -- A colour that was set and then removed by hand counts as a hand colour too (Pem cleared it on purpose).
  if exists (select 1 from stream_mark m
              where m.state = 'set'
                and m.entry_id is not distinct from p_entry and m.voice_note_id is not distinct from p_voice
                and m.document_id is not distinct from p_document) then
    return jsonb_build_object('refused', 'hand');
  end if;
  insert into stream_mark (entry_id, voice_note_id, document_id, streams, state, from_job)
  values (p_entry, p_voice, p_document, v_streams, 'guessed', p_job)
  returning id into v_id;
  return jsonb_build_object('ok', true, 'mark_id', v_id);
end;
$$;

revoke all on function public.stream_mark_guard() from public, anon, authenticated;
revoke all on function public._stream_entry_readable(bigint) from public, anon;
grant execute on function public._stream_entry_readable(bigint) to authenticated, service_role;
revoke all on function public._stream_item_readable(bigint, uuid, uuid) from public, anon;
grant execute on function public._stream_item_readable(bigint, uuid, uuid) to authenticated, service_role;
revoke all on function public._stream_item_markable(bigint, uuid, uuid) from public, anon, authenticated;
revoke all on function public._stream_norm(text[]) from public, anon, authenticated;
revoke all on function public.set_stream_mark(bigint, uuid, uuid, text[]) from public, anon;
grant execute on function public.set_stream_mark(bigint, uuid, uuid, text[]) to authenticated;
revoke all on function public.decide_stream_mark(bigint, text) from public, anon;
grant execute on function public.decide_stream_mark(bigint, text) to authenticated;
revoke all on function public.guess_stream_mark(bigint, uuid, uuid, text[], bigint) from public, anon, authenticated;
grant execute on function public.guess_stream_mark(bigint, uuid, uuid, text[], bigint) to service_role;

-- ── 7. The Test purge removes the colours of what it deletes ──────────────────────────────────────────────────
-- Rebuilt from its LIVE body read on 2026-11-30 (md5 21b739935d1e542860d139db7f132b8e). The changes, marked
-- « stream_mark »: the voice notes / documents it will delete are worked out before the dry run (read only, same
-- rule), so the dry run counts the colours too; the colours of the purged lines are deleted under
-- pem.journal_purge_ids (the lines' FK is restrict); the colours of the voice notes / documents it deletes go with them
-- (cascade); the PC's `stream` runs for every purged item are deleted after; `colours` in both answers.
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
  v_colours int := 0;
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

  select count(*) into v_reminders from studio_task where kind = 'rappel' and journal_entry_id = any(v_ids);

  -- stream_mark: worked out before the dry run (read only) so both answers count the same colours.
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
  delete from stream_mark where entry_id = any(v_ids);  -- stream_mark: the lines' colours (restrict FK)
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

  delete from voice_note where id = any(v_voice);          -- stream_mark: their colours go with them (cascade)
  delete from inspiration_photo where id = any(v_photo);
  delete from ai_job where kind = 'scan' and target_id = any(select id::text from unnest(v_docs) id);
  delete from ai_job where kind = 'web' and payload->>'mode' = 'name'
     and payload->>'entry_id' = any(select id::text from unnest(v_ids) id);
  get diagnostics v_lookups = row_count;
  delete from document where id = any(v_docs);            -- stream_mark: their colours go with them (cascade)
  -- stream_mark: the PC's runs for the purged items.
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
-- Grants as live (authenticated, service_role; the body refuses anyone but an admin), restated revoke-first.
revoke execute on function public.journal_purge_tests(boolean) from public, anon;
grant execute on function public.journal_purge_tests(boolean) to authenticated, service_role;

commit;
