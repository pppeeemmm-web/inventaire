-- NOTE (02/12): _graph_journal_link_upsert below is REPLACED by rating.sql (step 4: it also writes the weight).
-- journal_graph.sql — PLAN step 3: the Journal joins the graph (scope sheet docs/design/graph/JournalJoinsGraph.scope.md).
--
-- a. Mirror: every row of journal_entry_link has one connection in tblrelations, written by the database in the same
--    transaction (insert / tick / refuse / merge re-point / purge delete). source_kind 'journal', source_ref = link id,
--    relation_type journal_<relation>, made_by pem / team / pc, state fact / proposed / refused (G2: a guess is never a
--    fact). source_id / target_id stay empty (they are work ids for the work-to-work links).
-- b. Backfill of every existing link (idempotent).
-- c. Read rule: a Journal connection is readable only by whoever can read the note and the other end, asked of their
--    own read rules as the reader (invoker function); a hidden line and a private card (admin only) are no ends.
--    Other connections: unchanged (team). Write rules: no Journal row by hand; only the trigger writes them.
-- d. Papers become nodes (kind 'document'), registered « skipped » (no meaning vector yet, PLAN).
-- e. Contact.other_names (« Autres noms »): save_contact accepts it, the name pass matches it, merge keeps both cards'
--    and the lost card's names, the person's search text holds it.
--    edge_fact = facts only, no Journal rows (reports, CSV export, portfolio appendix, graph backup stay as today).
--
-- Every function and view replaced here is guarded by the md5 of its live text (01/12); a mismatch stops the file.
-- Run as the owner (postgres), in one transaction. Then: npm run gen:types, npm run typecheck.

begin;

-- 0. Guards ---------------------------------------------------------------------------------------------------------
do $guard$
declare
  r record;
begin
  for r in
    select * from (values
      ('save_contact',               '02ebe1864f1ba6ae9d7fdbbd639080be'),
      ('journal_propose_name_links', '5ebf3854a99fb7ae4422855e71110158'),
      ('merge_contacts',             '819809a70da7cecba467e56bd58bb84e'),
      ('node_search_text',           'c596c9cb394ec26c03a9199a295bf136')) v(fn, want)
  loop
    if (select md5(p.prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = r.fn) is distinct from r.want then
      raise exception 'journal_graph guard: % is not the text this file was written against', r.fn;
    end if;
  end loop;
  if md5(pg_get_viewdef('public.entity'::regclass)) <> '863318fdc4ce00a36ef7b8b962ffe687'
     or md5(pg_get_viewdef('public.edge_fact'::regclass)) <> '2c9dc3783dc210fd248aeac1067b58f7' then
    raise exception 'journal_graph guard: entity / edge_fact changed since 01/12';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'tblrelations') <> 4
     or exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tblrelations'
                 and coalesce(qual, with_check) <> 'is_team()') then
    raise exception 'journal_graph guard: tblrelations rules changed since 01/12';
  end if;
  if exists (select 1 from pg_constraint where conname = 'tblrelations_source_kind_chk'
              and pg_get_constraintdef(oid) <> 'CHECK (((source_kind IS NULL) OR (source_kind = ANY (ARRAY[''kit''::text, ''visit''::text, ''meeting''::text, ''call''::text, ''event''::text, ''enquiry''::text, ''said''::text]))))') then
    raise exception 'journal_graph guard: tblrelations_source_kind_chk changed since 01/12';
  end if;
end
$guard$;

-- 1. The connection table: who made it, its state; Journal rows keyed on their link ------------------------------
alter table public.tblrelations
  add column if not exists made_by text,
  add column if not exists state text not null default 'fact';
alter table public.tblrelations drop constraint if exists tblrelations_made_by_chk;
alter table public.tblrelations add constraint tblrelations_made_by_chk
  check (made_by is null or made_by in ('pem', 'team', 'pc'));
alter table public.tblrelations drop constraint if exists tblrelations_state_chk;
alter table public.tblrelations add constraint tblrelations_state_chk
  check (state in ('fact', 'proposed', 'refused'));
alter table public.tblrelations drop constraint if exists tblrelations_source_kind_chk;
alter table public.tblrelations add constraint tblrelations_source_kind_chk
  check (source_kind is null or source_kind in ('kit', 'visit', 'meeting', 'call', 'event', 'enquiry', 'said', 'journal'));
alter table public.tblrelations drop constraint if exists tblrelations_journal_row_chk;
alter table public.tblrelations add constraint tblrelations_journal_row_chk
  check (source_kind is distinct from 'journal'
         or (source_ref ~ '^[0-9]+$' and source_id is null and target_id is null and made_by is not null));
comment on column public.tblrelations.made_by is
  'Who made the connection (G2): pem, team, pc. NULL on rows older than step 3 (copied from typed data or drawn by hand).';
comment on column public.tblrelations.state is
  'fact (typed, or a proposal Pem ticked), proposed (a guess waiting), refused (kept, never shown). Only facts are read as links.';
-- One connection per Journal link. The pair index (tblrelations_uid_pair_type_uniq) stays as it is: save_person_link
-- infers it by its exact predicate. Two links of the same note to the same note with the same relation (none on live
-- 01/12) then share one connection; the delete branch re-creates it for the twin left behind.
create unique index if not exists tblrelations_journal_ref_uniq
  on public.tblrelations (source_ref) where source_kind = 'journal';

-- 2. Papers are nodes ----------------------------------------------------------------------------------------------
alter table public.nodes drop constraint if exists nodes_node_type_check;
alter table public.nodes add constraint nodes_node_type_check
  check (node_type in ('oeuvre', 'contact', 'theme', 'concept', 'working_group', 'exhibition', 'journal_entry', 'document'));

-- A paper's node is born « skipped »: node_search_text has no text for it yet (no vector, PLAN), and the overview's
-- waiting count does not grow by the whole Vault.
create or replace function public._graph_document_node(p_doc uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_doc is null then return null; end if;
  insert into public.nodes (node_type, source_pk, embedding_status)
  values ('document', p_doc::text, 'skipped')
  on conflict (node_type, source_pk) do nothing;
  select node_id into v_id from public.nodes where node_type = 'document' and source_pk = p_doc::text;
  return v_id;
end;
$$;

create or replace function public.graph_trg_register_document_node()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._graph_document_node(new.id);
  return new;
end;
$$;

create or replace function public.graph_trg_unregister_document_node()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.graph_unregister_node('document', old.id::text);
  return old;
end;
$$;

drop trigger if exists graph_register_document_node on public.document;
create trigger graph_register_document_node after insert on public.document
  for each row execute function public.graph_trg_register_document_node();
drop trigger if exists graph_unregister_document_node on public.document;
create trigger graph_unregister_document_node after delete on public.document
  for each row execute function public.graph_trg_unregister_document_node();

select public._graph_document_node(d.id) from public.document d;

-- 3. The mirror ------------------------------------------------------------------------------------------------------
-- One row of journal_entry_link → its connection (insert, or update in place). Used by the trigger and the backfill.
create or replace function public._graph_journal_link_upsert(l public.journal_entry_link)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_src uuid;
  v_tgt uuid;
  v_type text := 'journal_' || l.relation;
  v_by text := case l.proposed_by when 'pem' then 'pem' when 'team' then 'team' when 'ai' then 'pc' end;
  v_state text := case when l.rejected_at is not null then 'refused'
                       when l.validated_at is not null then 'fact'
                       else 'proposed' end;
begin
  if v_by is null then
    raise exception 'journal_graph: unknown proposed_by %', l.proposed_by using errcode = '23514';
  end if;
  v_src := public.graph_register_node('journal_entry', l.entry_id::text);
  v_tgt := case
    when l.oeuvre_id is not null       then public.graph_register_node('oeuvre', l.oeuvre_id::text)
    when l.concept_id is not null      then public.graph_register_node('concept', l.concept_id::text)
    when l.contact_id is not null      then public.graph_register_node('contact', l.contact_id::text)
    when l.target_entry_id is not null then public.graph_register_node('journal_entry', l.target_entry_id::text)
    when l.document_id is not null     then public._graph_document_node(l.document_id)
  end;
  if v_src is null or v_tgt is null then
    raise exception 'journal_graph: link % has an end with no node', l.id using errcode = '23514';
  end if;

  begin
    update public.tblrelations
       set source_uid = v_src, target_uid = v_tgt, relation_type = v_type,
           made_by = v_by, state = v_state, created_by = l.created_by
     where source_kind = 'journal' and source_ref = l.id::text;
    if found then return; end if;
  exception when unique_violation then
    -- Its twin already holds this pair and type (note → note only): this link keeps no row of its own, and the save
    -- is never refused for it (flow review 01/12).
    delete from public.tblrelations where source_kind = 'journal' and source_ref = l.id::text;
    return;
  end;

  insert into public.tblrelations
    (source_uid, target_uid, relation_type, source_kind, source_ref, made_by, state, created_by, created_at)
  values (v_src, v_tgt, v_type, 'journal', l.id::text, v_by, v_state, l.created_by, l.created_at)
  on conflict (source_uid, target_uid, relation_type)
    where source_uid is not null and target_uid is not null and relation_type is not null
    do nothing;
end;
$$;

create or replace function public.graph_sync_journal_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_twin public.journal_entry_link;
begin
  if tg_op = 'DELETE' then
    delete from public.tblrelations where source_kind = 'journal' and source_ref = old.id::text;
    -- A twin (same note, same other end, same relation) that shared this connection gets its own back.
    select * into v_twin from public.journal_entry_link l
     where l.id <> old.id and l.entry_id = old.entry_id and l.relation = old.relation
       and l.oeuvre_id is not distinct from old.oeuvre_id and l.concept_id is not distinct from old.concept_id
       and l.contact_id is not distinct from old.contact_id and l.document_id is not distinct from old.document_id
       and l.target_entry_id is not distinct from old.target_entry_id
       and not exists (select 1 from public.tblrelations r where r.source_kind = 'journal' and r.source_ref = l.id::text)
     order by l.id limit 1;
    if found then perform public._graph_journal_link_upsert(v_twin); end if;
    return old;
  end if;
  perform public._graph_journal_link_upsert(new);
  return new;
end;
$$;

drop trigger if exists graph_sync_journal_link on public.journal_entry_link;
create trigger graph_sync_journal_link after insert or update or delete on public.journal_entry_link
  for each row execute function public.graph_sync_journal_link();

-- 4. Backfill (idempotent: update in place when the connection exists) -----------------------------------------------
select public._graph_journal_link_upsert(l) from public.journal_entry_link l order by l.id;

-- 5. Read and write rules on the connection table --------------------------------------------------------------------
-- Asked as the reader (invoker): every read below goes through that table's own read rule.
create or replace function public.graph_journal_edge_readable(p_ref text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
      from public.journal_entry_link l
      join public.journal_entry e on e.id = l.entry_id and e.hidden_at is null
     where l.id = p_ref::bigint
       and (l.target_entry_id is null
            or exists (select 1 from public.journal_entry t where t.id = l.target_entry_id and t.hidden_at is null))
       and (l.oeuvre_id is null or exists (select 1 from public."Oeuvres" o where o."OeuvreID" = l.oeuvre_id))
       and (l.concept_id is null or exists (select 1 from public.concept c where c.id = l.concept_id))
       and (l.document_id is null or exists (select 1 from public.document d where d.id = l.document_id))
       -- A private card is an end only for the admin (the card rule itself still lets the team read it: known gap).
       and (l.contact_id is null
            or exists (select 1 from public."Contact" c
                        where c."ContactID" = l.contact_id and (not coalesce(c.is_private, false) or public.is_admin())))
  )
$$;

drop policy if exists "tblrelations: select" on public.tblrelations;
create policy "tblrelations: select" on public.tblrelations for select
  using (is_team() and case when source_kind = 'journal' then public.graph_journal_edge_readable(source_ref) else true end);
drop policy if exists "tblrelations: team insert" on public.tblrelations;
create policy "tblrelations: team insert" on public.tblrelations for insert
  with check (is_team() and source_kind is distinct from 'journal');
drop policy if exists "tblrelations: team update" on public.tblrelations;
create policy "tblrelations: team update" on public.tblrelations for update
  using (is_team() and source_kind is distinct from 'journal')
  with check (is_team() and source_kind is distinct from 'journal');
drop policy if exists "tblrelations: team delete" on public.tblrelations;
create policy "tblrelations: team delete" on public.tblrelations for delete
  using (is_team() and source_kind is distinct from 'journal');

-- The four rules are exactly these (an old open read rule left beside them would undo the read rule).
do $check$ begin
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'tblrelations') <> 4
     or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tblrelations'
                     and cmd = 'SELECT' and qual like '%graph_journal_edge_readable%') then
    raise exception 'journal_graph: tblrelations rules are not the four expected';
  end if;
end $check$;

-- 6. « Autres noms » -----------------------------------------------------------------------------------------------
alter table public."Contact" add column if not exists other_names text[] not null default '{}';
alter table public."Contact" drop constraint if exists contact_other_names_chk;
alter table public."Contact" add constraint contact_other_names_chk
  check (array_position(other_names, null) is null and array_position(other_names, '') is null);
comment on column public."Contact".other_names is
  '« Autres noms »: other spellings of the name (J Turell, Turrell). The name pass matches them as exact names.';

drop trigger if exists graph_contact_embedding_dirty on public."Contact";
create trigger graph_contact_embedding_dirty after update of "Nom", "Prénom", "Notes", "NomInstitution", other_names
  on public."Contact" for each row execute function public.graph_trg_contact_embedding_dirty();

-- save_contact: the live text (md5 02ebe186…) with 'other_names' added to the allowed fields.
CREATE OR REPLACE FUNCTION public.save_contact(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c_fields constant text[] := array[
    'NomInstitution', 'Nom', 'Prénom', 'Genre', 'Role', 'Type', 'TypeContact', 'Email',
    'IndicatifPays1', 'Téléphone1', 'IndicatifPays2', 'Téléphone2',
    'PersonneResponsable', 'RoleResponsable', 'Notes', 'Actif', 'PropriétaireOeuvre', 'born_on', 'born_precision', 'died_on', 'died_precision', 'born_circa', 'died_circa',
    'is_private', 'is_team_member', 'IsTeamMember', 'other_names'];
  c_admin constant text[] := array['is_private', 'is_team_member', 'IsTeamMember'];
  c_kinds constant jsonb := jsonb_build_object(
    'addresses', jsonb_build_object('t', 'contact_place_lines',
                   'c', jsonb_build_array('label', 'adresse', 'code_postal', 'ville', 'pays', 'complement',
                                          'shipping_notes', 'is_primary', 'position')),
    'emails',    jsonb_build_object('t', 'contact_emails',    'c', jsonb_build_array('email', 'label', 'is_primary')),
    'phones',    jsonb_build_object('t', 'contact_phones',    'c', jsonb_build_array('phone', 'country_code', 'label', 'is_primary')),
    'websites',  jsonb_build_object('t', 'contact_websites',  'c', jsonb_build_array('url', 'label')),
    'socials',   jsonb_build_object('t', 'contact_socials',   'c', jsonb_build_array('platform', 'handle')));

  v_admin boolean := public.is_admin();
  v_id int := nullif(p->>'id', '')::int;
  v_fields jsonb := coalesce(p->'fields', '{}'::jsonb);
  v_read jsonb := nullif(p->'read', 'null'::jsonb);
  v_lists jsonb := coalesce(nullif(p->'lists', 'null'::jsonb), '{}'::jsonb);
  v_read_lists jsonb := nullif(p->'read_lists', 'null'::jsonb);
  v_base text;

  v_old public."Contact";
  v_new public."Contact";
  v_oldj jsonb;
  v_write jsonb := '{}'::jsonb;
  v_changed text[] := '{}';
  v_kinds_changed text[] := '{}';
  k text;
  v_kind text;
  v_table text;
  v_cols text[];
  v_rows jsonb;
  v_stored jsonb;
  v_pi int;
  v_set text;
  v_ins_cols text;
  v_ins_vals text;
  v_places jsonb;
  v_email text;
  v_first_addr jsonb;
begin
  if not (v_admin or public.is_team()) then
    return jsonb_build_object('refused', 'forbidden');
  end if;

  for k in select jsonb_object_keys(v_fields) loop
    if not (k = any(c_fields)) then
      return jsonb_build_object('refused', 'bad_field', 'detail', k);
    end if;
  end loop;
  for k in select jsonb_object_keys(v_lists) loop
    if not (c_kinds ? k) then
      return jsonb_build_object('refused', 'bad_field', 'detail', k);
    end if;
  end loop;

  for v_kind in select unnest(array['emails', 'phones']) loop
    v_rows := v_lists->v_kind;
    if v_rows is not null and jsonb_array_length(v_rows) > 0 then
      select coalesce(min(i) filter (where (x->>'is_primary')::boolean), 1) into v_pi
        from jsonb_array_elements(v_rows) with ordinality t(x, i);
      select jsonb_agg(x || jsonb_build_object('is_primary', i = v_pi) order by i) into v_rows
        from jsonb_array_elements(v_rows) with ordinality t(x, i);
      v_lists := jsonb_set(v_lists, array[v_kind], v_rows);
    end if;
  end loop;

  if v_id is not null then
    select * into v_old from public."Contact" where "ContactID" = v_id for update;
    -- A private card is « not found » for anyone but an admin, as in archive_contact, set_contact_spheres,
    -- save_person_link (flow review 2026-11-27: this door had no such check).
    if not found or (coalesce(v_old.is_private, false) and not v_admin) then
      return jsonb_build_object('refused', 'not_found');
    end if;
    v_oldj := to_jsonb(v_old);
  else
    v_oldj := '{}'::jsonb;
  end if;

  for k in select jsonb_object_keys(v_fields) loop
    v_base := case when v_read ? k then v_read->>k else v_oldj->>k end;
    if nullif(v_fields->>k, '') is distinct from nullif(v_base, '') then
      if k = any(c_admin) and not v_admin
         and nullif(v_fields->>k, '') is distinct from coalesce(nullif(v_oldj->>k, ''), 'false') then
        return jsonb_build_object('refused', 'admin_only', 'detail', k);
      end if;
      if k = any(c_admin) and not v_admin then
        continue;
      end if;
      if v_id is not null and v_read ? k
         and nullif(v_oldj->>k, '') is distinct from nullif(v_read->>k, '') then
        return jsonb_build_object('refused', 'stale', 'detail', k, 'card', public._contact_card(v_id));
      end if;
      v_write := v_write || jsonb_build_object(k, v_fields->k);
      v_changed := v_changed || k;
    end if;
  end loop;

  for v_kind in select jsonb_object_keys(v_lists) loop
    v_table := c_kinds->v_kind->>'t';
    select array_agg(x) into v_cols from jsonb_array_elements_text(c_kinds->v_kind->'c') x;
    v_stored := case when v_id is null then '[]'::jsonb else public._contact_rows_stored(v_table, v_id) end;
    if public._contact_rows_norm(v_lists->v_kind, v_cols)
       is distinct from public._contact_rows_norm(coalesce(v_read_lists->v_kind, v_stored), v_cols) then
      if v_id is not null and v_read_lists ? v_kind
         and public._contact_rows_norm(v_stored, v_cols) is distinct from public._contact_rows_norm(v_read_lists->v_kind, v_cols) then
        return jsonb_build_object('refused', 'stale', 'detail', v_kind, 'card', public._contact_card(v_id));
      end if;
      v_kinds_changed := v_kinds_changed || v_kind;
    end if;
  end loop;

  if v_id is not null and v_write = '{}'::jsonb and cardinality(v_kinds_changed) = 0 then
    return jsonb_build_object('unchanged', true, 'card', public._contact_card(v_id));
  end if;

  begin
  if v_id is null then
    if v_write = '{}'::jsonb then
      insert into public."Contact" default values returning "ContactID" into v_id;
    else
      select string_agg(format('%I', k2), ', '),
             string_agg(format('(jsonb_populate_record(null::public."Contact", $1)).%I', k2), ', ')
        into v_ins_cols, v_ins_vals
        from jsonb_object_keys(v_write) k2;
      execute format('insert into public."Contact" (%s) values (%s) returning "ContactID"', v_ins_cols, v_ins_vals)
        into v_id using v_write;
    end if;
    v_kinds_changed := array(select jsonb_object_keys(v_lists));
  elsif v_write <> '{}'::jsonb then
    v_new := jsonb_populate_record(v_old, v_write);
    select string_agg(format('%I = ($1).%I', k2, k2), ', ') into v_set from jsonb_object_keys(v_write) k2;
    execute format('update public."Contact" set %s where "ContactID" = $2', v_set) using v_new, v_id;
  end if;

  if 'addresses' = any(v_kinds_changed) then
    v_places := public.save_contact_places(v_id, coalesce((
      select jsonb_agg(x - 'id' - 'contact_id' - 'position'
                       || case when nullif(x->>'id', '') is not null
                               then jsonb_build_object('link_id', (x->>'id')::bigint) else '{}'::jsonb end
                       order by i)
        from jsonb_array_elements(v_lists->'addresses') with ordinality t(x, i)), '[]'::jsonb));
    if jsonb_array_length(coalesce(v_places->'changed', '[]'::jsonb)) = 0
       and coalesce((v_places->>'ended')::int, 0) = 0 and coalesce((v_places->>'removed')::int, 0) = 0 then
      v_kinds_changed := array_remove(v_kinds_changed, 'addresses');
    end if;
  end if;
  foreach v_kind in array v_kinds_changed loop
    continue when v_kind = 'addresses';
    v_table := c_kinds->v_kind->>'t';
    select array_agg(x) into v_cols from jsonb_array_elements_text(c_kinds->v_kind->'c') x;
    perform public._contact_rows_write(v_table, v_id, v_cols, v_lists->v_kind);
  end loop;

  if v_lists ? 'emails' then
    select nullif(trim(e.email), '') into v_email from public.contact_emails e
     where e.contact_id = v_id order by e.is_primary desc nulls last, e.id limit 1;
    if v_email is not null or jsonb_array_length(v_lists->'emails') > 0 then
      update public."Contact" set "Email" = v_email
       where "ContactID" = v_id and "Email" is distinct from v_email;
    end if;
  end if;
  if v_lists ? 'addresses' then
    select to_jsonb(a) into v_first_addr from public.contact_place_lines a
     where a.contact_id = v_id order by a.position nulls last, a.id limit 1;
    update public."Contact" set
        "Adresse" = v_first_addr->>'adresse', "CodePostal" = v_first_addr->>'code_postal',
        "Ville" = v_first_addr->>'ville', "Pays" = v_first_addr->>'pays'
     where "ContactID" = v_id
       and ("Adresse", "CodePostal", "Ville", "Pays") is distinct from
           (v_first_addr->>'adresse', v_first_addr->>'code_postal', v_first_addr->>'ville', v_first_addr->>'pays');
  end if;

  exception when raise_exception then
    if sqlerrm = 'link_not_found' and nullif(p->>'id', '') is not null then
      return jsonb_build_object('refused', 'stale', 'detail', 'addresses', 'card', public._contact_card(v_id));
    end if;
    raise;
  end;

  if nullif(p->>'id', '') is not null and v_write = '{}'::jsonb and cardinality(v_kinds_changed) = 0 then
    return jsonb_build_object('unchanged', true, 'card', public._contact_card(v_id));
  end if;
  if not v_admin and nullif(p->>'id', '') is not null then
    insert into public.system_log (action, event_type, table_name, row_id, old_value, new_value, author_id, user_id)
    values ('Contact modifié', 'contact_team_change', 'Contact', v_id::text,
            coalesce((select jsonb_object_agg(u.fld, v_oldj->u.fld) from unnest(v_changed) as u(fld)), '{}'::jsonb),
            coalesce((select jsonb_object_agg(u.fld, v_write->u.fld) from unnest(v_changed) as u(fld)), '{}'::jsonb)
              || case when cardinality(v_kinds_changed) > 0 then jsonb_build_object('_lists', to_jsonb(v_kinds_changed)) else '{}'::jsonb end,
            auth.uid(), auth.uid());
  end if;
  return jsonb_build_object('ok', true, 'created', p->>'id' is null or p->>'id' = '',
    'changed', to_jsonb(v_changed || v_kinds_changed), 'card', public._contact_card(v_id));
end $function$;

-- journal_propose_name_links: the live text (md5 5ebf3854…) with the « Autres noms » block and the de-duplication.
CREATE OR REPLACE FUNCTION public.journal_propose_name_links(p_limit integer DEFAULT 200, p_dry boolean DEFAULT false, p_since date DEFAULT NULL::date, p_also bigint[] DEFAULT '{}'::bigint[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
  v_fold text;
  v_acc text;
  -- Cards: id, family name (folded), and three patterns (null = that rule does not apply to the card).
  k_ids int[];
  k_fam text[];
  k_hint text[];   -- its folded Nom, and
  k_ihint text[];  -- its folded institution: one of them must be in the folded text before any regex runs (pre-filter)
  k_full text[];
  k_inst text[];
  k_civ text[];
  -- Ideas: id, pattern.
  i_ids uuid[];
  i_pat text[];
  i int;
  v_contacts int[];
  v_works int[];
  v_ideas uuid[];
  v_fams text[];
  v_room int;
  v_lines int := 0;
  n_contacts int := 0;
  n_works int := 0;
  n_ideas int := 0;
  v_sample jsonb := '[]'::jsonb;
  v_id text;
  c_b constant text := '(^|[^[:alnum:]])';
  c_e constant text := '([^[:alnum:]]|$)';
  -- Words that make no idea title on their own.
  c_stop constant text[] := array['titre', 'notes', 'sans', 'idees', 'idee', 'avec', 'dans', 'pour', 'entre', 'autre',
    'series', 'serie', 'about', 'without', 'title', 'study', 'etude'];
begin
  -- Every card counted for uniqueness (archived, private, Pem's and the team's included); only some are proposed.
  with all_cards as (
    select c."ContactID" as id, c.archived_at, c.is_admin, c.auth_user_id, c.is_team_member, c."IsTeamMember", c.is_private,
           public._name_fold(c."Prénom") as pre, public._name_fold(c."Nom") as nom,
           public._name_fold(c."NomInstitution") as inst, public._accent_fold(btrim(coalesce(c."Nom", ''))) as nom_acc
      from public."Contact" c
  ), counted as (
    select a.*,
           count(*) over (partition by nom) as n_nom,
           count(*) over (partition by inst) as n_inst,
           (select count(*) from all_cards b
             where b.pre <> '' and b.nom <> '' and a.pre <> '' and a.nom <> ''
               and ((b.pre = a.pre and b.nom = a.nom) or (b.pre = a.nom and b.nom = a.pre))) as n_full
      from all_cards a
  ), proposable as (
    select id, nom, nom as hint, inst as ihint,
      case when pre <> '' and nom <> '' and length(pre || ' ' || nom) >= 5 and n_full = 1
           then c_b || '(' || public._re_escape(pre || ' ' || nom) || '|' || public._re_escape(nom || ' ' || pre) || ')' || c_e end as full_pat,
      case when (length(inst) >= 8 or inst like '% %') and length(inst) >= 5 and n_inst = 1
           then c_b || public._re_escape(inst) || c_e end as inst_pat,
      case when length(nom) >= 5 and n_nom = 1
           then '(^|[^[:alpha:]])(Monsieur|Madame|Mademoiselle|Mme\.?|Mlle\.?|M\.|Maitre|Docteur|Dr\.?)\s+\**('
                || public._re_escape(nom_acc) || '|' || public._re_escape(upper(nom_acc)) || '|'
                || public._re_escape(initcap(nom_acc)) || ')' || c_e end as civ_pat
      from counted
     where archived_at is null
       and not coalesce(is_admin, false)
       and auth_user_id is null
       and not coalesce(is_team_member, false)
       and not coalesce("IsTeamMember", false)
       -- A private card is never proposed (it still counts for uniqueness above; lead's live check 2026-12-01).
       and not coalesce(is_private, false)
  )
  select coalesce(array_agg(id order by id), '{}'), coalesce(array_agg(nom order by id), '{}'),
         coalesce(array_agg(hint order by id), '{}'), coalesce(array_agg(ihint order by id), '{}'),
         coalesce(array_agg(full_pat order by id), '{}'), coalesce(array_agg(inst_pat order by id), '{}'),
         coalesce(array_agg(civ_pat order by id), '{}')
    into k_ids, k_fam, k_hint, k_ihint, k_full, k_inst, k_civ
    from proposable
   where full_pat is not null or inst_pat is not null or civ_pat is not null;

  -- « Autres noms » (journal_graph.sql): each variant of a proposable card is one more exact name, matched as a whole
  -- word. Only a variant of 4 letters or more, used by one card only and equal to no other card's name, family name or
  -- institution (a shared name proposes nobody, as above).
  with variants as (
    select c."ContactID" as id, public._name_fold(v) as v
      from public."Contact" c cross join lateral unnest(c.other_names) v
     where c.archived_at is null
       and not coalesce(c.is_admin, false)
       and c.auth_user_id is null
       and not coalesce(c.is_team_member, false)
       and not coalesce(c."IsTeamMember", false)
       and not coalesce(c.is_private, false)
  ), every_variant as (
    select c."ContactID" as id, public._name_fold(v) as v
      from public."Contact" c cross join lateral unnest(c.other_names) v
  ), usable as (
    select distinct a.id, a.v
      from variants a
     where length(regexp_replace(a.v, '[^[:alnum:]]', '', 'g')) >= 4
       and not exists (select 1 from every_variant b where b.v = a.v and b.id <> a.id)
       and not exists (select 1 from public."Contact" o
                        where o."ContactID" <> a.id
                          and (public._name_fold(o."Nom") = a.v
                               or public._name_fold(o."NomInstitution") = a.v
                               or public._name_fold(concat_ws(' ', o."Prénom", o."Nom")) = a.v
                               or public._name_fold(concat_ws(' ', o."Nom", o."Prénom")) = a.v))
  )
  select k_ids || coalesce(array_agg(id order by id, v), '{}'),
         k_fam || coalesce(array_agg(''::text order by id, v), '{}'),
         k_hint || coalesce(array_agg(v order by id, v), '{}'),
         k_ihint || coalesce(array_agg(''::text order by id, v), '{}'),
         k_full || coalesce(array_agg(c_b || public._re_escape(v) || c_e order by id, v), '{}'),
         k_inst || coalesce(array_agg(null::text order by id, v), '{}'),
         k_civ || coalesce(array_agg(null::text order by id, v), '{}')
    into k_ids, k_fam, k_hint, k_ihint, k_full, k_inst, k_civ
    from usable;

  -- Ideas: shown, a real title, unique among every idea.
  with ideas as (
    select ci.id, public._name_fold(ci.titre) as t, count(*) over (partition by public._name_fold(ci.titre)) as n
      from public.concept ci
  )
  select coalesce(array_agg(id order by id), '{}'), coalesce(array_agg(c_b || public._re_escape(t) || c_e order by id), '{}')
    into i_ids, i_pat
    from ideas
   where n = 1
     and (length(t) >= 8 or t like '% %')
     and exists (select 1 from unnest(regexp_split_to_array(t, '[^a-z0-9]+')) w where length(w) >= 5 and not (w = any(c_stop)))
     and public._concept_shown(id);

  for r in
    select je.id, je.event_on, je.photo_id, je.document_id, je.provenance,
           coalesce((select fx.body from public.journal_entry fx
                      where fx.corrects_id = je.id and fx.hidden_at is null
                      order by fx.created_at desc, fx.id desc limit 1), je.body) as shown
      from public.journal_entry je
     where je.ai_names_at is null and je.corrects_id is null
       -- Held for now: not selected, not marked (read once in the stream).
       and je.hidden_at is null
       and je.visibility = 'team'
       and je.review is null
       and not exists (select 1 from public.journal_entry_label l where l.entry_id = je.id and l.label = 'test' and l.removed_at is null)
     order by je.id
     limit greatest(p_limit, 0)
  loop
    v_lines := v_lines + 1;
    v_contacts := '{}';
    v_works := '{}';
    v_ideas := '{}';

    -- Never a proposal on these (marked read all the same).
    if not (r.photo_id is not null
            or (r.document_id is not null and r.provenance is distinct from 'ai')
            or btrim(coalesce(r.shown, '')) in ('', '(rien entendu)', '(transcription à venir)')
            or (p_since is not null and r.event_on < p_since and not (r.id = any(coalesce(p_also, '{}'))))) then

      v_fold := ' ' || public._name_fold(r.shown) || ' ';
      v_acc := ' ' || regexp_replace(public._accent_fold(r.shown), '\s+', ' ', 'g') || ' ';

      -- Cards.
      v_fams := '{}';
      for i in 1 .. coalesce(cardinality(k_ids), 0) loop
        -- Every pattern of a card holds its Nom or its institution: neither in the text, no regex to run.
        continue when (k_hint[i] = '' or position(k_hint[i] in v_fold) = 0)
                  and (k_ihint[i] = '' or position(k_ihint[i] in v_fold) = 0);
        if (k_full[i] is not null and v_fold ~ k_full[i])
           or (k_inst[i] is not null and v_fold ~ k_inst[i])
           or (k_civ[i] is not null and v_acc ~ k_civ[i]) then
          v_contacts := v_contacts || k_ids[i];
          if length(k_fam[i]) >= 5 then v_fams := v_fams || k_fam[i]; end if;
        end if;
      end loop;
      -- A card matched by its name and by a variant is proposed once.
      v_contacts := array(select distinct x from unnest(v_contacts) x order by x);

      -- Works: a portrait / a dedication of a card matched here; at most 3 for the line.
      if cardinality(v_fams) > 0 then
        v_works := array(
          select o."OeuvreID" from public."Oeuvres" o
           where o.deleted_at is null
             and exists (select 1 from unnest(v_fams) f
                          where public._name_fold(o."Titre") ~ (c_b || public._re_escape(f) || c_e))
           order by o."OeuvreID"
           limit 3);
      end if;

      -- Ideas.
      for i in 1 .. coalesce(cardinality(i_ids), 0) loop
        if v_fold ~ i_pat[i] then v_ideas := v_ideas || i_ids[i]; end if;
      end loop;

      -- Already linked, proposed or refused on this line: not again.
      v_contacts := array(select x from unnest(v_contacts) x
        where not exists (select 1 from public.journal_entry_link l where l.entry_id = r.id and l.contact_id = x));
      v_works := array(select x from unnest(v_works) x
        where not exists (select 1 from public.journal_entry_link l where l.entry_id = r.id and l.oeuvre_id = x));
      v_ideas := array(select x from unnest(v_ideas) x
        where not exists (select 1 from public.journal_entry_link l where l.entry_id = r.id and l.concept_id = x));

      -- At most 8 a line: people first, then works, then ideas.
      v_room := 8;
      v_contacts := v_contacts[1:least(cardinality(v_contacts), v_room)];
      v_room := v_room - coalesce(cardinality(v_contacts), 0);
      v_works := v_works[1:least(cardinality(v_works), v_room)];
      v_room := v_room - coalesce(cardinality(v_works), 0);
      v_ideas := v_ideas[1:least(cardinality(v_ideas), v_room)];

      n_contacts := n_contacts + coalesce(cardinality(v_contacts), 0);
      n_works := n_works + coalesce(cardinality(v_works), 0);
      n_ideas := n_ideas + coalesce(cardinality(v_ideas), 0);
      if jsonb_array_length(v_sample) < 40 then
        foreach v_id in array coalesce((select array_agg('c:' || x) from unnest(v_contacts) x), '{}'::text[])
                            || coalesce((select array_agg('w:' || x) from unnest(v_works) x), '{}'::text[])
                            || coalesce((select array_agg('i:' || x) from unnest(v_ideas) x), '{}'::text[]) loop
          exit when jsonb_array_length(v_sample) >= 40;
          v_sample := v_sample || jsonb_build_object('entry', r.id, 'kind', split_part(v_id, ':', 1), 'id', split_part(v_id, ':', 2));
        end loop;
      end if;

      if not p_dry then
        insert into public.journal_entry_link (entry_id, contact_id, relation, proposed_by, created_by)
          select r.id, x, 'about', 'ai', null from unnest(v_contacts) x on conflict do nothing;
        insert into public.journal_entry_link (entry_id, oeuvre_id, relation, proposed_by, created_by)
          select r.id, x, 'about', 'ai', null from unnest(v_works) x on conflict do nothing;
        insert into public.journal_entry_link (entry_id, concept_id, relation, proposed_by, created_by)
          select r.id, x, 'about', 'ai', null from unnest(v_ideas) x on conflict do nothing;
      end if;
    end if;

    if not p_dry then
      update public.journal_entry set ai_names_at = now() where id = r.id;
    end if;
  end loop;

  return jsonb_build_object('lines', v_lines, 'proposed', n_contacts + n_works + n_ideas,
    'contacts', n_contacts, 'works', n_works, 'ideas', n_ideas, 'dry', p_dry, 'sample', v_sample);
end;
$function$;

-- node_search_text: the live text (md5 c596c9cb…) with « Autres noms » in a person's text.
CREATE OR REPLACE FUNCTION public.node_search_text(p_node_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT nullif(
    trim(
      CASE n.node_type
        WHEN 'oeuvre' THEN (
          SELECT public.oeuvre_search_text(o."OeuvreID")
          FROM public."Oeuvres" o
          WHERE o."OeuvreID"::text = n.source_pk
        )
        WHEN 'contact' THEN (
          SELECT concat_ws(
            '. ',
            concat_ws(' ', c."Prénom", c."Nom"),
            c."NomInstitution",
            nullif(array_to_string(c.other_names, ', '), ''),
            c."Notes"
          )
          FROM public."Contact" c
          WHERE c."ContactID"::text = n.source_pk
        )
        WHEN 'theme' THEN (
          SELECT t.name FROM public.theme t WHERE t.id::text = n.source_pk
        )
        WHEN 'concept' THEN (
          SELECT concat_ws('. ', cp.titre, cp.description)
          FROM public.concept cp
          WHERE cp.id::text = n.source_pk
        )
        WHEN 'working_group' THEN (
          SELECT concat_ws('. ', wg.name, wg.note)
          FROM public.working_group wg
          WHERE wg.id::text = n.source_pk
        )
        WHEN 'exhibition' THEN (
          SELECT concat_ws(
            '. ',
            sp.nom,
            sp.localisation,
            concat_ws(' – ', sp.date_debut::text, sp.date_fin::text),
            sp.notes
          )
          FROM public.suivi_process sp
          WHERE sp.id::text = n.source_pk AND sp.type = 'exposition'
        )
        WHEN 'journal_entry' THEN (
          SELECT CASE WHEN shown.t IN ('(rien entendu)', '(transcription à venir)') THEN NULL ELSE shown.t END
          FROM public.journal_entry je
          CROSS JOIN LATERAL (
            SELECT coalesce((
              SELECT fx.body FROM public.journal_entry fx
              WHERE fx.corrects_id = je.id AND fx.hidden_at IS NULL
              ORDER BY fx.created_at DESC
              LIMIT 1
            ), je.body) AS t
          ) shown
          WHERE je.id::text = n.source_pk AND je.corrects_id IS NULL AND je.hidden_at IS NULL AND je.visibility = 'team'
        )
        ELSE NULL
      END
    ),
    ''
  )
  FROM public.nodes n
  WHERE n.node_id = p_node_id;
$function$;

-- 7. merge_contacts: the live text (md5 819809a7…) with « Autres noms » kept.
CREATE OR REPLACE FUNCTION public.merge_contacts(p_keep integer, p_lose integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_keep      public."Contact"%rowtype;
  v_lose      public."Contact"%rowtype;
  v_keep_j    jsonb;
  v_lose_j    jsonb;
  v_patch     jsonb := '{}'::jsonb;
  v_key       text;
  v_val       jsonb;
  v_set       text;
  v_lose_inv  integer;
  v_keep_inv  integer;
begin
  if p_keep is null or p_lose is null or p_keep = p_lose then
    raise exception 'merge_invalid';
  end if;
  if not public.is_admin() then
    raise exception 'merge_forbidden';
  end if;

  perform 1 from public."Contact" where "ContactID" in (p_keep, p_lose) order by "ContactID" for update;
  select * into v_keep from public."Contact" where "ContactID" = p_keep;
  select * into v_lose from public."Contact" where "ContactID" = p_lose;
  if v_keep."ContactID" is null or v_lose."ContactID" is null then
    raise exception 'merge_not_found';
  end if;

  if v_keep.auth_user_id is not null and v_lose.auth_user_id is not null
     and v_keep.auth_user_id <> v_lose.auth_user_id then
    raise exception 'merge_two_logins';
  end if;

  select count(*) into v_lose_inv from public.invoice where party_id = p_lose;
  if v_lose_inv > 0 then
    select count(*) into v_keep_inv from public.invoice where party_id = p_keep;
    raise exception '%', case when v_keep_inv > 0 then 'merge_both_invoiced' else 'merge_invoices' end;
  end if;

  v_keep_j := to_jsonb(v_keep);
  v_lose_j := to_jsonb(v_lose);
  for v_key, v_val in select key, value from jsonb_each(v_lose_j) loop
    continue when v_key in ('ContactID', 'auth_user_id', 'Website', 'Instagram', 'LinkedIn', 'Facebook', 'Twitter');
    if v_key in ('is_team_member', 'IsTeamMember', 'is_private') then
      if not coalesce((v_keep_j ->> v_key)::boolean, false) and coalesce((v_lose_j ->> v_key)::boolean, false) then
        v_patch := v_patch || jsonb_build_object(v_key, true);
      end if;
      continue;
    end if;
    continue when v_val = 'null'::jsonb or v_val = '""'::jsonb;
    if (v_keep_j -> v_key) = 'null'::jsonb or (v_keep_j -> v_key) = '""'::jsonb then
      v_patch := v_patch || jsonb_build_object(v_key, v_val);
    end if;
  end loop;

  if v_keep.auth_user_id is null and v_lose.auth_user_id is not null then
    update public."Contact" set auth_user_id = null where "ContactID" = p_lose;
    v_patch := v_patch || jsonb_build_object('auth_user_id', v_lose.auth_user_id);
  end if;

  if v_patch <> '{}'::jsonb then
    select string_agg(format('%1$I = r.%1$I', k), ', ') into v_set from jsonb_object_keys(v_patch) k;
    execute format(
      'update public."Contact" t set %s from jsonb_populate_record(null::public."Contact", $1) r where t."ContactID" = $2',
      v_set
    ) using v_patch, p_keep;
  end if;

  update public.place_address_map m set link_id = k.id
    from public.contact_place l, public.contact_place k
   where m.link_id = l.id and l.contact_id = p_lose and l.until is null
     and k.contact_id = p_keep and k.until is null and k.place_id = l.place_id and k.role = l.role;
  delete from public.contact_place l
   where l.contact_id = p_lose and l.until is null
     and exists (select 1 from public.contact_place k
                  where k.contact_id = p_keep and k.until is null and k.place_id = l.place_id and k.role = l.role);
  if exists (select 1 from public.contact_place where contact_id = p_keep and is_primary and until is null) then
    update public.contact_place set is_primary = false where contact_id = p_lose and is_primary;
  end if;
  update public.contact_place     set contact_id = p_keep where contact_id = p_lose;
  update public.contact_addresses set contact_id = p_keep where contact_id = p_lose;

  update public.work_order     set party_id        = p_keep where party_id        = p_lose;
  update public."Oeuvres"      set "ContactID"     = p_keep where "ContactID"     = p_lose;
  update public."Oeuvres"      set "LocalisationID"= p_keep where "LocalisationID"= p_lose;
  update public."Oeuvres"      set "AcheteurID"    = p_keep where "AcheteurID"    = p_lose;
  update public.suivi_process  set contact_id      = p_keep where contact_id      = p_lose;
  update public.document       set contact_id      = p_keep where contact_id      = p_lose;
  update public.expense        set contact_id      = p_keep where contact_id      = p_lose;
  update public.shipment       set to_contact_id   = p_keep where to_contact_id   = p_lose;
  update public.stock_item     set supplier_id     = p_keep, updated_at = now() where supplier_id     = p_lose;
  update public.supply_order   set supplier_id     = p_keep where supplier_id     = p_lose;
  update public.private_link   set contact_id      = p_keep where contact_id      = p_lose;
  update public.page_view      set team_contact_id = p_keep where team_contact_id = p_lose;
  -- Journal person links (journal_step_b2.sql): on a line both cards are linked to, the better row stays — ticked over
  -- open over refused (journal_name_links.sql, Kaizen #69: a refused or open proposal of the PC on the kept card must
  -- never delete a link Pem ticked on the lost one); the other goes, the rest move.
  perform set_config('pem.contact_merge', 'on', true);
  delete from public.journal_entry_link l
   where l.contact_id = p_lose
     and exists (select 1 from public.journal_entry_link k
                  where k.contact_id = p_keep and k.entry_id = l.entry_id
                    and public._link_rank(k.validated_at, k.rejected_at) >= public._link_rank(l.validated_at, l.rejected_at));
  delete from public.journal_entry_link k
   where k.contact_id = p_keep
     and exists (select 1 from public.journal_entry_link l where l.contact_id = p_lose and l.entry_id = k.entry_id);
  update public.journal_entry_link set contact_id = p_keep where contact_id = p_lose;
  perform set_config('pem.contact_merge', '', true);

  delete from public.event_contact l
   where l.contact_id = p_lose
     and exists (select 1 from public.event_contact k
                  where k.contact_id = p_keep and k.process_id = l.process_id and k.role = l.role);
  update public.event_contact set contact_id = p_keep where contact_id = p_lose;

  delete from public.contact_emails l
   where l.contact_id = p_lose
     and (exists (select 1 from public.contact_emails k where k.contact_id = p_keep
                   and lower(btrim(k.email)) = lower(btrim(l.email)))
       or exists (select 1 from public.contact_emails e where e.contact_id = p_lose and e.id < l.id
                   and lower(btrim(e.email)) = lower(btrim(l.email))));
  update public.contact_emails set contact_id = p_keep where contact_id = p_lose;

  delete from public.contact_phones l
   where l.contact_id = p_lose
     and (exists (select 1 from public.contact_phones k where k.contact_id = p_keep
                   and regexp_replace(k.phone, '\D', '', 'g') = regexp_replace(l.phone, '\D', '', 'g'))
       or exists (select 1 from public.contact_phones e where e.contact_id = p_lose and e.id < l.id
                   and regexp_replace(e.phone, '\D', '', 'g') = regexp_replace(l.phone, '\D', '', 'g')));
  update public.contact_phones set contact_id = p_keep where contact_id = p_lose;

  delete from public.contact_websites l
   where l.contact_id = p_lose
     and (exists (select 1 from public.contact_websites k where k.contact_id = p_keep
                   and regexp_replace(regexp_replace(lower(btrim(k.url)), '^https?://', ''), '/$', '')
                     = regexp_replace(regexp_replace(lower(btrim(l.url)), '^https?://', ''), '/$', ''))
       or exists (select 1 from public.contact_websites e where e.contact_id = p_lose and e.id < l.id
                   and regexp_replace(regexp_replace(lower(btrim(e.url)), '^https?://', ''), '/$', '')
                     = regexp_replace(regexp_replace(lower(btrim(l.url)), '^https?://', ''), '/$', '')));
  update public.contact_websites set contact_id = p_keep where contact_id = p_lose;

  delete from public.contact_socials l
   where l.contact_id = p_lose
     and (exists (select 1 from public.contact_socials k where k.contact_id = p_keep
                   and lower(btrim(coalesce(k.platform, ''))) = lower(btrim(coalesce(l.platform, '')))
                   and lower(btrim(coalesce(k.handle, '')))   = lower(btrim(coalesce(l.handle, ''))))
       or exists (select 1 from public.contact_socials e where e.contact_id = p_lose and e.id < l.id
                   and lower(btrim(coalesce(e.platform, ''))) = lower(btrim(coalesce(l.platform, '')))
                   and lower(btrim(coalesce(e.handle, '')))   = lower(btrim(coalesce(l.handle, '')))));
  update public.contact_socials set contact_id = p_keep where contact_id = p_lose;

  update public.ai_job l
     set status = 'failed', error = format('merged into #%s', p_keep), done_at = now()
   where l.kind = 'card' and l.target_id = p_lose::text and l.status in ('waiting', 'running')
     and exists (select 1 from public.ai_job k
                  where k.kind = 'card' and k.target_id = p_keep::text and k.status in ('waiting', 'running'));
  update public.ai_job set target_id = p_keep::text where kind = 'card' and target_id = p_lose::text;

  update public.pending_changes set payload = jsonb_set(payload, '{contact_id}', to_jsonb(p_keep::text))
   where payload->>'contact_id' = p_lose::text;
  update public.pending_changes set payload = jsonb_set(payload, '{localisation_id}', to_jsonb(p_keep::text))
   where payload->>'localisation_id' = p_lose::text;
  update public.pending_changes set payload = jsonb_set(payload, '{acheteur_id}', to_jsonb(p_keep::text))
   where payload->>'acheteur_id' = p_lose::text;
  update public.pending_changes set baseline = jsonb_set(baseline, '{ContactID}', to_jsonb(p_keep))
   where baseline->>'ContactID' = p_lose::text;
  update public.pending_changes set baseline = jsonb_set(baseline, '{LocalisationID}', to_jsonb(p_keep))
   where baseline->>'LocalisationID' = p_lose::text;
  update public.pending_changes set baseline = jsonb_set(baseline, '{AcheteurID}', to_jsonb(p_keep))
   where baseline->>'AcheteurID' = p_lose::text;
  update public.oeuvre_versions set snapshot = jsonb_set(snapshot, '{ContactID}', to_jsonb(p_keep))
   where snapshot->>'ContactID' = p_lose::text;
  update public.oeuvre_versions set snapshot = jsonb_set(snapshot, '{LocalisationID}', to_jsonb(p_keep))
   where snapshot->>'LocalisationID' = p_lose::text;
  update public.oeuvre_versions set snapshot = jsonb_set(snapshot, '{AcheteurID}', to_jsonb(p_keep))
   where snapshot->>'AcheteurID' = p_lose::text;

  -- People spheres and human links (people_spheres_dates_links.sql).
  insert into public.contact_tag (contact_id, sphere_id, created_at, created_by)
    select p_keep, t.sphere_id, t.created_at, t.created_by from public.contact_tag t where t.contact_id = p_lose
    on conflict do nothing;
  delete from public.contact_tag where contact_id = p_lose;
  perform public._merge_person_links(p_keep, p_lose);

  -- « Autres noms » (journal_graph.sql): the kept card keeps its own, gains the lost card's, and the lost card's name
  -- and institution when they differ from its own (Pem 01/12: « You keep everything if it's relevant »).
  update public."Contact" k
     set other_names = coalesce((
       select array_agg(x order by x)
         from (select distinct on (public._name_fold(y)) btrim(y) as x
                 from unnest(k.other_names || v_lose.other_names
                             || array[concat_ws(' ', v_lose."Prénom", v_lose."Nom"), v_lose."NomInstitution"]) y
                where nullif(btrim(coalesce(y, '')), '') is not null
                  and public._name_fold(y) <> public._name_fold(concat_ws(' ', k."Prénom", k."Nom"))
                  and public._name_fold(y) <> public._name_fold(k."NomInstitution")
                order by public._name_fold(y), btrim(y)) d), '{}')
   where k."ContactID" = p_keep;

  delete from public."Contact" where "ContactID" = p_lose;

  return p_keep;
end;
$function$;

-- 8. Views, rebuilt from their live text (guarded above).
create or replace view public.entity with (security_invoker = true) as
 SELECT n.node_id,
    n.node_type,
    n.source_pk,
    n.created_at,
        CASE n.node_type
            WHEN 'oeuvre'::text THEN o."Titre"
            WHEN 'contact'::text THEN (contact_list_label((c."Nom")::text, (c."Prénom")::text, (c."NomInstitution")::text))::character varying
            WHEN 'theme'::text THEN (t.name)::character varying
            WHEN 'concept'::text THEN (cp.titre)::character varying
            WHEN 'working_group'::text THEN (wg.name)::character varying
            WHEN 'exhibition'::text THEN (sp.nom)::character varying
            WHEN 'journal_entry'::text THEN ("left"(regexp_replace(btrim(je.body), '\s+'::text, ' '::text, 'g'::text), 80))::character varying
            WHEN 'document'::text THEN (d.name)::character varying
            ELSE NULL::character varying
        END AS display_label,
        CASE n.node_type
            WHEN 'oeuvre'::text THEN o."Titre"
            WHEN 'contact'::text THEN (contact_list_label((c."Nom")::text, (c."Prénom")::text, (c."NomInstitution")::text))::character varying
            WHEN 'theme'::text THEN (t.name)::character varying
            WHEN 'concept'::text THEN (cp.titre)::character varying
            WHEN 'working_group'::text THEN (wg.name)::character varying
            WHEN 'exhibition'::text THEN (sp.nom)::character varying
            WHEN 'journal_entry'::text THEN ("left"(regexp_replace(btrim(je.body), '\s+'::text, ' '::text, 'g'::text), 80))::character varying
            WHEN 'document'::text THEN (d.name)::character varying
            ELSE NULL::character varying
        END AS title,
        CASE n.node_type
            WHEN 'oeuvre'::text THEN o.is_public
            ELSE false
        END AS is_public,
        CASE n.node_type
            WHEN 'oeuvre'::text THEN o."OeuvreID"
            WHEN 'contact'::text THEN c."ContactID"
            WHEN 'journal_entry'::text THEN (je.id)::integer
            ELSE NULL::integer
        END AS legacy_int_id,
        CASE n.node_type
            WHEN 'concept'::text THEN cp.id
            WHEN 'working_group'::text THEN wg.id
            WHEN 'exhibition'::text THEN sp.id
            WHEN 'document'::text THEN d.id
            ELSE NULL::uuid
        END AS legacy_uuid
   FROM ((((((((nodes n
     LEFT JOIN "Oeuvres" o ON (((n.node_type = 'oeuvre'::text) AND (n.source_pk = (o."OeuvreID")::text))))
     LEFT JOIN "Contact" c ON (((n.node_type = 'contact'::text) AND (n.source_pk = (c."ContactID")::text))))
     LEFT JOIN theme t ON (((n.node_type = 'theme'::text) AND (n.source_pk = (t.id)::text))))
     LEFT JOIN concept cp ON (((n.node_type = 'concept'::text) AND (n.source_pk = (cp.id)::text))))
     LEFT JOIN working_group wg ON (((n.node_type = 'working_group'::text) AND (n.source_pk = (wg.id)::text))))
     LEFT JOIN suivi_process sp ON (((n.node_type = 'exhibition'::text) AND (n.source_pk = (sp.id)::text) AND (sp.type = 'exposition'::text))))
     LEFT JOIN journal_entry je ON (((n.node_type = 'journal_entry'::text) AND (n.source_pk = (je.id)::text))))
     LEFT JOIN document d ON (((n.node_type = 'document'::text) AND (n.source_pk = (d.id)::text))));

create or replace view public.edge_fact with (security_invoker = true) as
 SELECT r.id AS edge_id,
    r.relation_type,
    r.strength,
    r.description,
    r.created_at AS edge_created_at,
    r.source_id AS legacy_source_oeuvre_id,
    r.target_id AS legacy_target_oeuvre_id,
    r.source_uid AS source_node_id,
    r.target_uid AS target_node_id,
    es.node_type AS source_node_type,
    es.source_pk,
    COALESCE(es.display_label, es.title) AS source_label,
    es.legacy_int_id AS source_legacy_int_id,
    es.legacy_uuid AS source_legacy_uuid,
    et.node_type AS target_node_type,
    et.source_pk AS target_pk,
    COALESCE(et.display_label, et.title) AS target_label,
    et.legacy_int_id AS target_legacy_int_id,
    et.legacy_uuid AS target_legacy_uuid
   FROM ((tblrelations r
     LEFT JOIN entity es ON ((es.node_id = r.source_uid)))
     LEFT JOIN entity et ON ((et.node_id = r.target_uid)))
  WHERE ((r.source_uid IS NOT NULL) AND (r.target_uid IS NOT NULL) AND (r.state = 'fact'::text) AND (r.source_kind IS DISTINCT FROM 'journal'::text));

-- 9. Grants: helpers are not doors (principle 4); the read check is called by the read rule, as the reader.
revoke all on function public._graph_document_node(uuid) from public, anon, authenticated;
revoke all on function public.graph_trg_register_document_node() from public, anon, authenticated;
revoke all on function public.graph_trg_unregister_document_node() from public, anon, authenticated;
revoke all on function public._graph_journal_link_upsert(public.journal_entry_link) from public, anon, authenticated;
revoke all on function public.graph_sync_journal_link() from public, anon, authenticated;
revoke all on function public.graph_journal_edge_readable(text) from public, anon;
grant execute on function public.graph_journal_edge_readable(text) to authenticated;

commit;
