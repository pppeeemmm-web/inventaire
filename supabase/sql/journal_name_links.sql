-- NOTE (02/12): journal_accept_proposed_link and decide_web_job below are REPLACED by rating.sql (step 4: a pick rates 5).
-- Names in a Journal text become PROPOSED links (Kaizen #69; docs/archive/design/2026-11-30/NamesAsLinks.scope.md, agreed with
-- Pem 2026-12-01: « go » to the four proposals of its §3).
--
-- When a line — typed, a voice transcript, a scan put in the Journal — names a person (a card), a portrait of that
-- person (a work) or an idea already in the database, the PC proposes the link: an ordinary `journal_entry_link` row,
-- `proposed_by 'ai'`, `relation 'about'`, not validated — exactly what the ✦ already shows. Pem ticks or refuses it;
-- nothing is linked without him, nothing in the text changes (a link is a row, principle 13). A link already made,
-- accepted or refused is never proposed again (the unique indexes on journal_entry_link).
--
-- What matches (accent- and case-blind, whole words — no letter or digit on either side —, regex characters escaped):
--   a card    — its full name in either order (Prénom AND Nom both present), carried by ONE card; its institution,
--               ≥ 2 words or ≥ 8 characters and unique; or a civility written with its capital + its family name,
--               ≥ 5 letters and carried by ONE card (« Monsieur Traquandi » → Gérard Traquandi, card 21) — « one
--               card » is counted over every card, archived, private, Pem's and the team's included;
--   a work    — not deleted, its title carrying the family name of a card matched in the same line (a portrait:
--               « Traquandi Gérard », #2238); at most 3 a line;
--   an idea   — shown (`_concept_shown`: never a team member's waiting idea), its title ≥ 2 words or ≥ 8 characters,
--               with a word of ≥ 5 letters that is not a stop word, unique, found whole.
-- Never: Pem's or a team member's card (their names sign every letter), an archived card. Lines HELD for now (hidden,
-- private, pending / parked / refused, test-stamped) wait unread and are read once in the stream; a photo's text, a
-- team scan stand-in, a placeholder never take a proposal (read, none made).
-- At most 8 proposals a line. Books by name are a follow-up (no screen draws a book proposal yet).
--
-- Also here (the before-build review, A1 / A2 / A6):
--   merge_contacts keeps the better row when both cards are linked to one line (ticked > open > refused);
--   journal_accept_proposed_link — Pem's own pick of a link the PC proposed (or he refused) ticks that row;
--   decide_web_job — accepting a looked-up name ticks the proposal instead of doing nothing;
--   journal_correction_resuggest — a correction also sends the line back to the name pass;
--   the « Référence » sphere (artists Pem does not know personally; its card is made only when used, by « + Référence »);
--   queue_card_lookup — « + Personne » / « + Référence » also look the new card up (Kaizen #92 a, mode 'card').
--
-- Who runs it: the PC's embed worker (service role), first in its pass (it needs no Ollama). `p_dry` only counts.
-- Throwaway copy first (journal_name_links.test.sql); live only on Pem's OK in the lead's conversation.

alter table public.journal_entry add column if not exists ai_names_at timestamptz;
comment on column public.journal_entry.ai_names_at is
  'When the name pass (journal_propose_name_links) read this line; null = not yet (or its text was corrected since).';

-- ── Helpers (not exposed) ────────────────────────────────────────────────────────────────────────────────────────
create or replace function public._accent_fold(t text) returns text
language sql immutable parallel safe set search_path to '' as $$
  select translate(coalesce(t, ''),
    'ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïÑñÒÓÔÕÖØòóôõöøÙÚÛÜùúûüÝýÿ’‘',
    'AAAAAAaaaaaaCcEEEEeeeeIIIIiiiiNnOOOOOOooooooUUUUuuuuYyy''''')
$$;

create or replace function public._name_fold(t text) returns text
language sql immutable parallel safe set search_path to '' as $$
  select lower(regexp_replace(public._accent_fold(btrim(coalesce(t, ''))), '\s+', ' ', 'g'))
$$;

create or replace function public._re_escape(t text) returns text
language sql immutable parallel safe set search_path to '' as $$
  select regexp_replace(coalesce(t, ''), '([.^$*+?()\[\]{}|\\-])', '\\\1', 'g')
$$;

/** Which of two link rows on one line is worth keeping: ticked 2, open 1, refused 0. */
create or replace function public._link_rank(p_validated timestamptz, p_rejected timestamptz) returns int
language sql immutable parallel safe set search_path to '' as $$
  select case when p_validated is not null then 2 when p_rejected is null then 1 else 0 end
$$;

revoke all on function public._accent_fold(text), public._name_fold(text), public._re_escape(text),
  public._link_rank(timestamptz, timestamptz) from public, anon, authenticated;

-- ── The name pass ────────────────────────────────────────────────────────────────────────────────────────────────
-- p_limit: lines read this call (oldest first). p_dry: count only, write nothing. p_since / p_also: lines dated before
-- p_since are marked read without proposals, except the ids in p_also (Pem 2026-12-01: a count first, then « all
-- lines, or the last 30 days + 105 »).
-- A line HELD for now (hidden, private, waiting / parked / refused, test-stamped) is not selected and not marked: it is
-- read once it is in the stream (a team input Pem accepts later gets its proposals then). A line that will never take
-- a proposal (a photo's text, a team scan stand-in, a placeholder; before p_since) is marked read without any.
-- The cards' and ideas' patterns are built once per call; each line then only runs the regexes.
-- Returns { lines, proposed, contacts, works, ideas, dry, sample: [{ entry, kind, id }] (first 40) }.
create or replace function public.journal_propose_name_links(
  p_limit int default 200,
  p_dry boolean default false,
  p_since date default null,
  p_also bigint[] default '{}'
) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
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
$$;

revoke all on function public.journal_propose_name_links(int, boolean, date, bigint[]) from public, anon, authenticated;
grant execute on function public.journal_propose_name_links(int, boolean, date, bigint[]) to service_role;

-- ── Pem's own pick of a proposed (or refused) link ticks it (review A2) ─────────────────────────────────────────
-- A `#` / `@` pick, a correction's picks, a voice subject: the insert meets the unique index (the PC proposed it, or Pem
-- refused it) and wrote nothing. Pem's pick now ticks that row. Exactly one target. The truth: { ok, id } |
-- { refused: 'forbidden' | 'target' | 'entry_waiting' | 'nothing' } — 'nothing' = no such row, or it is already ticked.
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
  -- As the ✓ (decideJournalLink): never on a line still waiting for Pem's decision.
  if exists (select 1 from public.journal_entry e where e.id = p_entry and e.review is not null) then
    return jsonb_build_object('refused', 'entry_waiting');
  end if;
  update public.journal_entry_link l
     set validated_at = now(), rejected_at = null, rejected_by = null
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

revoke all on function public.journal_accept_proposed_link(bigint, int, int, uuid) from public, anon;
grant execute on function public.journal_accept_proposed_link(bigint, int, int, uuid) to authenticated;

-- ── Before replacing three live functions: they must still be the bodies this file was written against ──────────
-- (a side session may have changed one since; a stale body here would silently undo its change). Live 2026-12-01.
do $$
begin
  if md5(pg_get_functiondef('public.decide_web_job(bigint,text,integer)'::regprocedure)) <> '86a99ddae6ba15113688c6edfe24f438'
     or md5(pg_get_functiondef('public.journal_correction_resuggest()'::regprocedure)) <> 'b90615e0f5fe7f663ea461bbb3c729a7'
     or md5(pg_get_functiondef('public.merge_contacts(integer,integer)'::regprocedure)) <> 'a05df07df39b3184207c937a36cfda35' then
    raise exception 'journal_name_links: decide_web_job / journal_correction_resuggest / merge_contacts changed since 2026-12-01 — merge the change into this file first';
  end if;
end $$;

-- ── decide_web_job: accepting a looked-up name ticks a proposal of the same card on that line (review A2) ─────────
-- (live body of ai_job_web.sql / ai_job_web_privacy.sql, 2026-12-01; only the link insert changes: `do update` a row
-- the PC proposed or Pem refused, instead of `do nothing`.)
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
    do update set validated_at = now(), rejected_at = null, rejected_by = null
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

-- ── journal_correction_resuggest: a correction also sends the line back to the name pass (review A6) ──────────────
-- (live body, journal_step_b2.sql 296–306, with its photo-root exclusion; one line added.)
CREATE OR REPLACE FUNCTION public.journal_correction_resuggest()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if new.corrects_id is not null and new.hidden_at is null
     and not exists (select 1 from public.journal_entry r where r.id = new.corrects_id and r.photo_id is not null) then
    update public.journal_entry set ai_links_at = null where id = new.corrects_id and ai_links_at is not null;
    update public.journal_entry set ai_names_at = null where id = new.corrects_id and ai_names_at is not null;
    perform public.graph_mark_nodes_pending('journal_entry', new.corrects_id::text);
  end if;
  return new;
end;
$function$;

-- ── merge_contacts: on a line both cards are linked to, the better row stays (review A1) ──────────────────────────
-- (live body, 2026-12-01, md5 a05df07df39b3184207c937a36cfda35 before this change; only the Journal-links block changes.)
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

  delete from public."Contact" where "ContactID" = p_lose;

  return p_keep;
end;
$function$;

-- ── « + Personne » / « + Référence » also look the new card up (Kaizen #92 a; Pem « Both a and b », 2026-12-01) ───
-- The picker makes the card before the line is saved, so `queue_name_lookup` (a saved line holding « @name ») cannot
-- serve, and the site re-read needs a website. This door queues a `web` job in a third mode, `card`: the PC searches
-- the card's name with the words around it; its result never makes a card — Bureau IA offers « Ouvrir et vérifier »
-- on THIS card, as for a site re-read. One job per card. The truth: { ok, job_id, already } | { refused: 'forbidden' |
-- 'not_found' | 'archived' | 'has_site' | 'bad_name' | 'too_many' }.
create or replace function public.queue_card_lookup(p_contact int, p_context text default null)
returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_c record;
  v_name text;
  v_target text;
  v_id bigint;
begin
  if not public.is_team() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  select c."ContactID", c."Prénom", c."Nom", c."NomInstitution", c.is_private, c.archived_at into v_c
    from public."Contact" c where c."ContactID" = p_contact;
  -- A private card is « not found » for anyone but an admin (as save_contact, set_contact_spheres).
  if not found or (coalesce(v_c.is_private, false) and not public.is_admin()) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  if v_c.archived_at is not null then
    return jsonb_build_object('refused', 'archived');
  end if;
  if exists (select 1 from public.contact_websites w where w.contact_id = p_contact) then
    return jsonb_build_object('refused', 'has_site');
  end if;
  v_name := btrim(coalesce(nullif(btrim(concat_ws(' ', v_c."Prénom", v_c."Nom")), ''), v_c."NomInstitution", ''));
  if char_length(v_name) < 2 or char_length(v_name) > 80 then
    return jsonb_build_object('refused', 'bad_name');
  end if;
  v_target := 'card:' || p_contact;
  select id into v_id from public.ai_job
   where kind = 'web' and target_id = v_target and status <> 'failed'
   order by id desc limit 1;
  if v_id is not null then
    return jsonb_build_object('ok', true, 'job_id', v_id, 'already', true);
  end if;
  if (select count(*) from public.ai_job
       where kind = 'web' and status = 'waiting' and requested_by = (select auth.uid())) >= 50 then
    return jsonb_build_object('refused', 'too_many');
  end if;
  insert into public.ai_job (kind, target_id, payload, requested_by)
  values ('web', v_target,
          jsonb_build_object('mode', 'card', 'contact_id', p_contact, 'name', v_name,
                             'context', left(btrim(coalesce(p_context, '')), 300)),
          (select auth.uid()))
  on conflict (kind, coalesce(target_id, '')) where status in ('waiting', 'running') do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.ai_job where kind = 'web' and target_id = v_target and status in ('waiting', 'running') limit 1;
    return jsonb_build_object('ok', true, 'job_id', v_id, 'already', true);
  end if;
  return jsonb_build_object('ok', true, 'job_id', v_id, 'already', false);
end;
$$;

revoke all on function public.queue_card_lookup(int, text) from public, anon;
grant execute on function public.queue_card_lookup(int, text) to authenticated;

-- ── The « Référence » sphere (Pem: artists he does not know personally; the card is made only when used) ──────────
insert into public.contact_sphere (key, label_fr, label_en, position)
values ('reference', 'Référence', 'Reference', 150)
on conflict (key) do nothing;

notify pgrst, 'reload schema';
