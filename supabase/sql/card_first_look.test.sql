-- Test for card_first_look.sql — the throwaway Docker copy only, NEVER live.
-- Run from the repository root, in one transaction that rolls back (the copy keeps its state), as supabase_admin:
--   (echo 'begin;'; tr -d '\r' < supabase/sql/card_first_look.sql | sed '/^begin;$/d;/^commit;$/d'; tr -d '\r' < supabase/sql/card_first_look.test.sql; echo 'rollback;') \
--     | MSYS_NO_PATHCONV=1 docker exec -i supabase_db_stress psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -qtA
-- Cases = the scope sheet's SQL lines (docs/design/people/FirstLook.scope.md). Prints « card_first_look: all pass ».

create temp table t_ids (k text primary key, v text);
grant select, insert on t_ids to authenticated, anon;
create or replace function pg_temp.who(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select v from t_ids where k = 'u_' || p), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p text) returns text language sql as $$ select v from t_ids where k = p $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL %', what; end if;
end $$;
-- The door's answer as text: « ok » or « refused <why> » or the error.
create or replace function pg_temp.take(p_job text, p_key text, p_take boolean) returns text language plpgsql as $$
declare j jsonb;
begin
  j := public.card_look_take(p_job::bigint, p_key, p_take);
  return case when j->>'ok' = 'true' then 'ok' else 'refused ' || (j->>'refused') end;
exception when others then
  return 'ERR ' || sqlerrm;
end $$;
grant execute on function pg_temp.who(text), pg_temp.id(text), pg_temp.check(boolean, text), pg_temp.take(text, text, boolean)
  to authenticated, anon;

-- ── Fixtures (as the owner) ──────────────────────────────────────────────────────────────────────────────────────
do $$
declare c int; i int; j bigint;
  props jsonb := jsonb_build_array(
    jsonb_build_object('key', 'name', 'value', jsonb_build_object('prenom', 'James', 'nom', 'Turrell'), 'was', 'JamesTurrell', 'source', 'https://www.wikidata.org/wiki/Q1screen'),
    jsonb_build_object('key', 'born', 'value', jsonb_build_object('date', '1943-05-06', 'precision', 'day', 'circa', false), 'source', 'https://www.wikidata.org/wiki/Q1'),
    jsonb_build_object('key', 'died', 'value', jsonb_build_object('date', '1900-01-01', 'precision', 'year', 'circa', false), 'source', 'https://www.wikidata.org/wiki/Q1'),
    jsonb_build_object('key', 'summary', 'value', 'Artiste américain, lumière et espace.', 'source', 'https://www.wikidata.org/wiki/Q1'),
    jsonb_build_object('key', 'website:1', 'value', 'https://jamesturrell.com', 'source', 'https://www.wikidata.org/wiki/Q1'),
    jsonb_build_object('key', 'email:1', 'value', 'Studio@Example.org', 'source', 'https://example.org'),
    jsonb_build_object('key', 'phone:1', 'value', '+1 555 010 2030', 'source', 'https://example.org'),
    jsonb_build_object('key', 'other_name:1', 'value', 'James Archie Turrell', 'source', 'https://www.wikidata.org/wiki/Q1'));
begin
  insert into t_ids select 'u_pem', auth_user_id::text from public."Contact" where is_admin and auth_user_id is not null limit 1;
  insert into t_ids select 'u_team', auth_user_id::text from public."Contact"
   where coalesce(is_team_member, false) and not coalesce(is_admin, false) and auth_user_id is not null limit 1;
  insert into public."Contact" ("Nom", "Notes") values ('JamesTurrell', 'Vu chez Almine Rech.') returning "ContactID" into c;
  insert into t_ids values ('c', c::text);
  insert into public."Contact" ("NomInstitution") values ('Galerie Test') returning "ContactID" into i;
  insert into t_ids values ('c_inst', i::text);
  insert into public.ai_job (kind, target_id, payload, status, result)
  values ('web', 'card:' || c, jsonb_build_object('mode', 'card', 'contact_id', c, 'name', 'JamesTurrell'), 'done',
          jsonb_build_object('proposals', props)) returning id into j;
  insert into t_ids values ('j', j::text);
  insert into public.ai_job (kind, target_id, payload, status, result)
  values ('web', 'card:' || i, jsonb_build_object('mode', 'card', 'contact_id', i, 'name', 'Galerie Test'), 'done',
          jsonb_build_object('proposals', jsonb_build_array(props->0))) returning id into j;
  insert into t_ids values ('j_inst', j::text);
end $$;

-- ── 1. Only Pem answers; the column is the door's only ─────────────────────────────────────────────────────────────
select pg_temp.check(pg_temp.id('u_team') is not null and pg_temp.id('u_pem') is not null, '0 the copy has an admin and a team member');
set local role authenticated;
select pg_temp.who('team');
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'born', true) = 'refused admin_only', '1a team member cannot answer');
select pg_temp.check((select count(*) from public.ai_job where kind = 'web') = 0, '1b team member reads no web job (result, decisions)');
select pg_temp.who('pem');
do $$ begin
  update public.ai_job set decisions = '{"x":1}' where id = (select v from t_ids where k = 'j')::bigint;
  raise exception 'FAIL 1c a direct update of decisions went through';
exception when insufficient_privilege then null; end $$;
do $$ begin
  insert into public.ai_job (kind, target_id, payload, decisions) values ('embed', 'x', '{}', '{"x":1}');
  raise exception 'FAIL 1d an insert carrying decisions went through';
exception when insufficient_privilege then null; end $$;

-- ── 2. ✓ name: Prénom / Nom set, the typed form kept in Autres noms, once ─────────────────────────────────────────
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'name', true) = 'ok', '2a name taken');
reset role;
select pg_temp.check((select "Prénom" = 'James' and "Nom" = 'Turrell' and other_names = array['JamesTurrell']
  from public."Contact" where "ContactID" = pg_temp.id('c')::int), '2b name written, typed form in other_names');
set local role authenticated;
select pg_temp.who('pem');
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'name', true) = 'refused unchanged', '2c same answer twice = unchanged');
select pg_temp.check(pg_temp.take(pg_temp.id('j_inst'), 'name', true) = 'refused institution', '2d institution card refuses a name');

-- ── 3. Dates: a good one written, a bad one refused with nothing written ─────────────────────────────────────────
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'born', true) = 'ok', '3a born taken');
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'died', true) = 'refused date', '3b died before born refused');
reset role;
select pg_temp.check((select born_on = date '1943-05-06' and born_precision = 'day' and died_on is null
  from public."Contact" where "ContactID" = pg_temp.id('c')::int), '3c born written, died not');
set local role authenticated;
select pg_temp.who('pem');

-- 3d–f: a missing date, an impossible day, a circa that is not true / false — refused, nothing written.
reset role;
update public.ai_job set result = jsonb_set(result, '{proposals}', result->'proposals' || jsonb_build_array(
    jsonb_build_object('key', 'died:2', 'value', jsonb_build_object('precision', 'year'), 'source', 'https://example.org'),
    jsonb_build_object('key', 'died:3', 'value', jsonb_build_object('date', '2023-02-30', 'precision', 'day'), 'source', 'https://example.org'),
    jsonb_build_object('key', 'died:4', 'value', jsonb_build_object('date', '2001-01-01', 'precision', 'year', 'circa', 'oui'), 'source', 'https://example.org')))
 where id = pg_temp.id('j')::bigint;
set local role authenticated;
select pg_temp.who('pem');
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'died:2', true) = 'refused value', '3d missing date refused');
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'died:3', true) = 'refused date', '3e impossible day refused');
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'died:4', true) = 'refused value', '3f circa not a boolean refused');
reset role;
select pg_temp.check((select died_on is null from public."Contact" where "ContactID" = pg_temp.id('c')::int), '3g still no death date');
set local role authenticated;
select pg_temp.who('pem');

-- ── 4. Summary under the notes, never twice ────────────────────────────────────────────────────────────────────────
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'summary', true) = 'ok', '4a summary taken');
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'summary', false) = 'ok', '4b summary ✕ stamps only');
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'summary', true) = 'ok', '4c summary ✓ again');
reset role;
select pg_temp.check((select "Notes" = E'Vu chez Almine Rech.\n\nArtiste américain, lumière et espace.'
  from public."Contact" where "ContactID" = pg_temp.id('c')::int), '4d notes kept, summary once');
set local role authenticated;
select pg_temp.who('pem');

-- ── 5. Lists: website, e-mail, phone, other name — added once ─────────────────────────────────────────────────────
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'website:1', true) = 'ok', '5a website');
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'email:1', true) = 'ok', '5b email');
select pg_temp.check(pg_temp.take(pg_temp.id('j'), 'other_name:1', true) = 'ok', '5c other name');
reset role;
select pg_temp.check((select count(*) = 1 from public.contact_websites where contact_id = pg_temp.id('c')::int and url = 'https://jamesturrell.com'), '5d one website row');
select pg_temp.check((select count(*) = 1 from public.contact_emails where contact_id = pg_temp.id('c')::int and email = 'studio@example.org'), '5e email lower-cased, once');
select pg_temp.check((select other_names = array['JamesTurrell', 'James Archie Turrell'] from public."Contact" where "ContactID" = pg_temp.id('c')::int), '5f other names');
select pg_temp.check((select decision is null from public.ai_job where id = pg_temp.id('j')::bigint), '5g job still open (died, phone unanswered)');

-- ── 6. « Tout refuser » answers the rest and decides the job ──────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.who('pem');
select pg_temp.check(pg_temp.take(pg_temp.id('j'), '*', true) = 'refused key', '6a « take all » is not a door');
select pg_temp.check(pg_temp.take(pg_temp.id('j'), '*', false) = 'ok', '6b refuse the rest');
reset role;
select pg_temp.check((select decision = 'accepted' and decisions->'phone:1'->>'taken' = 'false' and decisions->'died'->>'taken' = 'false'
  from public.ai_job where id = pg_temp.id('j')::bigint), '6c job decided accepted, rest refused');
select pg_temp.check((select count(*) = 0 from public.contact_phones where contact_id = pg_temp.id('c')::int), '6d refused phone not written');

-- ── 7. A merged-away / archived card: the door says « gone », writes nothing ─────────────────────────────────────
update public."Contact" set archived_at = now() where "ContactID" = pg_temp.id('c_inst')::int;
set local role authenticated;
select pg_temp.who('pem');
select pg_temp.check(pg_temp.take(pg_temp.id('j_inst'), 'name', false) = 'refused gone', '7 archived card');

-- ── 8. The node is marked for its new names (search finds the right spelling) ────────────────────────────────────
reset role;
select pg_temp.check((select count(*) = 1 from public.nodes where node_type = 'contact' and source_pk = pg_temp.id('c')), '8a the card has its node');
select pg_temp.check(position('Turrell' in public.node_search_text((select node_id from public.nodes where node_type = 'contact' and source_pk = pg_temp.id('c')))) > 0,
  '8b node text holds the new name');

select 'card_first_look: all pass';
