-- Bibliothèque — other people's books, read / to read / to find (docs/archive/design/2026-11-30/ReadingList.md, scope sheet
-- docs/archive/design/2026-12-01/Bibliotheque.scope.md, slice A). Pem 30/11: « You build it now ».
--
-- A book is a Vault paper (`document`) with a reading status; no new table. A Journal line links to a paper through a
-- fifth link target, `journal_entry_link.document_id`. One door, `save_reading`, writes the book (and its author card,
-- and the Journal link) all or nothing. Read rules: `document_team_all` and the link rules stay as they are (team only).
--
-- Proof on the throwaway copy first (bibliotheque.test.sql); live only on Pem's OK in the lead's conversation.

begin;

-- 1. Reading fields on the paper --------------------------------------------------------------------------------------
alter table public.document
  add column if not exists reading_status    text,
  add column if not exists read_on           date,
  add column if not exists read_on_precision text,
  add column if not exists read_on_circa     boolean not null default false,
  add column if not exists acquisition       text;

alter table public.document drop constraint if exists document_reading_status_ck;
alter table public.document add constraint document_reading_status_ck
  check (reading_status is null or reading_status in ('a_trouver', 'a_lire', 'en_cours', 'lu', 'laisse'));

alter table public.document drop constraint if exists document_reading_kind_ck;
alter table public.document add constraint document_reading_kind_ck
  check (reading_status is null or kind in ('livre', 'magazine', 'article', 'pdf', 'site', 'audio'));

alter table public.document drop constraint if exists document_read_on_precision_ck;
alter table public.document add constraint document_read_on_precision_ck
  check (read_on_precision is null or read_on_precision in ('day', 'month', 'year', 'decade'));

alter table public.document drop constraint if exists document_acquisition_ck;
alter table public.document add constraint document_acquisition_ck
  check (acquisition is null or acquisition in ('neuf', 'occasion', 'emprunt'));

alter table public.document drop constraint if exists document_read_on_decade_ck;
alter table public.document add constraint document_read_on_decade_ck
  check (read_on_precision is distinct from 'decade' or read_on is null
         or (to_char(read_on, 'MM-DD') = '01-01' and extract(year from read_on)::int % 10 = 0));

alter table public.document drop constraint if exists document_read_on_circa_ck;
alter table public.document add constraint document_read_on_circa_ck
  check (not read_on_circa or read_on is not null);

alter table public.document drop constraint if exists document_read_on_precision_needs_date_ck;
alter table public.document add constraint document_read_on_precision_needs_date_ck
  check (read_on_precision is null or read_on is not null);

create index if not exists document_reading_idx on public.document (reading_status) where reading_status is not null;

comment on column public.document.reading_status is
  'Bibliothèque: a_trouver · a_lire · en_cours · lu · laisse; null = not a reading. The app writes it through save_reading (document_team_all still lets team write the row).';

-- 2. A Journal line can link to a paper --------------------------------------------------------------------------------
alter table public.journal_entry_link
  add column if not exists document_id uuid references public.document(id) on delete restrict;

alter table public.journal_entry_link drop constraint if exists journal_entry_link_target_ck;
alter table public.journal_entry_link add constraint journal_entry_link_target_ck
  check (num_nonnulls(oeuvre_id, concept_id, target_entry_id, contact_id, document_id) = 1);

create unique index if not exists journal_entry_link_entry_document_uq
  on public.journal_entry_link (entry_id, document_id) where document_id is not null;
create index if not exists journal_entry_link_document_idx
  on public.journal_entry_link (document_id) where document_id is not null;

-- Targets stay append-only: document_id joins the immutable columns (the rest is the live definition, unchanged).
create or replace function public.journal_entry_link_guard()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  v_merging boolean := coalesce(current_setting('pem.contact_merge', true), '') = 'on';
begin
  if tg_op = 'DELETE' then
    if v_merging and old.contact_id is not null then
      return old;
    end if;
    if old.entry_id = any(journal_purge_ids()) or old.target_entry_id = any(journal_purge_ids()) then
      return old;
    end if;
    raise exception 'journal_no_delete' using errcode = '42501';
  end if;
  if new.entry_id is distinct from old.entry_id
     or new.oeuvre_id is distinct from old.oeuvre_id
     or new.concept_id is distinct from old.concept_id
     or new.target_entry_id is distinct from old.target_entry_id
     or new.document_id is distinct from old.document_id
     or (new.contact_id is distinct from old.contact_id and not (v_merging and old.contact_id is not null and new.contact_id is not null))
     or new.relation is distinct from old.relation
     or new.proposed_by is distinct from old.proposed_by
     or new.created_by is distinct from old.created_by then
    raise exception 'journal_append_only' using errcode = '23514';
  end if;
  return new;
end;
$function$;

-- Insert rule: as live, plus « the paper exists » when a document is the target.
drop policy if exists journal_entry_link_team_insert on public.journal_entry_link;
create policy journal_entry_link_team_insert on public.journal_entry_link
  for insert to authenticated
  with check (
    is_team()
    and created_by = (select auth.uid())
    and exists (select 1 from public.journal_entry e where e.id = journal_entry_link.entry_id)
    and (contact_id is null or exists (select 1 from public."Contact" c where c."ContactID" = journal_entry_link.contact_id))
    and (document_id is null or exists (select 1 from public.document d where d.id = journal_entry_link.document_id))
  );

-- 3. « Auteur » sphere ------------------------------------------------------------------------------------------------
insert into public.contact_sphere (key, label_fr, label_en, position)
values ('author', 'Auteur', 'Author', 140)
on conflict (key) do nothing;

-- 4. The door ---------------------------------------------------------------------------------------------------------
-- p: { name (title), kind, reading_status, read_on, read_on_precision, read_on_circa, acquisition, local_location,
--      external_url, notes, contact_id | author_name, concept_id }
-- p_id null = a new book; on an edit a key left out of p keeps its stored value (only sent keys change).
-- p_entry = also link this Journal line to it.
-- Returns { ok, document } · { unchanged, document } · { refused }; never « ok » when nothing was written (principle 3).
-- Errors that must roll back the author card raise; the app words them.
create or replace function public.save_reading(p_id uuid, p jsonb, p_entry bigint default null)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_old     public.document;
  v_row     public.document;
  v_res     jsonb;
  v_author  text := btrim(coalesce(p->>'author_name', ''));
  v_title   text;
  v_kind    text;
  v_status  text;
  v_contact int;
  v_concept uuid;
  v_notes   text;
  v_url     text;
  v_place   text;
  v_source  text;
  v_read    date;
  v_prec    text;
  v_circa   boolean;
  v_acq     text;
  v_linked  boolean := false;
begin
  if not public.is_team() then
    return jsonb_build_object('refused', 'forbidden');
  end if;

  if p_id is not null then
    select * into v_old from public.document where id = p_id for update;
    if not found then
      return jsonb_build_object('refused', 'not_found');
    end if;
    if v_old.reading_status is null then
      return jsonb_build_object('refused', 'not_a_reading');
    end if;
  end if;

  -- Merge: a sent key wins, a missing key keeps the stored value (new book: missing = empty).
  v_title   := btrim(case when p ? 'name' then coalesce(p->>'name', '') else coalesce(v_old.name, '') end);
  v_kind    := case when p ? 'kind' then coalesce(nullif(p->>'kind', ''), 'livre') else coalesce(v_old.kind, 'livre') end;
  v_status  := case when p ? 'reading_status' then nullif(p->>'reading_status', '') else v_old.reading_status end;
  v_contact := case when p ? 'contact_id' then nullif(p->>'contact_id', '')::int else v_old.contact_id end;
  v_concept := case when p ? 'concept_id' then nullif(p->>'concept_id', '')::uuid else v_old.concept_id end;
  v_notes   := case when p ? 'notes' then nullif(p->>'notes', '') else v_old.notes end;
  v_url     := case when p ? 'external_url' then nullif(btrim(coalesce(p->>'external_url', '')), '') else v_old.external_url end;
  v_place   := case when p ? 'local_location' then nullif(btrim(coalesce(p->>'local_location', '')), '') else v_old.local_location end;
  v_read    := case when p ? 'read_on' then nullif(p->>'read_on', '')::date else v_old.read_on end;
  v_prec    := case when p ? 'read_on_precision' then nullif(p->>'read_on_precision', '') else v_old.read_on_precision end;
  v_circa   := case when p ? 'read_on_circa' then coalesce(nullif(p->>'read_on_circa', '')::boolean, false)
                    else coalesce(v_old.read_on_circa, false) end;
  v_acq     := case when p ? 'acquisition' then nullif(p->>'acquisition', '') else v_old.acquisition end;
  -- Where the copy is: a link, a place, or nothing yet (« à trouver »: source 'file' with no file — the book page
  -- opens it, never the Vault's download).
  v_source  := case when v_url is not null then 'link' when v_place is not null then 'local' else 'file' end;

  if v_title = '' then
    return jsonb_build_object('refused', 'title_required');
  end if;
  if v_status is null then
    return jsonb_build_object('refused', 'status_required');
  end if;

  -- A new author: made through the contact door in this same transaction, then tagged « Auteur ».
  if v_author <> '' and not (p ? 'contact_id' and nullif(p->>'contact_id', '') is not null) then
    v_res := public.save_contact(jsonb_build_object('fields', jsonb_build_object('Nom', v_author)));
    if v_res ? 'refused' then
      raise exception 'save_reading: author refused (%)', v_res->>'refused' using errcode = '42501';
    end if;
    v_contact := (v_res->'card'->'contact'->>'ContactID')::int;
    if v_contact is null then
      raise exception 'save_reading: author card has no id' using errcode = 'P0002';
    end if;
  end if;
  -- The author gets the « Auteur » sphere through the spheres door (contact_tag is written by that door only; it
  -- refuses a private card for a non-admin, which rolls everything back).
  if v_contact is not null and v_contact is distinct from v_old.contact_id and not exists (
       select 1 from public.contact_tag t join public.contact_sphere s on s.id = t.sphere_id
        where t.contact_id = v_contact and s.key = 'author') then
    v_res := public.set_contact_spheres(v_contact, array(
      select s.key from public.contact_tag t join public.contact_sphere s on s.id = t.sphere_id where t.contact_id = v_contact
      union select 'author'));
    if v_res ? 'refused' then
      raise exception 'save_reading: author not tagged (%)', v_res->>'refused' using errcode = '42501';
    end if;
  end if;

  if p_id is null then
    insert into public.document (name, kind, folder, source, contact_id, concept_id, notes, local_location, external_url,
                                 reading_status, read_on, read_on_precision, read_on_circa, acquisition)
    values (v_title, v_kind, 'Bibliothèque', v_source, v_contact, v_concept, v_notes, v_place, v_url,
            v_status, v_read, v_prec, v_circa, v_acq)
    returning * into v_row;
  elsif (v_title, v_kind, v_source, v_contact, v_concept, v_notes, v_place, v_url, v_status, v_read, v_prec, v_circa, v_acq)
        is not distinct from
        (v_old.name, v_old.kind, v_old.source, v_old.contact_id, v_old.concept_id, v_old.notes, v_old.local_location,
         v_old.external_url, v_old.reading_status, v_old.read_on, v_old.read_on_precision, v_old.read_on_circa, v_old.acquisition) then
    v_row := v_old;
  else
    update public.document set
      name = v_title, kind = v_kind, source = v_source, contact_id = v_contact, concept_id = v_concept, notes = v_notes,
      local_location = v_place, external_url = v_url, reading_status = v_status,
      read_on = v_read, read_on_precision = v_prec, read_on_circa = v_circa, acquisition = v_acq
    where id = p_id
    returning * into v_row;
  end if;

  if p_entry is not null then
    if not exists (select 1 from public.journal_entry e where e.id = p_entry) then
      raise exception 'save_reading: entry not readable' using errcode = 'P0002';
    end if;
    insert into public.journal_entry_link (entry_id, document_id, proposed_by, validated_at, created_by)
    values (p_entry, v_row.id, 'pem', now(), auth.uid())
    on conflict do nothing  -- the submit trigger makes a team member's link « team », waiting for Pem
    returning true into v_linked;
  end if;

  if p_id is not null and v_row is not distinct from v_old and not coalesce(v_linked, false) then
    return jsonb_build_object('unchanged', true, 'document', to_jsonb(v_row));
  end if;
  return jsonb_build_object('ok', true, 'created', p_id is null, 'document', to_jsonb(v_row));
end $$;

revoke execute on function public.save_reading(uuid, jsonb, bigint) from public, anon;
grant execute on function public.save_reading(uuid, jsonb, bigint) to authenticated;

-- 5. Dates to firm up: a « c. » or decade read date joins date_guesses. The live definition is kept as it is (read
-- from the database, not retyped) and one branch is added; security_invoker stays on.
do $$
declare
  v_def text := rtrim(btrim(pg_get_viewdef('public.date_guesses'::regclass, true)), ';');
begin
  if position('''read_on''' in v_def) > 0 then
    return;  -- already added
  end if;
  execute 'create or replace view public.date_guesses with (security_invoker = true) as ' || v_def || $v$
UNION ALL
 SELECT 'paper'::text AS home,
    d.id::text AS record_id,
    d.oeuvre_id AS work_id,
    'read_on'::text AS field,
    d.read_on AS on_date,
    COALESCE(d.read_on_precision, 'day'::text) AS "precision",
    d.read_on_circa AS circa,
    d.name AS label
   FROM document d
  WHERE d.read_on IS NOT NULL AND (d.read_on_circa OR d.read_on_precision = 'decade'::text)$v$;
end $$;

commit;
