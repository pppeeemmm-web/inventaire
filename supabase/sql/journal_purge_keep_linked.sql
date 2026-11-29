-- « Test » stamp, second rule (Pem 2026-11-29: « Yes, keep them »). The purge also keeps, and lists with a reason:
--   linked          a test note a real (non-test) note links to — the trail from the real note stays;
--   document_filed  a test note whose document was filed on something (a work, a person, an idea, a certificate,
--                   an expense, a process, stock, an order) — the filed document stays.
-- Plus, as before: laboratoire (a Laboratoire grid or fact points to it), and what a kept note corrects (corrected).
-- Replaces only journal_purge_tests (journal_test_stamp.sql, live).
-- Applied on live 2026-11-29 on Pem's « Apply it » (migration journal_purge_keep_linked), after the throwaway test (11 checks).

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
    -- A kept entry keeps what it corrects (the correction link must not dangle).
    select id, reason from seed
    union
    select e.corrects_id, 'corrected' from journal_entry e join kept on e.id = kept.id where e.corrects_id is not null
  ), kept1 as (
    -- One reason per entry: the first of laboratoire, linked, document_filed, corrected.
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

  if p_dry_run then
    return jsonb_build_object('count', coalesce(array_length(v_ids, 1), 0), 'entries', v_list, 'kept', v_kept);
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
  delete from document where id = any(v_docs);

  return jsonb_build_object('deleted', coalesce(array_length(v_ids, 1), 0), 'kept', v_kept, 'r2_keys', to_jsonb(v_keys), 'vault_keys', to_jsonb(v_vault_keys),
                            'voice', coalesce(array_length(v_voice, 1), 0), 'photos', coalesce(array_length(v_photo, 1), 0),
                            'documents', coalesce(array_length(v_docs, 1), 0));
end;
$$;
revoke all on function public.journal_purge_tests(boolean) from public, anon;
grant execute on function public.journal_purge_tests(boolean) to authenticated;
