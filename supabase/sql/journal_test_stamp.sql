-- « Test » stamp (docs/archive/design/2026-11-29/TestStamp.md; Pem 2026-11-29: « the test stamp can be removed by admin only
-- action », answers: the team stamps and un-stamps, only Pem deletes; the Vault document a test scan or share leaves
-- goes too; the switch is shown to everyone).
-- Applied on live 2026-11-29 on Pem's « Apply it » (migration journal_test_stamp), after the throwaway test (20 checks).
--
-- 1. « test » is one more Journal label (same list as lib/journal/labels.ts JOURNAL_LABELS).
-- 2. An entry is a test when it carries an active « test » label, or corrects a test (a correction of a test is a test).
-- 3. The three append-only guards let a delete through only for the ids the purge door chose (pem.journal_purge_ids, set
--    locally by the door, which picks the ids from the stamps) AND only for those rows: the database holds the rule.
-- 4. journal_purge_tests(p_dry_run): admin only. Dry run lists what would go; run deletes it all or nothing and returns
--    the R2 keys for the server to send to the recycle bin.

alter table public.journal_entry_label drop constraint if exists journal_entry_label_label_ck;
alter table public.journal_entry_label add constraint journal_entry_label_label_ck
  check (label in ('process', 'materials', 'spark', 'trigger', 'reflection', 'note', 'idea', 'research', 'essai', 'test'));

create or replace function public.journal_entry_is_test(p_id bigint)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  with recursive up as (
    select e.id, e.corrects_id from journal_entry e where e.id = p_id
    union all
    select e.id, e.corrects_id from journal_entry e join up on e.id = up.corrects_id
  )
  select exists (
    select 1 from up join journal_entry_label l on l.entry_id = up.id
    where l.label = 'test' and l.removed_at is null
  );
$$;
revoke all on function public.journal_entry_is_test(bigint) from public, anon, authenticated;

-- The ids the purge door chose (from the stamps, once, before anything is deleted), held in a transaction-local
-- setting only the door sets; empty outside it. The guards run as the signed-in user, so they may read it.
create or replace function public.journal_purge_ids() returns bigint[]
language sql stable set search_path to 'public'
as $$ select coalesce(nullif(current_setting('pem.journal_purge_ids', true), ''), '{}')::bigint[] $$;
revoke all on function public.journal_purge_ids() from public, anon;
grant execute on function public.journal_purge_ids() to authenticated;

-- journal_entry_guard: unchanged except the DELETE branch.
create or replace function public.journal_entry_guard()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_moving boolean := coalesce(current_setting('pem.journal_move', true), '') = 'on';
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

-- journal_entry_link_guard: a link that touches a test entry goes with the purge.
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
     or (new.contact_id is distinct from old.contact_id and not (v_merging and old.contact_id is not null and new.contact_id is not null))
     or new.relation is distinct from old.relation
     or new.proposed_by is distinct from old.proposed_by
     or new.created_by is distinct from old.created_by then
    raise exception 'journal_append_only' using errcode = '23514';
  end if;
  return new;
end;
$function$;

-- journal_entry_label_guard: a test entry's labels go with it.
create or replace function public.journal_entry_label_guard()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
begin
  if tg_op = 'DELETE' then
    if old.entry_id = any(journal_purge_ids()) then
      return old;
    end if;
    raise exception 'journal_no_delete' using errcode = '42501';
  end if;
  if new.entry_id is distinct from old.entry_id or new.label is distinct from old.label
     or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at
     or old.removed_at is not null then
    raise exception 'journal_append_only' using errcode = '23514',
      detail = 'A label is only removed (once); add a new one instead of changing it.';
  end if;
  return new;
end;
$function$;

-- The door. Kept out of the set (listed with a reason, never deleted): an entry a Laboratoire grid or fact points to.
create or replace function public.journal_purge_tests(p_dry_run boolean default true)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ids bigint[];
  v_kept jsonb;
  v_list jsonb;
  v_voice uuid[];
  v_photo uuid[];
  v_docs uuid[];
  v_keys text[];
  v_vault_keys text[];
begin
  if auth.uid() is null or not is_admin() then
    raise exception 'admin_only' using errcode = '42501';
  end if;

  -- Every test entry (stamped, or a correction of one), minus those the Laboratoire still points to.
  with recursive t as (
    select e.id from journal_entry e where journal_entry_is_test(e.id)
  ), lab0 as (
    select t.id from t
    where exists (select 1 from lab_assessment a where a.journal_entry_id = t.id)
       or exists (select 1 from lab_fact f where f.journal_entry_id = t.id)
  ), lab as (
    -- A kept entry keeps what it corrects (the correction link must not dangle).
    select id from lab0
    union
    select e.corrects_id from journal_entry e join lab on e.id = lab.id where e.corrects_id is not null
  )
  select array(select id from t except select id from lab order by 1),
         coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'reason', 'laboratoire', 'day', e.event_on,
                    'first_line', left(split_part(e.body, E'\n', 1), 120)) order by e.event_on desc, e.id)
                   from lab join journal_entry e on e.id = lab.id), '[]'::jsonb)
    into v_ids, v_kept;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e.id, 'day', e.event_on, 'kind', e.kind, 'first_line', left(split_part(e.body, E'\n', 1), 120),
           'voice', e.voice_note_id is not null, 'photo', e.photo_id is not null, 'document', e.document_id is not null,
           'links', (select count(*) from journal_entry_link l where l.entry_id = e.id),
           'correction', e.corrects_id is not null)
         order by e.event_on desc, e.id), '[]'::jsonb)
    into v_list
  from journal_entry e where e.id = any(v_ids);

  if p_dry_run then
    return jsonb_build_object('count', coalesce(array_length(v_ids, 1), 0), 'entries', v_list, 'kept', v_kept);
  end if;

  -- What hangs off the set and nothing else uses.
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
  -- Two buckets: voice and photo files sit in the works bucket, a document's file in the Vault bucket.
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
  -- Corrections before what they correct: each round deletes the entries nothing left corrects (the foreign key is
  -- RESTRICT, checked row by row). Every correction of a test is in the set, so the rounds always end.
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
  delete from document where id = any(v_docs);

  return jsonb_build_object('deleted', coalesce(array_length(v_ids, 1), 0), 'kept', v_kept, 'r2_keys', to_jsonb(v_keys), 'vault_keys', to_jsonb(v_vault_keys),
                            'voice', coalesce(array_length(v_voice, 1), 0), 'photos', coalesce(array_length(v_photo, 1), 0),
                            'documents', coalesce(array_length(v_docs, 1), 0));
end;
$$;
revoke all on function public.journal_purge_tests(boolean) from public, anon;
grant execute on function public.journal_purge_tests(boolean) to authenticated;
