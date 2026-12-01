-- `@name` looked up by the studio PC + contacts' web addresses re-read (kind 'web', reserved since ai_job.sql).
-- Design: docs/archive/design/2026-11-28/NameLookup.md (Pem's answers 2026-11-28: the `@` with no match is the trigger, Google
-- is fine, keep everything the official pages print with the source page, historical names → « artiste historique »,
-- no card); docs/archive/design/2026-11-18/AiDesk.notes.md (web addresses). Pem « build next », 2026-11-30. Pem's answers of
-- 2026-11-30: the search is the agent's to choose (Wikidata → OpenStreetMap → the name as a web address; Mojeek is
-- supported with MOJEEK_API_KEY but not used — free sources only; Google is not usable),
-- « C'est une fiche existante » links to a chosen card, the Test purge removes the lookups of test entries (below),
-- « Privé » stays Pem's source (the day read hides a private `@` person from the team).
-- Applied live 2026-11-30 (migration ai_job_web) on Pem's « yes apply the SQL », after re-reading live: purge body md5
-- unchanged, checks and indexes as below; verified by a live re-read (doors definer + search_path, anon cannot call,
-- policy present, purge removes lookups). Proved before on a throwaway DB (ai_job_web.test.sql) and the Docker copy.
--
-- Read live 2026-11-30 before writing: ai_job_kind_ck already allows 'web'; the team insert policy allows card,
-- equipment, scan only (left as it is: a name lookup is queued through the door below, never by a direct insert).
-- New here: two functions and one policy; journal_purge_tests is rebuilt from its live body (end of the file).
--
-- Two modes, one kind:
--   name — an `@word` that matched no contact in the shared picker (components/journal/LinkPicker.tsx), saved with its
--          record. target_id = 'name:<entry id>:<word in lower case>' (one lookup per word per record, ai_job_one_open),
--          payload = { mode: 'name', name, context (the words around it), entry_id }.
--   site — Bureau IA « Relire son site » on one contact (admin, a direct insert under ai_job_admin_all).
--          target_id = the contact id, payload = { mode: 'site', contact_id }.
-- The PC agent (scripts/ai-agent/web.mjs) searches / reads the pages, the local model fills a card →
-- result = { mode, verdict: 'contact' | 'historical' | 'nothing', kind, contact (ImportedContact), sources, model }.
-- A SUGGESTION: Bureau IA « Accepter » opens the contact editor pre-filled (Save = save_contact), then
-- decide_web_job writes the decision and, for a name, the real `@` link of the record — in one transaction.
--
-- Writers of ai_job 'web': queue_name_lookup (the record doors through lib/journal/picked-links.ts), Bureau IA
-- (site mode, admin), the agent (status / result, service role), decide_web_job (decision + link).
-- Readers: Bureau IA (admin), the Journal day read (lib/journal/day-read.ts — the « recherche en attente » chips: an
-- admin sees all, a team member the lookups they queued, policy below), the sidebar badge (waiting count).

-- A team member reads the lookups they queued (the dotted « recherche en attente » under their own records).
drop policy if exists ai_job_team_web_select on public.ai_job;
create policy ai_job_team_web_select on public.ai_job
  for select to authenticated
  using (public.is_team() and kind = 'web' and requested_by = (select auth.uid()));

-- The one door that queues a name lookup. The author of the record (or an admin), a word of 2–80 characters that is
-- still written as `@word` in the record (or in one of its corrections, or its voice note's subject). One lookup per word per record: a second
-- save answers the job already there; only a failed lookup is queued again.
-- Answers { ok, job_id, already } or { refused: 'forbidden' | 'bad_name' | 'not_found' | 'not_in_text' }.
create or replace function public.queue_name_lookup(p_entry bigint, p_name text, p_context text)
  returns jsonb
  language plpgsql security definer set search_path to 'public' as $$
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
  -- The text: the entry, its corrections, and for a voice note its subject (the `@` is often typed there).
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
  insert into public.ai_job (kind, target_id, payload, requested_by)
  values ('web', v_target,
          jsonb_build_object('mode', 'name', 'name', v_name, 'context', left(btrim(coalesce(p_context, '')), 300), 'entry_id', p_entry),
          (select auth.uid()))
  on conflict (kind, coalesce(target_id, '')) where status in ('waiting', 'running') do nothing
  returning id into v_id;
  if v_id is null then
    -- Queued by a second tab between the read above and this insert.
    select id into v_id from public.ai_job where kind = 'web' and target_id = v_target and status in ('waiting', 'running') limit 1;
    return jsonb_build_object('ok', true, 'job_id', v_id, 'already', true);
  end if;
  return jsonb_build_object('ok', true, 'job_id', v_id, 'already', false);
end;
$$;

-- The one door that closes a web proposal (admin). Accepted name lookup: p_contact is the card saved through
-- save_contact; the record gets its real `@` link (validated) in the same transaction — if the link cannot be written,
-- the decision is not written either. Accepted site re-read: the contact's own Save already holds the changes.
-- Rejected (« Ignorer »): the record keeps its text, nothing else changes.
-- Answers { ok, linked } or { refused: 'forbidden' | 'decision' | 'gone' | 'contact' | 'entry_gone' } — 'entry_gone':
-- the record was deleted since (the Test purge deletes entries): nothing written, Bureau IA offers « Classer » only.
-- A refusal never leaves half a decision; the contact saved just before by save_contact stays (its own door).
create or replace function public.decide_web_job(p_id bigint, p_decision text, p_contact integer default null)
  returns jsonb
  language plpgsql security definer set search_path to 'public' as $$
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
$$;

revoke execute on function public.queue_name_lookup(bigint, text, text) from public, anon;
grant execute on function public.queue_name_lookup(bigint, text, text) to authenticated;
revoke execute on function public.decide_web_job(bigint, text, integer) from public, anon;
grant execute on function public.decide_web_job(bigint, text, integer) to authenticated;

-- ── The Test purge removes the lookups of the entries it deletes ─────────────────────────────────────────────────
-- Pem 2026-11-30: test entries do queue real lookups (« for test's sake »), and when they are deleted « the traces will
-- be removed accordingly ». journal_purge_tests rebuilt from its LIVE body read on 2026-11-30 (md5 of
-- pg_get_functiondef 25c2d003ab306e5120ba3ab7bf9e3eef); the only changes: the delete of `web` jobs whose payload
-- names a purged entry (any state, decided or not), and their count in the answer (`lookups`). A contact created by
-- accepting such a lookup stays: it is a real card (its link to the purged entry goes with the entry's links).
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
  -- The `@name` lookups of the purged entries (ai_job_web.sql, 2026-11-30): waiting, read or decided.
  delete from ai_job where kind = 'web' and payload->>'mode' = 'name'
     and payload->>'entry_id' = any(select id::text from unnest(v_ids) id);
  get diagnostics v_lookups = row_count;
  delete from document where id = any(v_docs);

  return jsonb_build_object('deleted', coalesce(array_length(v_ids, 1), 0), 'kept', v_kept, 'r2_keys', to_jsonb(v_keys), 'vault_keys', to_jsonb(v_vault_keys),
                            'voice', coalesce(array_length(v_voice, 1), 0), 'photos', coalesce(array_length(v_photo, 1), 0),
                            'documents', coalesce(array_length(v_docs, 1), 0), 'lookups', v_lookups);
end;
$function$;
-- Grants as live (2026-11-30: authenticated, service_role; the body refuses anyone but an admin). A create or replace
-- keeps them; restated revoke-first so the file alone gives the same result.
revoke execute on function public.journal_purge_tests(boolean) from public, anon;
grant execute on function public.journal_purge_tests(boolean) to authenticated, service_role;
