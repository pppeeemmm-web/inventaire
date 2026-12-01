-- Test for journal_name_links.sql — the throwaway Docker copy only (it holds the live schema), NEVER live.
-- Run from the repository root, in one transaction that rolls back (the copy keeps its state):
--   (echo 'begin;'; cat supabase/sql/journal_name_links.sql supabase/sql/journal_name_links.test.sql; echo 'rollback;') -- (The file's guard checks the live bodies of decide_web_job / journal_correction_resuggest / merge_contacts; a copy
-- rebuilt before a change to one of them first takes live's body in the same transaction.)
--     | MSYS_NO_PATHCONV=1 docker exec -i supabase_db_stress psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
-- Prints « journal_name_links: all pass » or stops at the first failed check.

create temp table t_ids (k text primary key, v text);
grant select on t_ids to authenticated, anon;

-- ── Fixtures ─────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare
  c int;
  e bigint;
  idea uuid;
  doc uuid;
begin
  -- Cards: the letter's person, a family name on two cards, a card with a Nom only, an institution with regex
  -- characters, an archived card whose name is unique, Pem's own card (is_admin) given a unique family name.
  insert into public."Contact" ("Prénom", "Nom") values ('Gérald', 'Zquandiz') returning "ContactID" into c;
  insert into t_ids values ('c_zq', c);
  insert into public."Contact" ("Prénom", "Nom") values ('Ann', 'Doublonz'), ('Bob', 'Doublonz');
  -- A full name on two cards (a duplicate before a merge) and a full name on one card, written Nom first in the letter.
  insert into public."Contact" ("Prénom", "Nom") values ('Paul', 'Jumeauz'), ('Paul', 'Jumeauz');
  insert into public."Contact" ("Prénom", "Nom") values ('Lise', 'Fullnamez') returning "ContactID" into c;
  insert into t_ids values ('c_full', c);
  insert into public."Contact" ("Prénom", "Nom") values (null, 'Solonomz') returning "ContactID" into c;
  insert into t_ids values ('c_solo', c);
  insert into public."Contact" ("NomInstitution") values ('Galerie (Zarpa) & Co.') returning "ContactID" into c;
  insert into t_ids values ('c_inst', c);
  -- A private card whose name is unique and written in the letter: never proposed.
  insert into public."Contact" ("Prénom", "Nom", is_private) values ('Marc', 'Privatez', true) returning "ContactID" into c;
  insert into t_ids values ('c_priv', c);
  insert into public."Contact" ("Prénom", "Nom", archived_at) values ('Arch', 'Archivez', now()) returning "ContactID" into c;
  insert into t_ids values ('c_arch', c);
  update public."Contact" set "Nom" = 'Pemuniquez' where "ContactID" = (select min("ContactID") from public."Contact" where is_admin);

  -- Works (renamed inside this rolled-back transaction): the portrait, and a deleted one with the same name.
  update public."Oeuvres" set "Titre" = 'Zquandiz Gérald', deleted_at = null where "OeuvreID" = (select min("OeuvreID") from public."Oeuvres");
  insert into t_ids select 'w_portrait', min("OeuvreID")::text from public."Oeuvres";
  update public."Oeuvres" set "Titre" = 'Zquandiz effacé', deleted_at = now()
   where "OeuvreID" = (select min("OeuvreID") from public."Oeuvres" where "OeuvreID" > (select min("OeuvreID") from public."Oeuvres"));
  insert into t_ids select 'w_deleted', "OeuvreID"::text from public."Oeuvres" where "Titre" = 'Zquandiz effacé';

  -- Ideas: one shown (no author = Pem's), one a team member's waiting idea (not shown), one too short.
  insert into public.concept (titre) values ('Réfraction des pigments') returning id into idea;
  insert into t_ids values ('i_shown', idea);
  insert into public.concept (titre, created_by)
    values ('Lumière cachée zz', (select auth_user_id from public."Contact" where auth_user_id is not null and not coalesce(is_admin, false) limit 1))
    returning id into idea;
  insert into t_ids values ('i_waiting', idea);
  insert into public.concept (titre) values ('La mer') returning id into idea;
  insert into t_ids values ('i_short', idea);

  -- Lines. Everything read before is set read, so the pass meets only these.
  update public.journal_entry set ai_names_at = now() where ai_names_at is null;
  insert into public.journal_entry (kind, body) values ('note',
    E'# Lettre à Monsieur Zquandiz\n\nMonsieur Zquandiz,\nJ''espère que le petit portrait… La Réfraction des pigments, la mer. '
    || 'Vu chez Galerie (Zarpa) & Co. ; Monsieur Doublonz ; Solonomz ; Monsieur Archivez ; Monsieur Pemuniquez ; Lumière cachée zz ; '
    || 'Paul Jumeauz ; Fullnamez Lise ; Monsieur Privatez ; Marc Privatez ; monsieur Zquandizz.')
    returning id into e;
  insert into t_ids values ('e_letter', e);
  -- Lines that take no proposal, each naming « Monsieur Zquandiz ».
  insert into public.journal_entry (kind, body, hidden_at) values ('note', 'Monsieur Zquandiz caché', now()) returning id into e;
  insert into t_ids values ('e_hidden', e);
  insert into public.journal_entry (kind, body, review) values ('note', 'Monsieur Zquandiz en suspens', 'parked') returning id into e;
  insert into t_ids values ('e_parked', e);
  insert into public.journal_entry (kind, body) values ('note', '(rien entendu)') returning id into e;
  insert into t_ids values ('e_placeholder', e);
  insert into public.journal_entry (kind, body) values ('note', 'Monsieur Zquandiz, essai') returning id into e;
  insert into public.journal_entry_label (entry_id, label, created_by) values (e, 'test', (select auth_user_id from public."Contact" where is_admin and auth_user_id is not null limit 1));
  insert into t_ids values ('e_test', e);
  insert into public.document (name, kind) values ('t stand-in', 'scan') returning id into doc;
  insert into public.journal_entry (kind, body, document_id, provenance) values ('note', 'Monsieur Zquandiz scanné par l''équipe', doc, 'typed') returning id into e;
  insert into t_ids values ('e_standin', e);
  insert into public.journal_entry (kind, body, visibility) values ('note', 'Monsieur Zquandiz en privé', 'private') returning id into e;
  insert into t_ids values ('e_private', e);
end $$;

-- ── 1. A dry run writes nothing and counts the letter's proposals ──────────────────────────────────────────────
do $$
declare
  r jsonb := public.journal_propose_name_links(1000, true);
  e bigint := (select v::bigint from t_ids where k = 'e_letter');
begin
  -- The letter, the placeholder and the stand-in are read; the hidden / parked / test / private lines are held.
  if (r->>'lines')::int <> 3 then raise exception 'FAIL 1: dry run read % lines, not 3', r->>'lines'; end if;
  if (r->>'contacts')::int <> 3 or (r->>'works')::int <> 1 or (r->>'ideas')::int <> 1 then
    raise exception 'FAIL 1: dry counts %', r;
  end if;
  if exists (select 1 from public.journal_entry_link where entry_id = e) then raise exception 'FAIL 1: the dry run wrote links'; end if;
  if exists (select 1 from public.journal_entry where id = e and ai_names_at is not null) then raise exception 'FAIL 1: the dry run marked a line'; end if;
end $$;

-- ── 2. The pass: the letter gets exactly the person, the institution, the portrait and the shown idea ──────────
do $$
declare
  r jsonb := public.journal_propose_name_links(1000);
  e bigint := (select v::bigint from t_ids where k = 'e_letter');
  got text;
  want text;
begin
  select string_agg(x, ',' order by x) into got from (select coalesce('c' || contact_id, 'w' || oeuvre_id, 'i' || concept_id) x
    from public.journal_entry_link where entry_id = e and proposed_by = 'ai' and validated_at is null and relation = 'about') t;
  select string_agg(x, ',' order by x) into want from (values
    ('c' || (select v from t_ids where k = 'c_zq')), ('c' || (select v from t_ids where k = 'c_inst')), ('c' || (select v from t_ids where k = 'c_full')),
    ('w' || (select v from t_ids where k = 'w_portrait')), ('i' || (select v from t_ids where k = 'i_shown'))) t(x);
  if got is distinct from want then raise exception 'FAIL 2: proposed % — wanted %', got, want; end if;
  -- Read and marked: the letter, the placeholder, the stand-in. Held and unread: hidden, parked, test, private.
  if exists (select 1 from public.journal_entry je join t_ids t on t.v::bigint = je.id
              where t.k in ('e_letter', 'e_placeholder', 'e_standin') and je.ai_names_at is null) then
    raise exception 'FAIL 2: a line the pass reads was left unmarked';
  end if;
  if exists (select 1 from public.journal_entry je join t_ids t on t.v::bigint = je.id
              where t.k in ('e_hidden', 'e_parked', 'e_test', 'e_private') and je.ai_names_at is not null) then
    raise exception 'FAIL 2: a held line was marked read (it would never be read once in the stream)';
  end if;
  -- None of the lines that take no proposal got one.
  if exists (select 1 from public.journal_entry_link l join t_ids t on t.k like 'e_%' and t.k <> 'e_letter' and l.entry_id = t.v::bigint) then
    raise exception 'FAIL 2: a hidden / parked / placeholder / test / stand-in / private line got a proposal';
  end if;
end $$;

-- ── 3. A second run is a no-op; a refused proposal is never proposed again, even after a correction ───────────
do $$
declare
  e bigint := (select v::bigint from t_ids where k = 'e_letter');
  n int;
  r jsonb;
begin
  r := public.journal_propose_name_links(1000);
  if (r->>'lines')::int <> 0 then raise exception 'FAIL 3: a second run read % lines', r->>'lines'; end if;
  update public.journal_entry_link set rejected_at = now()
   where entry_id = e and contact_id = (select v::int from t_ids where k = 'c_zq');
  -- A correction sends the line back to the pass (journal_correction_resuggest).
  insert into public.journal_entry (kind, body, corrects_id) select 'note', body || ' (corrigé)', id from public.journal_entry where id = e;
  if exists (select 1 from public.journal_entry where id = e and ai_names_at is not null) then
    raise exception 'FAIL 3: a correction did not send the line back to the name pass';
  end if;
  r := public.journal_propose_name_links(1000);
  select count(*) into n from public.journal_entry_link where entry_id = e and contact_id = (select v::int from t_ids where k = 'c_zq');
  if n <> 1 then raise exception 'FAIL 3: % rows for the refused card', n; end if;
  if exists (select 1 from public.journal_entry_link where entry_id = e and contact_id = (select v::int from t_ids where k = 'c_zq') and rejected_at is null) then
    raise exception 'FAIL 3: the refused proposal came back';
  end if;
end $$;

-- ── 3b. A held line, once in the stream, is read; a line before p_since gets none but is read ────────────────────
do $$
declare
  e bigint := (select v::bigint from t_ids where k = 'e_parked');
  old bigint;
  r jsonb;
begin
  update public.journal_entry set review = null where id = e;   -- Pem accepts / unparks it
  insert into public.journal_entry (kind, body, event_on) values ('note', 'Monsieur Zquandiz, autrefois', date '2020-01-02') returning id into old;
  r := public.journal_propose_name_links(1000, false, current_date - 30);
  if (r->>'lines')::int <> 2 then raise exception 'FAIL 3b: read % lines, not 2 (the unparked one and the old one)', r->>'lines'; end if;
  if not exists (select 1 from public.journal_entry_link where entry_id = e and contact_id = (select v::int from t_ids where k = 'c_zq') and proposed_by = 'ai') then
    raise exception 'FAIL 3b: the line, once unparked, got no proposal';
  end if;
  if exists (select 1 from public.journal_entry_link where entry_id = old) then raise exception 'FAIL 3b: a line before p_since got a proposal'; end if;
  if exists (select 1 from public.journal_entry where id = old and ai_names_at is null) then raise exception 'FAIL 3b: the old line was not marked read'; end if;
end $$;

-- ── 4. Doors: the pass is not callable by a signed-in user; Pem's own pick ticks a refused proposal ─────────────
select set_config('request.jwt.claims',
  json_build_object('sub', (select auth_user_id from public."Contact" where is_admin and auth_user_id is not null limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  refused boolean := false;
  r jsonb;
  e bigint := (select v::bigint from t_ids where k = 'e_letter');
  c int := (select v::int from t_ids where k = 'c_zq');
begin
  begin
    perform public.journal_propose_name_links(1, true);
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'FAIL 4: the name pass ran as a signed-in user'; end if;
  r := public.journal_accept_proposed_link(e, c);
  if not (r ? 'ok') then raise exception 'FAIL 4: Pem''s pick did not tick the refused proposal: %', r; end if;
  r := public.journal_accept_proposed_link(e, c);
  if r->>'refused' is distinct from 'nothing' then raise exception 'FAIL 4: a second tick said %', r; end if;
  r := public.journal_accept_proposed_link(e, c, 1);
  if r->>'refused' is distinct from 'target' then raise exception 'FAIL 4: two targets said %', r; end if;
end $$;
reset role;
select set_config('request.jwt.claims',
  json_build_object('sub', (select auth_user_id from public."Contact" where auth_user_id is not null and not coalesce(is_admin, false) limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
begin
  if public.journal_accept_proposed_link((select v::bigint from t_ids where k = 'e_letter'), (select v::int from t_ids where k = 'c_inst'))->>'refused'
     is distinct from 'forbidden' then
    raise exception 'FAIL 4: a team member ticked a proposal';
  end if;
end $$;
reset role;

-- ── 5. Merging cards keeps the better row: a ticked link on the lost card survives a refused proposal on the kept ──
do $$
declare
  e bigint := (select v::bigint from t_ids where k = 'e_letter');
  keep int;
  lose int := (select v::int from t_ids where k = 'c_zq');   -- ticked on the letter (4)
  r jsonb;
begin
  insert into public."Contact" ("Prénom", "Nom") values ('Gérald', 'Zquandiz-bis') returning "ContactID" into keep;
  -- The PC's refused proposal on the kept card (no signed-in user: the submit trigger keeps it as the PC wrote it).
  perform set_config('request.jwt.claims', '', true);
  insert into public.journal_entry_link (entry_id, contact_id, relation, proposed_by, rejected_at) values (e, keep, 'about', 'ai', now());
  if not exists (select 1 from public.journal_entry_link where entry_id = e and contact_id = keep and proposed_by = 'ai' and rejected_at is not null) then
    raise exception 'FAIL 5: the fixture is not a refused proposal';
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from public."Contact" where is_admin and auth_user_id is not null limit 1), 'role', 'authenticated')::text, true);
  r := to_jsonb(public.merge_contacts(keep, lose));
  if not exists (select 1 from public.journal_entry_link where entry_id = e and contact_id = keep and validated_at is not null) then
    raise exception 'FAIL 5: the ticked link was lost in the merge (%)', r;
  end if;
  if (select count(*) from public.journal_entry_link where entry_id = e and contact_id = keep) <> 1 then
    raise exception 'FAIL 5: two rows for one card on one line after the merge';
  end if;
end $$;

-- ── 6. Accepting a looked-up name ticks the proposal of the same card (decide_web_job) ───────────────────────────
do $$
declare
  e bigint := (select v::bigint from t_ids where k = 'e_letter');
  c int := (select v::int from t_ids where k = 'c_inst');
  j bigint;
  r jsonb;
begin
  insert into public.ai_job (kind, target_id, status, payload)
    values ('web', 'name:t', 'done', jsonb_build_object('mode', 'name', 'entry_id', e, 'name', 'Galerie Zarpa')) returning id into j;
  perform set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from public."Contact" where is_admin and auth_user_id is not null limit 1), 'role', 'authenticated')::text, true);
  r := public.decide_web_job(j, 'accepted', c);
  if not coalesce((r->>'linked')::boolean, false) then raise exception 'FAIL 6: decide_web_job said %', r; end if;
  if not exists (select 1 from public.journal_entry_link where entry_id = e and contact_id = c and validated_at is not null) then
    raise exception 'FAIL 6: the proposal was not ticked';
  end if;
end $$;

-- ── 7. The « Référence » sphere exists ─────────────────────────────────────────────────────────────────────────────
do $$
begin
  if not exists (select 1 from public.contact_sphere where key = 'reference' and label_fr = 'Référence') then
    raise exception 'FAIL 7: no « Référence » sphere';
  end if;
end $$;

-- ── 8. queue_card_lookup (#92 a): a team member queues one `card` job per card; refusals tell the truth ──────────────
select set_config('request.jwt.claims',
  json_build_object('sub', (select auth_user_id from public."Contact" where auth_user_id is not null and not coalesce(is_admin, false) limit 1), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  r jsonb;
  c int := (select v::int from t_ids where k = 'c_solo');
begin
  r := public.queue_card_lookup(c, 'vu chez @Solonomz');
  if not (r ? 'ok') or (r->>'already')::boolean then raise exception 'FAIL 8: first queue said %', r; end if;
  r := public.queue_card_lookup(c, 'encore');
  if not coalesce((r->>'already')::boolean, false) then raise exception 'FAIL 8: a second queue said %', r; end if;
  if public.queue_card_lookup((select v::int from t_ids where k = 'c_arch'))->>'refused' is distinct from 'archived' then
    raise exception 'FAIL 8: an archived card was queued';
  end if;
  if public.queue_card_lookup(-1)->>'refused' is distinct from 'not_found' then raise exception 'FAIL 8: a missing card'; end if;
end $$;
reset role;
do $$
declare
  j record;
  c int := (select v::int from t_ids where k = 'c_solo');
  site int := (select v::int from t_ids where k = 'c_full');
  priv int := (select v::int from t_ids where k = 'c_inst');
begin
  select payload, target_id, status into j from public.ai_job where kind = 'web' and target_id = 'card:' || c;
  if j.payload->>'mode' is distinct from 'card' or (j.payload->>'contact_id')::int <> c or j.payload->>'name' <> 'Solonomz'
     or j.status <> 'waiting' then
    raise exception 'FAIL 8: the job is %', to_jsonb(j);
  end if;
  insert into public.contact_websites (contact_id, url) values (site, 'https://example.test');
  update public."Contact" set is_private = true where "ContactID" = priv;
end $$;
set local role authenticated;
do $$
begin
  if public.queue_card_lookup((select v::int from t_ids where k = 'c_full'))->>'refused' is distinct from 'has_site' then
    raise exception 'FAIL 8: a card with a website was queued';
  end if;
  if public.queue_card_lookup((select v::int from t_ids where k = 'c_inst'))->>'refused' is distinct from 'not_found' then
    raise exception 'FAIL 8: a team member queued a private card';
  end if;
end $$;
reset role;
set local role anon;
do $$
declare
  refused boolean := false;
begin
  begin
    perform public.queue_card_lookup(1);
  exception when insufficient_privilege then refused := true;
  end;
  if not refused then raise exception 'FAIL 8: anon reached queue_card_lookup'; end if;
end $$;
reset role;

select 'journal_name_links: all pass';
