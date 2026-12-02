-- rating.sql — PLAN step 4: Pem's rating 0–5 is the weight of a connection, one tap (PRINCIPLES G2, G3).
-- Scope sheet: docs/design/graph/Rating.scope.md (reviewed before the build, Pem's answers 02/12: an old ✓ = 3, a link
-- he types himself = 5, a team owner's number is the weight, « Garder » on the Fil = 3).
--
-- a. journal_entry_link.rating (0–5, null = not rated), rated_by, rated_at. 0 = refused (rejected_at set), 1–5 = a fact
--    (validated_at set). Backfill: Pem's ✕ → 0; the PC proposals he ticked → 3; his own typed links stay null (weight 5).
--    The PC's threshold refusals (rejected_by null) stay null: not his 0, still refused.
-- b. tblrelations.strength is the weight: 0–5, and never 0 on a fact; rated_by, rated_at say who rated (G2). The other
--    3 800 rows keep 3, unrated.
-- c. The mirror (_graph_journal_link_upsert, step 3) carries the weight: refused → 0, rated → its number, Pem's own fact
--    → 5, else 3. Re-run over every link at the end of the file.
-- d. Doors: journal_link_rate (admin, a proposal of the PC or the team), idea_theme_rate (the idea's owner, a waiting
--    theme proposal). idea_theme_refuse is dropped (0 does it). Pem's own pick of a proposal (journal_accept_proposed_link,
--    decide_web_job) rates it 5; the owner's own idea ↔ theme link weighs 5.
-- e. rating / rated_by / rated_at are written only by the database's own functions: a direct write from the app
--    (authenticated / anon) is refused; a team member's insert has them cleared (journal_entry_link_submit).
--
-- Every function replaced here is guarded by the md5 of its live text (02/12); a mismatch stops the file.
-- Run as the owner (postgres), in one transaction; strip CR first (tr -d '\r'). Then: npm run gen:types, typecheck.

begin;

-- 0. Guards ---------------------------------------------------------------------------------------------------------
do $guard$
declare
  r record;
begin
  for r in
    select * from (values
      -- live text of 02/12                                      -- this file's own text (a second run)
      ('_graph_journal_link_upsert',   'c1a6f6a9198cf4bf25e7c22be605d7c1', '72c1ac5a52a39016fd8c6a3a77fc55a6'),
      ('journal_accept_proposed_link', '44e8a74cde040b253a7d22f85bd0eb93', 'c547b7e9909b6aeddc89532c3a79a080'),
      ('decide_web_job',               'b2385c2f4f405dc19bdc8f99344cb002', '816bc1f47f5d1490f084039bedab4dea'),
      ('journal_entry_link_submit',    '8065ae70acf15f45a36a3fc2b5ddec79', 'd9446ab92f110ea441c0fd8f4a28d797'),
      ('idea_theme_link',              '42189e57af0b0ef7c0ef63bad330e845', '8842c9ab445a540d6df442d5bc43a6f1'),
      ('_idea_theme_ends',             '2932da5d3d5ecaad50129c4d39f8f190', '2932da5d3d5ecaad50129c4d39f8f190')) v(fn, want, mine)
  loop
    if (select md5(p.prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.proname = r.fn) not in (r.want, r.mine) then
      raise exception 'rating guard: % is not the text this file was written against (02/12)', r.fn;
    end if;
  end loop;
  if (select pg_get_constraintdef(oid) from pg_constraint where conname = 'tblrelations_strength_check')
     is distinct from 'CHECK (((strength >= 1) AND (strength <= 5)))'
     and not exists (select 1 from pg_constraint where conname = 'tblrelations_weight_chk') then
    raise exception 'rating guard: tblrelations_strength_check changed since 02/12';
  end if;
  if (select count(*) from public."Contact" c where c.is_admin and c.auth_user_id is not null) <> 1 then
    raise exception 'rating guard: the backfill names the one admin as who ticked the old ✓; there is not exactly one';
  end if;
end
$guard$;

-- 1. The columns -----------------------------------------------------------------------------------------------------
alter table public.journal_entry_link
  add column if not exists rating smallint,
  add column if not exists rated_by uuid,
  add column if not exists rated_at timestamptz;
alter table public.journal_entry_link drop constraint if exists journal_entry_link_rating_chk;
alter table public.journal_entry_link add constraint journal_entry_link_rating_chk check (
  rating is null
  or (rating between 0 and 5
      and (rating = 0) = (rejected_at is not null)
      and (rating = 0 or validated_at is not null)));
alter table public.journal_entry_link drop constraint if exists journal_entry_link_rated_chk;
alter table public.journal_entry_link add constraint journal_entry_link_rated_chk
  check ((rating is null) = (rated_at is null));
comment on column public.journal_entry_link.rating is
  'Pem''s rating of a proposal, 0–5 (G3): 0 = no (refused, never shown again), 1–5 = a link at that weight. Null = not rated (his own typed link weighs 5, an unrated PC / team link 3). Written by journal_link_rate only.';

alter table public.tblrelations
  add column if not exists rated_by uuid,
  add column if not exists rated_at timestamptz;
alter table public.tblrelations drop constraint if exists tblrelations_strength_check;
alter table public.tblrelations drop constraint if exists tblrelations_weight_chk;
alter table public.tblrelations add constraint tblrelations_weight_chk
  check (strength is null or (strength between 0 and 5 and (state = 'refused' or strength >= 1)));
comment on column public.tblrelations.strength is
  'The weight, 0–5 (G3): Pem''s rating when rated_at is set, else the default (3; 5 for a link Pem typed). 0 only on a refused row. Weights multiply along a chain.';
comment on column public.tblrelations.rated_by is 'Who gave the rating (G2); null = never rated.';

-- 2. Only the database's own functions write a rating ----------------------------------------------------------------
-- Invoker trigger: a write from the app runs as authenticated / anon; the doors and the mirror run as their owner.
create or replace function public._rating_columns_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.rated_by is not null or new.rated_at is not null
       or (tg_table_name = 'journal_entry_link' and (to_jsonb(new) ->> 'rating') is not null) then
      raise exception 'rating_door_only' using errcode = '42501', detail = 'A rating is given through its door.';
    end if;
  elsif new.rated_by is distinct from old.rated_by or new.rated_at is distinct from old.rated_at
     or (tg_table_name = 'journal_entry_link' and (to_jsonb(new) ->> 'rating') is distinct from (to_jsonb(old) ->> 'rating')) then
    raise exception 'rating_door_only' using errcode = '42501', detail = 'A rating is given through its door.';
  end if;
  return new;
end;
$$;
revoke all on function public._rating_columns_guard() from public, anon, authenticated;

-- Named after trg_journal_entry_link_submit so a team member's insert is cleared first (triggers fire by name).
drop trigger if exists zz_rating_guard on public.journal_entry_link;
create trigger zz_rating_guard before insert or update on public.journal_entry_link
  for each row execute function public._rating_columns_guard();
drop trigger if exists zz_rating_guard on public.tblrelations;
create trigger zz_rating_guard before insert or update on public.tblrelations
  for each row execute function public._rating_columns_guard();

-- A team member's link is a suggestion: no decision, no rating (team_inputs.sql + the rating).
create or replace function public.journal_entry_link_submit()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if auth.uid() is not null and not is_admin() then
    new.proposed_by := 'team';
    new.validated_at := null;
    new.rejected_at := null;
    new.rejected_by := null;
    new.rating := null;
    new.rated_by := null;
    new.rated_at := null;
  end if;
  return new;
end;
$$;

-- 3. Backfill of the decisions already given ------------------------------------------------------------------------
-- Pem's ✕ → 0; the PC proposals he ticked → 3 (Pem 02/12), ticked by the one admin. Idempotent (rating null only).
update public.journal_entry_link
   set rating = 0, rated_by = rejected_by, rated_at = rejected_at
 where rating is null and rejected_at is not null and rejected_by is not null;
update public.journal_entry_link
   set rating = 3,
       rated_by = (select c.auth_user_id from public."Contact" c where c.is_admin and c.auth_user_id is not null),
       rated_at = validated_at
 where rating is null and validated_at is not null and proposed_by = 'ai';

-- 4. The mirror carries the weight ----------------------------------------------------------------------------------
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
  -- The weight (G3): refused 0; Pem's rating; a link Pem typed 5 (Pem 02/12); else the default 3.
  v_weight smallint := case when l.rejected_at is not null then 0
                            when l.rating is not null then l.rating
                            when l.validated_at is not null and l.proposed_by = 'pem' then 5
                            else 3 end;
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
           made_by = v_by, state = v_state, created_by = l.created_by,
           strength = v_weight, rated_by = l.rated_by, rated_at = l.rated_at
     where source_kind = 'journal' and source_ref = l.id::text;
    if found then return; end if;
  exception when unique_violation then
    -- Its twin already holds this pair and type (note → note only): this link keeps no row of its own, and the save
    -- is never refused for it (flow review 01/12).
    delete from public.tblrelations where source_kind = 'journal' and source_ref = l.id::text;
    return;
  end;

  insert into public.tblrelations
    (source_uid, target_uid, relation_type, source_kind, source_ref, made_by, state, created_by, created_at,
     strength, rated_by, rated_at)
  values (v_src, v_tgt, v_type, 'journal', l.id::text, v_by, v_state, l.created_by, l.created_at,
          v_weight, l.rated_by, l.rated_at)
  on conflict (source_uid, target_uid, relation_type)
    where source_uid is not null and target_uid is not null and relation_type is not null
    do nothing;
end;
$$;

-- 5. The Journal's door: Pem rates a proposal -------------------------------------------------------------------------
-- A proposal of the PC or of the team (his own links are rated with the Constellation dots, later). 0 = no (refused,
-- kept, never shown again); 1–5 = a link at that weight. A decided link can be re-rated: the opposite stamp is cleared.
-- Answers { id, rating, state } or { refused: admin_only | rating | not_found | own_link | entry_waiting | unchanged }.
create or replace function public.journal_link_rate(p_link bigint, p_rating smallint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  l public.journal_entry_link;
begin
  if v_uid is null or not public.is_admin() then
    return jsonb_build_object('refused', 'admin_only');
  end if;
  if p_rating is null or p_rating not between 0 and 5 then
    return jsonb_build_object('refused', 'rating');
  end if;
  select * into l from public.journal_entry_link where id = p_link for update;
  if not found then
    return jsonb_build_object('refused', 'not_found');
  end if;
  if l.proposed_by = 'pem' then
    return jsonb_build_object('refused', 'own_link');
  end if;
  -- As the ✓ before it: a link is confirmed only once its note is accepted (team_inputs.sql); a 0 is allowed.
  if p_rating > 0 and exists (select 1 from public.journal_entry e where e.id = l.entry_id and e.review is not null) then
    return jsonb_build_object('refused', 'entry_waiting');
  end if;
  if l.rating is not distinct from p_rating then
    return jsonb_build_object('refused', 'unchanged');
  end if;
  update public.journal_entry_link
     set rating = p_rating, rated_by = v_uid, rated_at = now(),
         validated_at = case when p_rating > 0 then coalesce(validated_at, now()) end,
         rejected_at = case when p_rating = 0 then now() end,
         rejected_by = case when p_rating = 0 then v_uid end
   where id = p_link;
  return jsonb_build_object('id', p_link, 'rating', p_rating,
                            'state', case when p_rating = 0 then 'refused' else 'fact' end);
end;
$$;
revoke all on function public.journal_link_rate(bigint, smallint) from public, anon;
grant execute on function public.journal_link_rate(bigint, smallint) to authenticated;

-- 6. Pem's own pick of a proposal rates it 5 (« exactly », Pem 02/12) -------------------------------------------------
create or replace function public.journal_accept_proposed_link(
  p_entry bigint, p_contact int default null, p_oeuvre int default null, p_concept uuid default null
) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_id bigint;
begin
  if (select auth.uid()) is null or not public.is_admin() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  if p_entry is null or num_nonnulls(p_contact, p_oeuvre, p_concept) <> 1 then
    return jsonb_build_object('refused', 'target');
  end if;
  -- As the rating door: never on a line still waiting for Pem's decision.
  if exists (select 1 from public.journal_entry e where e.id = p_entry and e.review is not null) then
    return jsonb_build_object('refused', 'entry_waiting');
  end if;
  update public.journal_entry_link l
     set validated_at = now(), rejected_at = null, rejected_by = null,
         rating = 5, rated_by = (select auth.uid()), rated_at = now()
   where l.entry_id = p_entry
     and l.validated_at is null
     and l.proposed_by in ('ai', 'team')
     and l.contact_id is not distinct from p_contact
     and l.oeuvre_id is not distinct from p_oeuvre
     and l.concept_id is not distinct from p_concept
  returning l.id into v_id;
  if v_id is null then
    return jsonb_build_object('refused', 'nothing');
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- decide_web_job (live body of journal_name_links.sql, 02/12): only the upsert's `do update` changes (rated 5).
CREATE OR REPLACE FUNCTION public.decide_web_job(p_id bigint, p_decision text, p_contact integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    if exists (select 1 from public.journal_entry e where e.id = v_entry and e.visibility <> 'team') then
      return jsonb_build_object('refused', 'private');
    end if;
    insert into public.journal_entry_link (entry_id, contact_id, relation, created_by, proposed_by, validated_at)
    values (v_entry, p_contact, 'about', (select auth.uid()), 'pem', now())
    on conflict (entry_id, contact_id) where contact_id is not null
    do update set validated_at = now(), rejected_at = null, rejected_by = null,
                  rating = 5, rated_by = (select auth.uid()), rated_at = now()
     where public.journal_entry_link.validated_at is null
       -- as the ✓: never on a line still waiting for Pem's decision (a team input's own suggestion is decided with it)
       and not exists (select 1 from public.journal_entry e where e.id = v_entry and e.review is not null);
    get diagnostics v_n = row_count;
  end if;
  update public.ai_job
     set decision = p_decision, decided_by = (select auth.uid()), decided_at = now()
   where id = p_id;
  return jsonb_build_object('ok', true, 'linked', v_n = 1);
end;
$function$;

-- 7. Ideas ↔ themes: the owner's own link weighs 5; a proposal is rated by the owner -----------------------------------
create or replace function public.idea_theme_link(p_concept uuid, p_theme integer, p_on boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  e record;
  v_n integer := 0;
  v_state text;
begin
  if p_on is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into e from public._idea_theme_ends(p_concept, p_theme);

  if e.owner and p_on then
    -- The owner's own link (G3: a link typed by hand weighs 5, Pem 02/12) — also over a refused (0) proposal, which
    -- never becomes a fact at 0.
    insert into public.tblrelations (source_uid, target_uid, relation_type, source_kind, made_by, state, created_by,
                                     strength, rated_by, rated_at)
    values (e.src, e.tgt, 'idea_theme', 'idea', case when public.is_admin() then 'pem' else 'team' end, 'fact', v_uid,
            5, v_uid, now())
    on conflict (source_uid, target_uid, relation_type)
      where source_uid is not null and target_uid is not null and relation_type is not null
      do update set state = 'fact', made_by = excluded.made_by, created_by = excluded.created_by,
                    strength = 5, rated_by = excluded.rated_by, rated_at = excluded.rated_at
      where public.tblrelations.state <> 'fact';
    get diagnostics v_n = row_count;
  elsif e.owner then
    -- Facts only: a refused proposal is kept (G4), and was never a link to remove.
    delete from public.tblrelations
     where source_uid = e.src and target_uid = e.tgt and relation_type = 'idea_theme' and source_kind = 'idea'
       and state = 'fact';
    get diagnostics v_n = row_count;
  elsif p_on then
    -- A proposal: nothing moves when the pair is already a fact, a proposal or a refusal.
    insert into public.tblrelations (source_uid, target_uid, relation_type, source_kind, made_by, state, created_by)
    values (e.src, e.tgt, 'idea_theme', 'idea', 'team', 'proposed', v_uid)
    on conflict (source_uid, target_uid, relation_type)
      where source_uid is not null and target_uid is not null and relation_type is not null
      do nothing;
    get diagnostics v_n = row_count;
  else
    delete from public.tblrelations
     where source_uid = e.src and target_uid = e.tgt and relation_type = 'idea_theme' and source_kind = 'idea'
       and state = 'proposed' and created_by = v_uid;
    get diagnostics v_n = row_count;
    if v_n = 0 and exists (select 1 from public.tblrelations
                            where source_uid = e.src and target_uid = e.tgt and relation_type = 'idea_theme'
                              and state = 'fact') then
      raise exception 'not_allowed' using errcode = '42501', detail = 'The idea''s owner removes a theme.';
    end if;
  end if;

  if v_n > 0 and e.owner then
    insert into public.concept_change (concept_id, what, from_value, to_value, changed_by)
    values (p_concept, 'theme', case when p_on then null else e.theme_name end, case when p_on then e.theme_name else null end, v_uid);
  end if;
  select r.state into v_state from public.tblrelations r
   where r.source_uid = e.src and r.target_uid = e.tgt and r.relation_type = 'idea_theme';
  return jsonb_build_object('changed', v_n > 0, 'state', v_state,
                            'theme', jsonb_build_object('id', p_theme, 'name', e.theme_name));
end;
$$;

-- The owner rates a waiting proposal: 0 = refused (kept, never shown again), 1–5 = a fact at that weight. The proposer
-- stays its maker (G2); the owner is who rated. A team owner's number is the weight (Pem 02/12). 1–5 writes the idea's
-- history line, as a link does. Answers {changed, state, rating, theme}; changed false when nothing was waiting.
create or replace function public.idea_theme_rate(p_concept uuid, p_theme integer, p_rating smallint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  e record;
  v_n integer;
  v_state text;
begin
  if p_rating is null or p_rating not between 0 and 5 then
    raise exception 'rating' using errcode = '22023', detail = 'A rating is 0 to 5.';
  end if;
  select * into e from public._idea_theme_ends(p_concept, p_theme);
  if not e.owner then
    raise exception 'not_allowed' using errcode = '42501', detail = 'The idea''s owner decides a proposal.';
  end if;
  update public.tblrelations
     set state = case when p_rating = 0 then 'refused' else 'fact' end,
         strength = p_rating, rated_by = v_uid, rated_at = now()
   where source_uid = e.src and target_uid = e.tgt and relation_type = 'idea_theme' and source_kind = 'idea'
     and state = 'proposed';
  get diagnostics v_n = row_count;
  if v_n > 0 and p_rating > 0 then
    insert into public.concept_change (concept_id, what, from_value, to_value, changed_by)
    values (p_concept, 'theme', null, e.theme_name, v_uid);
  end if;
  select r.state into v_state from public.tblrelations r
   where r.source_uid = e.src and r.target_uid = e.tgt and r.relation_type = 'idea_theme';
  return jsonb_build_object('changed', v_n > 0, 'state', v_state, 'rating', case when v_n > 0 then p_rating end,
                            'theme', jsonb_build_object('id', p_theme, 'name', e.theme_name));
end;
$$;
revoke all on function public.idea_theme_rate(uuid, integer, smallint) from public, anon;
grant execute on function public.idea_theme_rate(uuid, integer, smallint) to authenticated;

drop function if exists public.idea_theme_refuse(uuid, integer);

-- 8. Every Journal link's connection takes its weight (idempotent) -----------------------------------------------------
select public._graph_journal_link_upsert(l) from public.journal_entry_link l order by l.id;

commit;
