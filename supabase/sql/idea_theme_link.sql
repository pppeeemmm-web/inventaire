-- NOTE (02/12): idea_theme_link and idea_theme_refuse below are REPLACED by rating.sql (step 4: idea_theme_rate, weight 5);
-- re-running this file would undo that — its own guards stop it on live.
-- idea_theme_link.sql — an idea links to a theme (scope sheet docs/design/inputs/IdeaThemeLink.scope.md).
--
-- An idea ↔ theme link is a connection: one row of tblrelations (G1), written directly by one door
-- (idea_theme_link), never by hand. No link table: the row carries who (made_by, created_by), when and its state, and
-- the node cascade cleans it when the idea or the theme goes.
--   source_uid = the idea's node (concept), target_uid = the theme's node, relation_type 'idea_theme',
--   source_kind 'idea', made_by 'pem' (admin) or 'team'; source_id / target_id stay empty.
-- Who decides (Pem 02/12): the idea's owner — Pem (admin), or the team member who wrote it — links and unlinks
-- (state 'fact'). Anyone else on the team proposes (state 'proposed', « as usual »): the owner accepts (fact) or
-- refuses (state 'refused', kept, never proposed again — G4) on the idea, Pem in his Fil. A proposer may withdraw.
-- Read rule: an idea row is readable only by whoever can read the idea (its own read rule, asked as the reader); the
-- theme end is the team's. Write rules: the team's hand writes refuse source_kind 'idea' (as 'journal').
-- Each change of a fact is a line of the idea's history (concept_change.what = 'theme'), shown on the idea and on the
-- Journal's day (Pem 02/12: yes). A proposal is no history line until accepted.
-- 5. (Pem 02/12: yes) The idea's history is read only by whoever can read the idea: it holds titles and texts
--    of ideas not yet shown to the team (an older hole, ideas_tree.sql), and now theme names.
--
-- The four tblrelations rules, the kind check and the history check are guarded by their live text (01/12); a
-- mismatch stops the file. Run as the owner (postgres), in one transaction. Then: npm run gen:types, npm run typecheck.

begin;

-- 0. Guards ---------------------------------------------------------------------------------------------------------
do $guard$
declare
  v_pol text;
begin
  select md5(string_agg(policyname || ':' || cmd || ':' || coalesce(qual, '') || ':' || coalesce(with_check, ''), '|' order by policyname))
    into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'tblrelations';
  -- Second run: the rules are already this file's (their select rule names graph_idea_edge_readable).
  if v_pol is distinct from 'd5dbbd4650948981b76532f58327072e'
     and not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tblrelations'
                      and cmd = 'SELECT' and qual like '%graph_idea_edge_readable%') then
    raise exception 'idea_theme_link guard: tblrelations rules are not the text this file was written against';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'tblrelations_source_kind_chk'
                  and pg_get_constraintdef(oid) in (
                    'CHECK (((source_kind IS NULL) OR (source_kind = ANY (ARRAY[''kit''::text, ''visit''::text, ''meeting''::text, ''call''::text, ''event''::text, ''enquiry''::text, ''said''::text, ''journal''::text]))))',
                    'CHECK (((source_kind IS NULL) OR (source_kind = ANY (ARRAY[''kit''::text, ''visit''::text, ''meeting''::text, ''call''::text, ''event''::text, ''enquiry''::text, ''said''::text, ''journal''::text, ''idea''::text]))))')) then
    raise exception 'idea_theme_link guard: tblrelations_source_kind_chk changed since 01/12';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'concept_change_what_ck'
                  and pg_get_constraintdef(oid) in (
                    'CHECK ((what = ANY (ARRAY[''planted''::text, ''stage''::text, ''title''::text, ''text''::text, ''parent''::text])))',
                    'CHECK ((what = ANY (ARRAY[''planted''::text, ''stage''::text, ''title''::text, ''text''::text, ''parent''::text, ''theme''::text])))')) then
    raise exception 'idea_theme_link guard: concept_change_what_ck changed since 01/12';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'concept_change') <> 1
     or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'concept_change'
                     and policyname = 'concept_change_select' and cmd = 'SELECT'
                     and (qual = 'is_team()' or qual like '%FROM concept c%')) then
    raise exception 'idea_theme_link guard: concept_change rules changed since 01/12';
  end if;
  -- No row may already use the new kind or type unless this file made it.
  if exists (select 1 from public.tblrelations
              where (relation_type = 'idea_theme') is distinct from (source_kind is not distinct from 'idea')) then
    raise exception 'idea_theme_link guard: a row already uses idea_theme or the kind idea';
  end if;
end
$guard$;

-- 1. The connection table: the kind 'idea' and the shape of its rows ------------------------------------------------
alter table public.tblrelations drop constraint if exists tblrelations_source_kind_chk;
alter table public.tblrelations add constraint tblrelations_source_kind_chk
  check (source_kind is null or source_kind in ('kit', 'visit', 'meeting', 'call', 'event', 'enquiry', 'said', 'journal', 'idea'));
-- source_kind 'idea' ⇔ relation_type 'idea_theme': a hand-made row cannot dress as one (the write rules refuse 'idea').
alter table public.tblrelations drop constraint if exists tblrelations_idea_row_chk;
alter table public.tblrelations add constraint tblrelations_idea_row_chk
  check ((source_kind is not distinct from 'idea') = (relation_type is not distinct from 'idea_theme')
         and (source_kind is distinct from 'idea'
              or (source_uid is not null and target_uid is not null and source_id is null and target_id is null
                  and made_by is not null)));

-- 2. The idea's history knows a theme line ----------------------------------------------------------------------------
alter table public.concept_change drop constraint if exists concept_change_what_ck;
alter table public.concept_change add constraint concept_change_what_ck
  check (what in ('planted', 'stage', 'title', 'text', 'parent', 'theme'));

-- 3. Read rule ----------------------------------------------------------------------------------------------------------
-- Asked as the reader (invoker): the idea's own read rule decides (team; admin, its author, or shown to the team).
create or replace function public.graph_idea_edge_readable(p_source uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
      from public.nodes n
      join public.concept c on c.id::text = n.source_pk
     where n.node_id = p_source and n.node_type = 'concept'
  )
$$;

drop policy if exists "tblrelations: select" on public.tblrelations;
create policy "tblrelations: select" on public.tblrelations for select
  using (is_team() and case when source_kind = 'journal' then public.graph_journal_edge_readable(source_ref)
                            when source_kind = 'idea' then public.graph_idea_edge_readable(source_uid)
                            else true end);
drop policy if exists "tblrelations: team insert" on public.tblrelations;
create policy "tblrelations: team insert" on public.tblrelations for insert
  with check (is_team() and source_kind is distinct from 'journal' and source_kind is distinct from 'idea');
drop policy if exists "tblrelations: team update" on public.tblrelations;
create policy "tblrelations: team update" on public.tblrelations for update
  using (is_team() and source_kind is distinct from 'journal' and source_kind is distinct from 'idea')
  with check (is_team() and source_kind is distinct from 'journal' and source_kind is distinct from 'idea');
drop policy if exists "tblrelations: team delete" on public.tblrelations;
create policy "tblrelations: team delete" on public.tblrelations for delete
  using (is_team() and source_kind is distinct from 'journal' and source_kind is distinct from 'idea');

do $check$ begin
  if (select count(*) from pg_policies where schemaname = 'public' and tablename = 'tblrelations') <> 4
     or not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tblrelations'
                     and cmd = 'SELECT' and qual like '%graph_journal_edge_readable%' and qual like '%graph_idea_edge_readable%') then
    raise exception 'idea_theme_link: tblrelations rules are not the four expected';
  end if;
end $check$;

-- 4. The doors -----------------------------------------------------------------------------------------------------------
-- The idea as the caller may see it (concept_select), and whether the caller owns it. Refuses: not signed in / not team
-- (not_allowed), an idea the caller cannot read or a theme that does not exist (not_found), a Laboratoire idea — its own
-- role or its parent's, as concept_lab_guard — for a non-admin (lab_admin_only).
create or replace function public._idea_theme_ends(p_concept uuid, p_theme integer,
  out owner boolean, out theme_name text, out src uuid, out tgt uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean;
  v_author uuid;
  v_lab boolean;
begin
  if v_uid is null or not public.is_team() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_concept is null or p_theme is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_admin := public.is_admin();
  select c.created_by,
         c.lab_role is not null
         or exists (select 1 from public.concept p where p.id = c.parent_id and p.lab_role is not null)
    into v_author, v_lab
    from public.concept c
   where c.id = p_concept
     and (v_admin or c.created_by = v_uid or public._concept_shown(c.id));
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_lab and not v_admin then
    raise exception 'lab_admin_only' using errcode = '42501', detail = 'Only an admin writes in the Laboratoire.';
  end if;
  select t.name into theme_name from public.theme t where t.id = p_theme;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- An idea with no author is an old one: Pem's. Never NULL (a NULL would pass `if not owner`).
  owner := v_admin or coalesce(v_author = v_uid, false);
  src := public.graph_register_node('concept', p_concept::text);
  tgt := public.graph_register_node('theme', p_theme::text);
end;
$$;

-- Links (p_on true) or unlinks (false). The owner writes the fact (a proposal on the pair becomes the fact, made by the
-- owner, G2); anyone else proposes, or withdraws their own proposal. Answers {changed, state, theme}: changed false when
-- nothing moved — never « ok » for nothing (principle 3); state = the pair's state for this caller after the call
-- ('fact', 'proposed', 'refused' or null).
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
    insert into public.tblrelations (source_uid, target_uid, relation_type, source_kind, made_by, state, created_by)
    values (e.src, e.tgt, 'idea_theme', 'idea', case when public.is_admin() then 'pem' else 'team' end, 'fact', v_uid)
    on conflict (source_uid, target_uid, relation_type)
      where source_uid is not null and target_uid is not null and relation_type is not null
      do update set state = 'fact', made_by = excluded.made_by, created_by = excluded.created_by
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

-- The owner refuses a waiting proposal: kept as 'refused' (never shown, never proposed again). Others: not_allowed.
create or replace function public.idea_theme_refuse(p_concept uuid, p_theme integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e record;
  v_n integer;
begin
  select * into e from public._idea_theme_ends(p_concept, p_theme);
  if not e.owner then
    raise exception 'not_allowed' using errcode = '42501', detail = 'The idea''s owner decides a proposal.';
  end if;
  update public.tblrelations set state = 'refused'
   where source_uid = e.src and target_uid = e.tgt and relation_type = 'idea_theme' and source_kind = 'idea'
     and state = 'proposed';
  get diagnostics v_n = row_count;
  return jsonb_build_object('changed', v_n > 0, 'state', case when v_n > 0 then 'refused' end,
                            'theme', jsonb_build_object('id', p_theme, 'name', e.theme_name));
end;
$$;

-- 5. The idea's history: read by whoever can read the idea (its own read rule, asked as the reader) -------------------
drop policy if exists concept_change_select on public.concept_change;
create policy concept_change_select on public.concept_change for select to authenticated
  using (is_team() and exists (select 1 from public.concept c where c.id = concept_change.concept_id));

-- 6. Grants: the door is the team's; the read check is called by the read rule, as the reader (principle 4).
revoke all on function public.idea_theme_link(uuid, integer, boolean) from public, anon;
grant execute on function public.idea_theme_link(uuid, integer, boolean) to authenticated;
revoke all on function public.idea_theme_refuse(uuid, integer) from public, anon;
grant execute on function public.idea_theme_refuse(uuid, integer) to authenticated;
revoke all on function public._idea_theme_ends(uuid, integer) from public, anon, authenticated;
revoke all on function public.graph_idea_edge_readable(uuid) from public, anon;
grant execute on function public.graph_idea_edge_readable(uuid) to authenticated;

commit;
