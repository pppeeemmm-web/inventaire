-- NOTE (02/12): journal_entry_link_submit below is REPLACED by rating.sql (step 4: it also clears a rating).
-- Team inputs (design docs/archive/design/2026-11-29/TeamInputs.md). LIVE 2026-11-29 on Pem's OK of these exact statements
-- (« Yes, go »), proven first on the throwaway Docker copy; applied without the begin / commit lines (the migration
-- tool wraps them). Rebuilt functions start from their LIVE body (md5 checked 29/11):
--   journal_entry_guard 4fcc820c4ae7b85eab0edaa28b0f9d6b · journal_entry_link_guard 8ee609d3e9802610b64106c1b55a983d
--   journal_scale 77ca5ac96675c4b32b1766097d3eb264
-- Rule (principle 1): an input written by a signed-in team member who is not admin is HELD (review = 'pending')
-- until Pem decides: accept (review back to null = in the stream), park ('parked'), refuse ('refused').
-- The mark lives on the input's one row in the stream (journal_entry); a photo or a scanned paper is held with it.

begin;

-- md5 guard: stop if a live body changed since the design was read.
do $$
begin
  if md5(pg_get_functiondef('public.journal_entry_guard()'::regprocedure)) <> '4fcc820c4ae7b85eab0edaa28b0f9d6b'
     or md5(pg_get_functiondef('public.journal_entry_link_guard()'::regprocedure)) <> '8ee609d3e9802610b64106c1b55a983d'
     or md5(pg_get_functiondef('public.journal_scale(date,integer,text)'::regprocedure)) <> '77ca5ac96675c4b32b1766097d3eb264' then
    raise exception 'live body changed since 2026-11-29: re-read before applying';
  end if;
end $$;

-- S1. The mark, on the input itself (no new table: pending_changes holds edits to works, share_inbox is private
-- and expires, kaizen is system-only).
alter table public.journal_entry
  add column review text,
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references auth.users(id),
  add column document_id uuid references public.document(id) on delete restrict;
alter table public.journal_entry
  add constraint journal_entry_review_ck check (review is null or review in ('pending', 'parked', 'refused')),
  add constraint journal_entry_review_root_ck check (review is null or corrects_id is null);
create index journal_entry_review_idx on public.journal_entry (review, event_on) where review is not null;
create index journal_entry_document_idx on public.journal_entry (document_id) where document_id is not null;

-- Held for readers other than Pem and the author: pending and refused always; parked per Pem's answer (Q1 —
-- written here as « Pem + author »; if Pem says « the whole team », drop 'parked' from this list).
create or replace function public._journal_entry_held(p_entry bigint)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.journal_entry e
                 where e.id = p_entry and e.review in ('pending', 'refused', 'parked'))
$$;
revoke all on function public._journal_entry_held(bigint) from public, anon;
grant execute on function public._journal_entry_held(bigint) to authenticated;

-- S2. Who may set the mark. A signed-in non-admin's new root entry is held, whatever it sends.
create or replace function public.journal_entry_submit()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if auth.uid() is not null and not is_admin() then
    new.review := case when new.corrects_id is null then 'pending' else null end;
    new.reviewed_at := null;
    new.reviewed_by := null;
  end if;
  return new;
end;
$$;
create trigger trg_journal_entry_submit before insert on public.journal_entry
  for each row execute function public.journal_entry_submit();

-- journal_entry_guard, rebuilt from the live body: + document_id append-only; + review only by an admin.
create or replace function public.journal_entry_guard()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_moving boolean := coalesce(current_setting('pem.journal_move', true), '') = 'on';
begin
  if tg_op = 'DELETE' then
    raise exception 'journal_no_delete' using errcode = '42501',
      detail = 'Journal entries are never deleted; an admin can hide one.';
  end if;

  if new.body is distinct from old.body
     or new.kind is distinct from old.kind
     or ((new.event_on is distinct from old.event_on or new.event_precision is distinct from old.event_precision) and not v_moving)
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

  if (new.visibility is distinct from old.visibility
      or new.hidden_at is distinct from old.hidden_at
      or new.hidden_by is distinct from old.hidden_by
      or new.review is distinct from old.review
      or new.reviewed_at is distinct from old.reviewed_at
      or new.reviewed_by is distinct from old.reviewed_by)
     and auth.uid() is not null and not is_admin() then
    raise exception 'journal_admin_only' using errcode = '42501',
      detail = 'Only an admin changes visibility, hides an entry or decides on a submitted one.';
  end if;

  return new;
end;
$function$;

-- S3. Reading: a held entry (and its corrections) is seen only by Pem (admin) and its author.
drop policy journal_entry_team_select on public.journal_entry;
create policy journal_entry_team_select on public.journal_entry for select to authenticated using (
  is_team()
  and ((visibility = 'team') or (author_id = (select auth.uid())) or is_admin()
       or ((corrects_id is not null) and _journal_entry_mine(corrects_id)))
  and (is_admin() or author_id = (select auth.uid())
       or (review is null and (corrects_id is null or not _journal_entry_held(corrects_id)))
       or (corrects_id is not null and _journal_entry_mine(corrects_id)))
);

-- S4. Links: a team member's link is a suggestion Pem confirms ('team'), never a confirmed link.
alter table public.journal_entry_link drop constraint journal_entry_link_proposed_ck;
alter table public.journal_entry_link add constraint journal_entry_link_proposed_ck
  check (proposed_by in ('pem', 'ai', 'team'));

create or replace function public.journal_entry_link_submit()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if auth.uid() is not null and not is_admin() then
    new.proposed_by := 'team';
    new.validated_at := null;
    new.rejected_at := null;
    new.rejected_by := null;
  end if;
  return new;
end;
$$;
create trigger trg_journal_entry_link_submit before insert on public.journal_entry_link
  for each row execute function public.journal_entry_link_submit();
-- (journal_entry_link_guard unchanged: proposed_by stays append-only; validate / reject stay admin by RLS.)

-- S5. Photos: a team member may add one; it is seen by others only once its entry is accepted.
create or replace function public._inspiration_photo_shown(p_photo uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (
    select 1 from public.inspiration_photo p
    where p.id = p_photo
      and (exists (select 1 from public."Contact" c where c.auth_user_id = p.author_id and c.is_admin)
           or exists (select 1 from public.journal_entry e
                      where e.photo_id = p.id and e.corrects_id is null and e.review is null)))
$$;
revoke all on function public._inspiration_photo_shown(uuid) from public, anon;
grant execute on function public._inspiration_photo_shown(uuid) to authenticated;

drop policy inspiration_photo_team_select on public.inspiration_photo;
create policy inspiration_photo_team_select on public.inspiration_photo for select to authenticated using (
  is_team() and (is_admin() or author_id = (select auth.uid()) or _inspiration_photo_shown(id))
);
create policy inspiration_photo_team_insert on public.inspiration_photo for insert to authenticated with check (
  is_team() and author_id = (select auth.uid())
);
-- (The admin insert policy stays; update / delete stay admin.)

-- S6. Day counts (journal_scale), rebuilt from the live body: held entries and held photos are not counted.
create or replace function public.journal_scale(p_before date default null::date, p_limit integer default 14, p_grain text default 'day'::text)
 returns table(bucket date, entries integer, voices integer, photos integer, remarks integer, creation integer, proposals integer)
 language sql
 stable
 set search_path to 'public'
as $function$
  with src as (
    select e.event_on as d, case when e.photo_id is null then 1 else 0 end as e, 0 as v, 0 as p, 0 as r, 0 as c,
      (select count(*) from journal_entry_link l
        where l.entry_id = e.id and l.proposed_by = 'ai' and l.validated_at is null and l.rejected_at is null)::int as s
    from journal_entry e
    where e.corrects_id is null and e.hidden_at is null and (e.review is null or e.review = 'parked')
    union all
    select (v.created_at at time zone 'Europe/Paris')::date, 0, 1, 0, 0, 0, 0
    from voice_note v
    where not exists (select 1 from journal_entry e where e.voice_note_id = v.id)
    union all
    select p.day, 0, 0, 1, 0, 0, 0 from inspiration_photo p
    where p.hidden_at is null
      and not exists (select 1 from journal_entry e
                      where e.photo_id = p.id and e.corrects_id is null and e.review in ('pending', 'refused'))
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
