-- Test for private_cards.sql — the throwaway Docker copy only, NEVER live.
-- Run from the repository root, in one transaction that rolls back (the copy keeps its state), as supabase_admin:
--   (echo 'begin;'; tr -d '\r' < supabase/sql/private_cards.sql | sed '/^begin;$/d;/^commit;$/d'; tr -d '\r' < supabase/sql/private_cards.test.sql; echo 'rollback;') \
--     | MSYS_NO_PATHCONV=1 docker exec -i supabase_db_stress psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -qtA
-- Cases = the scope sheet's lines (docs/design/people/PrivateCards.scope.md). Prints « private_cards: all pass ».

create temp table t_ids (k text primary key, v text);
grant select, insert on t_ids to authenticated, anon, service_role;
create or replace function pg_temp.who(p text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', (select v from t_ids where k = 'u_' || p), 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.id(p text) returns int language sql as $$ select v::int from t_ids where k = p $$;
create or replace function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL %', what; end if;
end $$;
-- Runs a statement, answers « ok » or the error text.
create or replace function pg_temp.try(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'ok';
exception when others then
  return 'ERR ' || sqlerrm;
end $$;
grant execute on function pg_temp.who(text), pg_temp.id(text), pg_temp.check(boolean, text), pg_temp.try(text)
  to authenticated, anon, service_role;

-- ── Fixtures (as the owner) ──────────────────────────────────────────────────────────────────────────────────────
do $$
declare c int; o int; pl bigint;
begin
  insert into t_ids select 'u_pem', auth_user_id::text from public."Contact" where is_admin and auth_user_id is not null limit 1;
  insert into t_ids select 'u_team', auth_user_id::text from public."Contact"
   where coalesce(is_team_member, false) and not coalesce(is_admin, false) and auth_user_id is not null limit 1;
  -- A private card imported with everything inline (unstamped).
  insert into public."Contact" ("Nom", "Prénom", is_private, "Email", "IndicatifPays1", "Téléphone1", "Téléphone2",
                                "Adresse", "CodePostal", "Ville", "Pays", "Notes", "Website", "Instagram", "Role", born_on, born_precision)
  values ('Privatez', 'Marc', true, 'marc@example.test', '+33', '06 11 22 33 44', '0611223344',
          '3 rue Test', '13001', 'Marseille', 'France', 'Ami de longue date.', 'https://marc.example.test', 'marc_ig', 'Ami', '1950-01-01', 'year')
  returning "ContactID" into c;
  insert into t_ids values ('c', c::text);
  -- An ordinary card.
  insert into public."Contact" ("Nom", "Email", "Ville") values ('Ordinaire', 'ordi@example.test', 'Lyon') returning "ContactID" into o;
  insert into t_ids values ('o', o::text);
  -- A log row about the private card.
  insert into public.system_log (action, table_name, row_id, old_value) values ('contact_team_change', 'Contact', c::text, '{"Email":"x"}');
end $$;

-- ── 1. The inline values moved to their homes; the card keeps its name ───────────────────────────────────────────
select pg_temp.check((select coalesce("Email","Téléphone1","Téléphone2","Adresse","CodePostal","Ville","Pays","Notes","Website","Instagram") is null
                        and "Nom" = 'Privatez' and "Role" = 'Ami' from public."Contact" where "ContactID" = pg_temp.id('c')), '1 inline emptied, name kept');
select pg_temp.check((select count(*) from public.contact_emails where contact_id = pg_temp.id('c')) = 1, '1 one e-mail row');
select pg_temp.check((select count(*) from public.contact_phones where contact_id = pg_temp.id('c')) = 1, '1 one phone row (same digits twice)');
select pg_temp.check((select count(*) from public.contact_websites where contact_id = pg_temp.id('c')) = 1, '1 website row');
select pg_temp.check((select count(*) from public.contact_socials where contact_id = pg_temp.id('c') and platform = 'Instagram') = 1, '1 social row');
select pg_temp.check((select count(*) from public.contact_place k join public.place p on p.id = k.place_id
                       where k.contact_id = pg_temp.id('c') and p.town = 'Marseille' and p.address = '3 rue Test') = 1, '1 one place');
select pg_temp.check((select count(*) from public.moment m join public.moment_person mp on mp.moment_id = m.id
                       where mp.contact_id = pg_temp.id('c') and m.is_private and m.summary = 'Ami de longue date.') = 1, '1 notes → private line');
select pg_temp.check((select private_stamped_at is null from public."Contact" where "ContactID" = pg_temp.id('c')), '1 import unstamped');
select pg_temp.check((select born_on is null and born_precision is null from public."Contact" where "ContactID" = pg_temp.id('c')), '1 born date emptied');
select pg_temp.check((select count(*) from public.moment m join public.moment_person mp on mp.moment_id = m.id
                       where mp.contact_id = pg_temp.id('c') and m.is_private and m.summary like 'Naissance : 1950-01-01%') = 1, '1 born date → private line');

-- ── 2. The team reads the name only; Pem reads everything ────────────────────────────────────────────────────────
select pg_temp.who('team');
set local role authenticated;
select pg_temp.check((select count(*) from public."Contact" where "ContactID" = pg_temp.id('c')) = 1, '2 team sees the card (name)');
select pg_temp.check((select count(*) from public.contact_emails where contact_id = pg_temp.id('c')) = 0, '2 team: no e-mail');
select pg_temp.check((select count(*) from public.contact_phones where contact_id = pg_temp.id('c')) = 0, '2 team: no phone');
select pg_temp.check((select count(*) from public.contact_websites where contact_id = pg_temp.id('c')) = 0, '2 team: no website');
select pg_temp.check((select count(*) from public.contact_place where contact_id = pg_temp.id('c')) = 0, '2 team: no place link');
select pg_temp.check((select count(*) from public.place p where p.town = 'Marseille' and p.address = '3 rue Test') = 0, '2 team: no place');
select pg_temp.check((select count(*) from public.system_log where row_id = pg_temp.id('c')::text and table_name = 'Contact') = 0, '2 team: no log row');
select pg_temp.check((select count(*) from public.contact_emails where contact_id = pg_temp.id('o')) >= 0, '2 team: ordinary e-mails readable (no error)');
-- ── 3. The team cannot change « Privé », edit or delete the private card ─────────────────────────────────────────
select pg_temp.check(pg_temp.try(format('update public."Contact" set is_private = false where "ContactID" = %s', pg_temp.id('c'))) like 'ERR not_found%', '3 team cannot turn Privé off');
select pg_temp.check(pg_temp.try(format('update public."Contact" set "Nom" = %L where "ContactID" = %s', 'X', pg_temp.id('c'))) like 'ERR not_found%', '3 team cannot edit a private card');
select pg_temp.check(pg_temp.try(format('delete from public."Contact" where "ContactID" = %s', pg_temp.id('c'))) like 'ERR not_found%', '3 team cannot delete a private card');
select pg_temp.check(pg_temp.try(format('update public."Contact" set is_private = true where "ContactID" = %s', pg_temp.id('o'))) like 'ERR not_found%', '3 team cannot turn Privé on');
select pg_temp.check(pg_temp.try(format('insert into public.contact_emails (contact_id, email) values (%s, %L)', pg_temp.id('c'), 'sneak@example.test')) like 'ERR%', '3 team cannot add an e-mail to a private card');
-- ── 4. Business: the team is refused on a private card ───────────────────────────────────────────────────────────
select pg_temp.check(pg_temp.try(format('insert into public.expense (date, montant_ttc, contact_id) values (current_date, 1, %s)', pg_temp.id('c'))) like 'ERR not_found%', '4 team business row refused');
select pg_temp.check(pg_temp.try('insert into public."Contact" ("Nom", is_private) values (''Sneak'', true)') like 'ERR not_found%', '4 team cannot create a private card');
reset role;
select pg_temp.check((select is_private from public."Contact" where "ContactID" = pg_temp.id('c')), '4 still private');

-- ── 5. Pem sees all; a stamp holds; his business row clears an unstamped card ────────────────────────────────────
select pg_temp.who('pem');
set local role authenticated;
select pg_temp.check((select count(*) from public.contact_emails where contact_id = pg_temp.id('c')) = 1, '5 Pem reads the e-mail');
select pg_temp.check((select count(*) from public.system_log where row_id = pg_temp.id('c')::text and table_name = 'Contact') = 1, '5 Pem reads the log row');
select pg_temp.check(pg_temp.try(format('update public."Contact" set is_private = true where "ContactID" = %s', pg_temp.id('o'))) = 'ok', '5 Pem turns Privé on');
select pg_temp.check((select private_stamped_at is not null and "Email" is null and "Ville" is null from public."Contact" where "ContactID" = pg_temp.id('o')), '5 stamped, inline moved');
select pg_temp.check(pg_temp.try(format('insert into public.expense (date, montant_ttc, contact_id) values (current_date, 1, %s)', pg_temp.id('o'))) = 'ok', '5 Pem business row on the stamped card');
select pg_temp.check((select is_private from public."Contact" where "ContactID" = pg_temp.id('o')), '5 stamped card stays private');
select pg_temp.check(pg_temp.try(format('insert into public.expense (date, montant_ttc, contact_id) values (current_date, 1, %s)', pg_temp.id('c'))) = 'ok', '5 Pem business row on the imported card');
-- A card Pem creates « Privé » by hand is stamped; the same through the import header is not.
select pg_temp.check(pg_temp.try('insert into public."Contact" ("Nom", is_private) values (''HandMade'', true)') = 'ok', '5 Pem creates a private card');
select pg_temp.check((select private_stamped_at is not null from public."Contact" where "Nom" = 'HandMade'), '5 hand-made private card stamped');
select set_config('request.headers', '{"x-pem-private-import":"1"}', true);
select pg_temp.check(pg_temp.try('insert into public."Contact" ("Nom", is_private) values (''Imported'', true)') = 'ok', '5 Pem imports a private card');
select set_config('request.headers', '', true);
select pg_temp.check((select private_stamped_at is null from public."Contact" where "Nom" = 'Imported'), '5 imported private card unstamped');
reset role;
select pg_temp.check((select not is_private and private_stamped_at is null from public."Contact" where "ContactID" = pg_temp.id('c')), '5 imported card is ordinary');
select pg_temp.check((select "Email" = 'marc@example.test' and "Téléphone1" is not null and "Ville" = 'Marseille'
                        from public."Contact" where "ContactID" = pg_temp.id('c')), '5 inline refilled for ordinary readers');

-- ── 6. Now ordinary: the team reads it again ─────────────────────────────────────────────────────────────────────
select pg_temp.who('team');
set local role authenticated;
select pg_temp.check((select count(*) from public.contact_emails where contact_id = pg_temp.id('c')) = 1, '6 team reads the e-mail');
select pg_temp.check((select count(*) from public.place p where p.address = '3 rue Test') = 1, '6 team reads the place');
select pg_temp.check((select count(*) from public.moment m join public.moment_person mp on mp.moment_id = m.id where mp.contact_id = pg_temp.id('c') and m.summary = 'Ami de longue date.') = 0, '6 notes line stays Pem''s');
reset role;

-- ── 7. The service role (PC) clears too; anon reads nothing ──────────────────────────────────────────────────────
do $$ declare c int;
begin
  insert into public."Contact" ("Nom", is_private) values ('PCtouch', true) returning "ContactID" into c;
  insert into t_ids values ('p', c::text);
end $$;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;
insert into public.expense (date, montant_ttc, contact_id) values (current_date, 1, pg_temp.id('p'));
reset role;
select pg_temp.check((select not is_private from public."Contact" where "ContactID" = pg_temp.id('p')), '7 service clears');
set local role anon;
select pg_temp.check(pg_temp.try('select 1 from public.contact_emails limit 1') like 'ERR%', '7 anon cannot read e-mails');
reset role;

select 'private_cards: all pass';
