-- Book cover reader, slice 2 — the cover kept on the book (docs/archive/design/2026-12-01/BookCover.scope.md §7 + §7b; Pem 2026-12-01
-- « As recommended »: A, the cover kept in its own column). Needs ai_job_cover.sql (slice 1) applied first.
-- THROWAWAY COPY FIRST (bibliotheque_cover.test.sql), then Pem's OK in the lead's conversation. NOT applied live by a side session.
--
-- `document.cover_key` is NOT `storage_path`: storage_path means « the copy is a file » and the live check `document_source_fields`
-- refuses it for a book with a link or a place (review W1). A cover key is only ever `covers/<uuid>.avif`, made by the server
-- door `sendBookCover`; the CHECK keeps any other path (a card, a scan, a certificate) out of the column, so a signed URL of a
-- cover can never reach another Vault file. One cover belongs to one book (unique index): deleting a book moves its cover to the
-- bin without touching another book's picture.
--
-- `save_reading` (invoker, team — the live body read 2026-12-01, md5 below) gains ONE key, `cover_key`:
--   accepted only if it matches the pattern AND a cover job of THIS user (requested_by = auth.uid()) with status 'done' and a
--   result names it (a hand-inserted waiting job, another person's job, a `cards/…` key are refused: `cover_not_yours`), and no
--   other book holds it (`cover_used`); refused BEFORE anything is written (no author card is made for a refused cover);
--   a key left out keeps the stored one, null clears it; the answer carries `replaced_cover` (the key it took the place of) so the
--   server door can move that file to the bin once the database said ok. The robot never writes a book: Pem's Enregistrer does.
-- Reading the job inside this invoker function goes through RLS: ai_job_team_cover_select (slice 1) lets a team member read their
-- own cover jobs, and the explicit requested_by filter keeps an admin (who reads every job) to their own as well.

do $$
begin
  if md5(pg_get_functiondef('public.save_reading(uuid,jsonb,bigint)'::regprocedure)) <> '96fd2ae15d7dcaaa38c4587051edbd62' then
    raise exception 'save_reading: live body differs from the one read on 2026-12-01 (md5 %) — read it again before replacing it',
      md5(pg_get_functiondef('public.save_reading(uuid,jsonb,bigint)'::regprocedure));
  end if;
end $$;

alter table public.document add column if not exists cover_key text;
alter table public.document drop constraint if exists document_cover_key_ck;
alter table public.document add constraint document_cover_key_ck
  check (cover_key is null or cover_key ~ '^covers/[0-9a-f-]{36}\.avif$');
create unique index if not exists document_cover_key_uq on public.document (cover_key) where cover_key is not null;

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
  v_cover   text;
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
  -- The cover photo (Book cover reader, slice 2): a key left out keeps the stored one; null clears it.
  v_cover   := case when p ? 'cover_key' then nullif(p->>'cover_key', '') else v_old.cover_key end;
  -- Where the copy is: a link, a place, or nothing yet (« à trouver »: source 'file' with no file — the book page
  -- opens it, never the Vault's download).
  v_source  := case when v_url is not null then 'link' when v_place is not null then 'local' else 'file' end;

  if v_title = '' then
    return jsonb_build_object('refused', 'title_required');
  end if;
  if v_status is null then
    return jsonb_build_object('refused', 'status_required');
  end if;

  -- A new cover must be a covers/<uuid>.avif of a reading THIS person asked for and the PC finished (a hand-inserted waiting
  -- job, another person's job, a card / scan key, another book's cover are all refused) — before anything is written.
  if v_cover is not null and v_cover is distinct from v_old.cover_key then
    if v_cover !~ '^covers/[0-9a-f-]{36}\.avif$' or not exists (
         select 1 from public.ai_job j
          where j.kind = 'cover' and j.requested_by = auth.uid() and j.status = 'done' and j.result is not null
            and j.payload->>'key' = v_cover) then
      return jsonb_build_object('refused', 'cover_not_yours');
    end if;
    if exists (select 1 from public.document d where d.cover_key = v_cover and d.id is distinct from p_id) then
      return jsonb_build_object('refused', 'cover_used');
    end if;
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
                                 reading_status, read_on, read_on_precision, read_on_circa, acquisition, cover_key)
    values (v_title, v_kind, 'Bibliothèque', v_source, v_contact, v_concept, v_notes, v_place, v_url,
            v_status, v_read, v_prec, v_circa, v_acq, v_cover)
    returning * into v_row;
  elsif (v_title, v_kind, v_source, v_contact, v_concept, v_notes, v_place, v_url, v_status, v_read, v_prec, v_circa, v_acq, v_cover)
        is not distinct from
        (v_old.name, v_old.kind, v_old.source, v_old.contact_id, v_old.concept_id, v_old.notes, v_old.local_location,
         v_old.external_url, v_old.reading_status, v_old.read_on, v_old.read_on_precision, v_old.read_on_circa, v_old.acquisition, v_old.cover_key) then
    v_row := v_old;
  else
    update public.document set
      name = v_title, kind = v_kind, source = v_source, contact_id = v_contact, concept_id = v_concept, notes = v_notes,
      local_location = v_place, external_url = v_url, reading_status = v_status,
      read_on = v_read, read_on_precision = v_prec, read_on_circa = v_circa, acquisition = v_acq, cover_key = v_cover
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
  -- `replaced_cover`: the key a new cover took the place of (or a cleared one), for the server door to move to the bin.
  return jsonb_build_object('ok', true, 'created', p_id is null, 'document', to_jsonb(v_row),
                            'replaced_cover', case when p_id is not null and v_old.cover_key is distinct from v_row.cover_key then v_old.cover_key end);
end $$;


revoke execute on function public.save_reading(uuid, jsonb, bigint) from public, anon;
grant execute on function public.save_reading(uuid, jsonb, bigint) to authenticated;
