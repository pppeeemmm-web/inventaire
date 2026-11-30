-- Test for provenance_step.sql — run on the THROWAWAY Docker copy only, NEVER on live (scripts/stress/README.md):
--   Get-Content supabase/sql/circa_dates.sql     | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
--   Get-Content supabase/sql/provenance_step.sql | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
--   Get-Content supabase/sql/provenance_step.test.sql | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
-- Runs inside one transaction and rolls back: the copy keeps nothing. Any failed check raises an error.
-- Uses the copy's real triggers (holder check, history, versions, public, stage, place) with four works that are
-- Disponible, Pem's, at Pem's, not editions, on no order, and three new people.

begin;

create temp table t_ctx (k text primary key, v bigint);
grant all on t_ctx to authenticated;

do $$
declare w int[]; cid int;
begin
  select array_agg(id order by id) into w from (
    select o."OeuvreID" id from public."Oeuvres" o
     where o."statusId" = 2 and o."ContactID" = 13 and coalesce(o."LocalisationID", 13) = 13 and o.deleted_at is null
       and o.fate is null and o.edition_kind is null
       and not exists (select 1 from public.work_order_work l where l.oeuvre_id = o."OeuvreID")
     order by o."OeuvreID" limit 4) s;
  if coalesce(array_length(w, 1), 0) < 4 then raise exception 'fixture: need 4 free works, found %', w; end if;
  insert into t_ctx values ('w1', w[1]), ('w2', w[2]), ('w3', w[3]), ('w4', w[4]);
  -- w1 still has its photo to take (and its Photographier task open): the gift must close that.
  update public."Oeuvres" set "NeedsPhotograph" = true where "OeuvreID" = w[1];
  if not exists (select 1 from public.work_action where oeuvre_id = w[1] and action_type_id = 6 and not done)
    then raise exception 'fixture: no open Photographier task on w1'; end if;
  insert into public."Contact" ("Prénom", "Nom") values ('Marie Test', 'Prov') returning "ContactID" into cid;
  insert into t_ctx values ('a', cid);
  insert into public."Contact" ("Prénom", "Nom") values ('Paule Test', 'Prov') returning "ContactID" into cid;
  insert into t_ctx values ('b', cid);
  insert into public."Contact" ("Prénom", "Nom") values ('Autre Test', 'Prov') returning "ContactID" into cid;
  insert into t_ctx values ('c', cid);
end $$;

-- A signed-in admin (the copy's admin card).
select set_config('request.jwt.claims',
  json_build_object('sub', (select auth_user_id from public."Contact" where is_admin and auth_user_id is not null limit 1),
                    'role', 'authenticated')::text, true);
set local role authenticated;

do $$
declare
  w1 int := (select v from t_ctx where k = 'w1'); w2 int := (select v from t_ctx where k = 'w2');
  w3 int := (select v from t_ctx where k = 'w3'); w4 int := (select v from t_ctx where k = 'w4');
  a int := (select v from t_ctx where k = 'a'); b int := (select v from t_ctx where k = 'b'); c int := (select v from t_ctx where k = 'c');
  today text := to_char((now() at time zone 'Europe/Paris')::date, 'YYYY/MM/DD');
  r jsonb; s2 jsonb; n int; o record; o2 record; m record; hist text; id1 bigint; id2 bigint; idc bigint; id3 bigint; id5 bigint; id5b bigint;
begin
  if not public.is_admin() then raise exception 'setup: not signed in as admin'; end if;

  -- 1. Pem → A, gift c. 1999 (year): the latest step moves the work, Don, public, dated by the step.
  r := public.save_provenance_step(jsonb_build_object('work', w1, 'kind', 'don', 'happened_on', '1999-06-15',
         'precision', 'year', 'circa', true, 'from', 13, 'to', a, 'summary', 'pas d''acte'));
  if r->>'ok' is null or r->>'state' <> 'changed' then raise exception '1: %', r; end if;
  id1 := (r->>'id')::bigint;
  select "statusId" s, "ContactID" ow, "LocalisationID" ho, is_public pub, "Historique" h into o from public."Oeuvres" where "OeuvreID" = w1;
  if o.s <> 11 or o.ow <> a or o.ho <> a or not o.pub then raise exception '1 work: %', o; end if;
  select happened_on, precision, circa, kind, source into m from public.moment where id = id1;
  if m.happened_on <> date '1999-01-01' or m.precision <> 'year' or not m.circa or m.kind <> 'provenance_don' or m.source <> 'provenance'
    then raise exception '1 moment: %', m; end if;
  select count(*) into n from public.moment_person where moment_id = id1 and ((contact_id = 13 and role = 'de') or (contact_id = a and role = 'à'));
  if n <> 2 then raise exception '1 people: %', n; end if;
  if position('[c. 1999] Don à Marie Test Prov — noté le ' || today in o.h) = 0 then raise exception '1 Historique: %', o.h; end if;
  if position('c. 1999 - Marie Test Prov' in o.h) = 0 then raise exception '1 custodian line: %', o.h; end if;
  -- Leaving Pem closed the studio stage: catalogued, photo done, its two tasks done, the end = the step (c. 1999).
  select "Catalogué" cat, "NeedsPhotograph" ph, production_completed_on e, production_completed_precision ep,
         production_completed_circa ec, production_origin orig into m from public."Oeuvres" where "OeuvreID" = w1;
  if not m.cat or m.ph then raise exception '1 stage: %', m; end if;
  if m.orig is distinct from 'found' and (m.e is distinct from date '1999-01-01' or m.ep is distinct from 'year' or not m.ec)
    then raise exception '1 end of production: %', m; end if;
  if exists (select 1 from public.work_action where oeuvre_id = w1 and action_type_id in (6, 9) and not done)
    then raise exception '1: a Cataloguer / Photographier task is still open'; end if;
  select count(*) into n from public.oeuvre_versions where oeuvre_id = w1 and provenance_moment_id = id1;
  if n <> 1 then raise exception '1 version tag: %', n; end if;

  -- Garde: A becomes owner on the step's day (noon Paris 1999-01-01), noted today, « c. ».
  select * into m from public.person_custody(a) where oeuvre_id = w1 and role = 'owner';
  if m.direction <> 'in' or (m.at at time zone 'Europe/Paris')::date <> date '1999-01-01' or m.noted_at is null
     or m.step_precision <> 'year' or not m.step_circa then raise exception '1 Garde: %', m; end if;

  -- 2. A → B, inheritance 2013: between others the step alone moves owner / holder, status stays Don.
  r := public.save_provenance_step(jsonb_build_object('work', w1, 'kind', 'succession', 'happened_on', '2013-01-01',
         'precision', 'year', 'from', a, 'to', b));
  if r->>'state' <> 'changed' then raise exception '2: %', r; end if;
  id2 := (r->>'id')::bigint;
  select "statusId" s, "ContactID" ow, "LocalisationID" ho into o from public."Oeuvres" where "OeuvreID" = w1;
  if o.s <> 11 or o.ow <> b or o.ho <> b then raise exception '2 work: %', o; end if;
  if (select "AcheteurID" from public."Oeuvres" where "OeuvreID" = w1) <> b then raise exception '2: buyer field not the new owner'; end if;

  -- 3. an older step written later: noted, the work does not move.
  r := public.save_provenance_step(jsonb_build_object('work', w1, 'kind', 'pret', 'happened_on', '1990-01-01',
         'precision', 'decade', 'from', 13, 'to', c));
  if r->>'state' <> 'unchanged' or r->>'reason' <> 'not_latest' then raise exception '3: %', r; end if;
  id3 := (r->>'id')::bigint;
  if (select "ContactID" from public."Oeuvres" where "OeuvreID" = w1) <> b then raise exception '3: owner moved'; end if;

  -- 4. chain break: « de » is not today's owner → refused, nothing written.
  select count(*) into n from public.moment;
  r := public.save_provenance_step(jsonb_build_object('work', w2, 'kind', 'don', 'happened_on', '2001-01-01',
         'precision', 'year', 'from', a, 'to', b));
  if r->>'refused' <> 'chain_break' then raise exception '4: %', r; end if;
  if (select count(*) from public.moment) <> n then raise exception '4: a moment was written'; end if;

  -- 5. Pem → A, sale: Vendu, buyer A, public; no order needed (answer 7). « De » left empty, as the box allows for Pem:
  --    the door names today's owner (Pem) as « de », so Revenus (listStepSales: « de » 13) finds the sale.
  r := public.save_provenance_step(jsonb_build_object('work', w2, 'kind', 'vente', 'happened_on', '2005-03-01',
         'precision', 'month', 'to', a, 'price', 1200));
  if (select "PrixFinal" from public."Oeuvres" where "OeuvreID" = w2) <> 1200 then raise exception '5 price'; end if;
  id5 := (r->>'id')::bigint;
  if not exists (select 1 from public.moment_person where moment_id = id5 and contact_id = 13 and role = 'de')
    then raise exception '5 empty « de » not named Pem: %', r; end if;
  select "statusId" s, "ContactID" ow, "AcheteurID" bu, is_public pub, is_paid paid, "Historique" h into o from public."Oeuvres" where "OeuvreID" = w2;
  if r->>'state' <> 'changed' or o.s <> 6 or o.ow <> a or o.bu <> a or not o.pub or not o.paid then raise exception '5: % %', r, o; end if;
  -- 5b. back to Pem (a later step): owner / holder Pem, Disponible or En production, buyer and paid cleared.
  r := public.save_provenance_step(jsonb_build_object('work', w2, 'kind', 'vente', 'happened_on', '2010-01-01',
         'precision', 'year', 'from', a, 'to', 13));
  select "statusId" s, "ContactID" ow, "LocalisationID" ho, "AcheteurID" bu, is_paid paid into o2 from public."Oeuvres" where "OeuvreID" = w2;
  id5b := (r->>'id')::bigint;
  if r->>'state' <> 'changed' or o2.s not in (1, 2) or o2.ow <> 13 or o2.ho <> 13 or o2.bu is not null or o2.paid then raise exception '5b: % %', r, o2; end if;
  if position('[2005/03] Vendu à Marie Test Prov — noté le ' || today in o.h) = 0 then raise exception '5 Historique: %', o.h; end if;

  -- 6. lost (decade) on a work at Pem's: noted only; a current loan of Pem's: noted, needs an order.
  r := public.save_provenance_step(jsonb_build_object('work', w3, 'kind', 'perdu', 'happened_on', '1995-06-01', 'precision', 'decade'));
  if r->>'reason' <> 'record_only' then raise exception '6a: %', r; end if;
  if (select happened_on from public.moment where id = (r->>'id')::bigint) <> date '1990-01-01' then raise exception '6a decade'; end if;
  -- Pem's own deposit still running (Pem 2026-11-30): a reconstituted order out to C from the step's day, end = until.
  r := public.save_provenance_step(jsonb_build_object('work', w3, 'kind', 'depot', 'happened_on', '2020-01-01', 'precision', 'year',
         'from', 13, 'to', c, 'until', '2027-06-30'));
  if r->>'reason' <> 'order_made' or r->>'order_ref' not like 'D-R-%' then raise exception '6b: %', r; end if;
  select wo.status, wo.kind, wo.start_date, wo.end_date, wo.reconstituted, wo.party_id, (wo.created_at at time zone 'Europe/Paris')::date cd
    into m from public.work_order wo where wo.id = (r->>'order')::uuid;
  if m.status <> 'out' or m.kind <> 'consignment' or m.start_date <> date '2020-01-01' or m.end_date <> date '2027-06-30'
     or not m.reconstituted or m.party_id <> c or m.cd <> date '2020-01-01' then raise exception '6b order: %', m; end if;
  select "statusId" s, "ContactID" ow, "LocalisationID" ho, "ReturnDate" rd into o2 from public."Oeuvres" where "OeuvreID" = w3;
  if o2.s <> 7 or o2.ow <> 13 or o2.ho <> c or o2.rd <> date '2027-06-30' then raise exception '6b work: %', o2; end if;
  if (select work_order_id from public.moment where id = (r->>'id')::bigint) <> (r->>'order')::uuid then raise exception '6b: step not linked to its order'; end if;
  -- An « until » before the step, or on a gift: refused.
  if (public.save_provenance_step(jsonb_build_object('work', w4, 'kind', 'pret', 'happened_on', '2020-01-01', 'to', c, 'until', '2019-01-01')))->>'detail' <> 'until'
    then raise exception '6c until'; end if;

  -- 7. bad fields.
  if (public.save_provenance_step(jsonb_build_object('work', w4, 'kind', 'vol', 'happened_on', '2001-01-01')))->>'refused' <> 'bad_field' then raise exception '7 kind'; end if;
  if (public.save_provenance_step(jsonb_build_object('work', w4, 'kind', 'don', 'happened_on', '2999-01-01', 'to', a)))->>'detail' <> 'happened_on' then raise exception '7 future'; end if;
  if (public.save_provenance_step(jsonb_build_object('work', w4, 'kind', 'don', 'happened_on', '2001-01-01')))->>'detail' <> 'to' then raise exception '7 to'; end if;
  if (public.save_provenance_step(jsonb_build_object('work', w4, 'kind', 'don', 'happened_on', '2001-01-01', 'from', a, 'to', a)))->>'detail' <> 'people' then raise exception '7 same'; end if;
  if (public.save_provenance_step(jsonb_build_object('work', -1, 'kind', 'autre', 'happened_on', '2001-01-01')))->>'refused' <> 'not_found' then raise exception '7 work'; end if;
  if (public.save_provenance_step(jsonb_build_object('work', w4, 'kind', 'succession', 'happened_on', '2001-01-01', 'from', 13, 'to', a)))->>'detail' <> 'succession_from_pem' then raise exception '7 succession'; end if;

  -- 8. correction of the latest step (date c. 2012): the old one is replaced, the work is already right.
  r := public.save_provenance_step(jsonb_build_object('work', w1, 'kind', 'succession', 'happened_on', '2012-01-01',
         'precision', 'year', 'circa', true, 'from', a, 'to', b, 'corrects', id2));
  if r->>'ok' is null or r->>'reason' <> 'same' then raise exception '8: %', r; end if;
  idc := (r->>'id')::bigint;
  if (select replaced_by from public.moment where id = id2) <> idc then raise exception '8: not replaced'; end if;
  r := public.save_provenance_step(jsonb_build_object('work', w1, 'kind', 'succession', 'happened_on', '2012-01-01',
         'precision', 'year', 'from', a, 'to', b, 'corrects', id2));
  if r->>'refused' <> 'stale' then raise exception '8 stale: %', r; end if;

  -- 9. save_moment cannot correct a provenance step.
  begin
    s2 := public.save_moment(jsonb_build_object('kind', 'other', 'happened_on', '2020-01-01', 'precision', 'day',
            'works', jsonb_build_array(w1), 'corrects', id1));
    raise exception '9: save_moment corrected a step: %', s2;
  exception when others then
    if sqlerrm not like 'moment_provenance_locked%' then raise; end if;
  end;

  -- 10. the holder check still refuses a gift with neither order nor step.
  begin
    update public."Oeuvres" set "statusId" = 11, "ContactID" = c, "LocalisationID" = c where "OeuvreID" = w4;
    raise exception '10: gift without order accepted';
  exception when others then
    if sqlerrm <> 'gift_order_required' then raise; end if;
  end;

  -- 14. the note's links (principle 13): a person and a work named in the note are linked « cité », never taken for
  -- the step's own people or work.
  r := public.save_provenance_step(jsonb_build_object('work', w4, 'kind', 'don', 'happened_on', '2020-01-01',
         'precision', 'year', 'from', 13, 'to', c, 'summary', 'vu chez @Autre, avec #w1',
         'cited_people', jsonb_build_array(c, a), 'cited_works', jsonb_build_array(w1, w4)));
  if r->>'state' <> 'changed' then raise exception '14: %', r; end if;
  select count(*) into n from public.moment_person where moment_id = (r->>'id')::bigint;
  if n <> 3 then raise exception '14 people (de, à, one cité — « à » not repeated): %', n; end if;
  if not exists (select 1 from public.moment_person where moment_id = (r->>'id')::bigint and contact_id = a and role = 'cité')
    then raise exception '14: cited person missing'; end if;
  if (select count(*) from public.moment_work where moment_id = (r->>'id')::bigint) <> 2
     or not exists (select 1 from public.moment_work where moment_id = (r->>'id')::bigint and oeuvre_id = w1 and role = 'cité')
     or not exists (select 1 from public.moment_work where moment_id = (r->>'id')::bigint and oeuvre_id = w4 and role is null)
    then raise exception '14: work links wrong'; end if;
  -- w1 (named in the note, 2020) still has 2012 as its latest step: a 2015 step on w1 is the latest.
  r := public.save_provenance_step(jsonb_build_object('work', w1, 'kind', 'autre', 'happened_on', '2015-01-01', 'precision', 'year'));
  if r->>'reason' <> 'record_only' then raise exception '14 latest: %', r; end if;
  -- The holder check is not fooled by the cited link: w1 to C (« à » of the w4 step) as a gift is still refused.
  begin
    update public."Oeuvres" set "ContactID" = c, "LocalisationID" = c where "OeuvreID" = w1;
    raise exception '14: gift to C accepted through a cited link';
  exception when others then
    if sqlerrm <> 'gift_order_required' then raise; end if;
  end;
  -- 15. delete a step (Pem 2026-11-30): the one that brought w2 home goes, and w2 goes back to A, sold and paid.
  r := public.delete_provenance_step(id5b);
  if r->>'ok' is null or not (r->>'work_back')::boolean then raise exception '15: %', r; end if;
  select "statusId" s, "ContactID" ow, "AcheteurID" bu, is_paid paid into o2 from public."Oeuvres" where "OeuvreID" = w2;
  if o2.s <> 6 or o2.ow <> a or o2.bu <> a or not o2.paid then raise exception '15 work: %', o2; end if;
  if exists (select 1 from public.moment where id = id5b) then raise exception '15: step still there'; end if;
  -- The sale step: the work changed since (the delete above) → refused, nothing removed.
  if (public.delete_provenance_step(id5))->>'refused' <> 'work_changed_since' then raise exception '15 changed since'; end if;
  if not exists (select 1 from public.moment where id = id5) then raise exception '15: sale step removed'; end if;
  -- A step that never moved the work (the older loan on w1): removed, the work untouched.
  r := public.delete_provenance_step(id3);
  if r->>'ok' is null or (r->>'work_back')::boolean then raise exception '15 loan: %', r; end if;
  if (select "ContactID" from public."Oeuvres" where "OeuvreID" = w1) <> b then raise exception '15 loan moved w1'; end if;
  -- The deposit step on w3 (6b) opened an order: deleting the step cancels it and brings w3 home.
  select m2.id into id3 from public.moment m2 join public.moment_work mw on mw.moment_id = m2.id and mw.role is null
   where mw.oeuvre_id = w3 and m2.kind = 'provenance_depot' and m2.replaced_by is null;
  r := public.delete_provenance_step(id3);
  if r->>'ok' is null or not (r->>'work_back')::boolean or jsonb_array_length(r->'orders_cancelled') <> 1 then raise exception '15 deposit: %', r; end if;
  if (select "LocalisationID" from public."Oeuvres" where "OeuvreID" = w3) <> 13 then raise exception '15 deposit: w3 not home'; end if;
  if exists (select 1 from public.work_order wo join public.work_order_work l on l.order_id = wo.id
              where l.oeuvre_id = w3 and (wo.status <> 'cancelled' or l.line_status <> 'removed')) then raise exception '15 deposit: order still open'; end if;
  -- A corrected step: its correction chain goes with it (id2 was replaced by idc in 8.).
  if (public.delete_provenance_step(id2))->>'refused' <> 'stale' then raise exception '15: deleted a replaced step'; end if;

  -- Unknown cited work → refused, nothing written.
  if (public.save_provenance_step(jsonb_build_object('work', w4, 'kind', 'autre', 'happened_on', '2021-01-01',
        'cited_works', jsonb_build_array(-5))))->>'detail' <> 'cited work' then raise exception '14: unknown cited work'; end if;
end $$;

-- 11. not admin: refused, nothing written.
reset role;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  if (public.save_provenance_step(jsonb_build_object('work', 1, 'kind', 'autre', 'happened_on', '2001-01-01')))->>'refused' <> 'forbidden'
    then raise exception '11: not refused'; end if;
  if (public.delete_provenance_step(1))->>'refused' <> 'forbidden' then raise exception '11: delete not refused'; end if;
end $$;

-- 12. anon cannot call the door; the date helper is not callable from outside.
reset role;
do $$ begin
  if has_function_privilege('anon', 'public.save_provenance_step(jsonb)', 'execute') then raise exception '12: anon can call the door'; end if;
  if has_function_privilege('anon', 'public.delete_provenance_step(bigint)', 'execute') then raise exception '12: anon can delete'; end if;
  if has_function_privilege('authenticated', 'public._provenance_date_text(date, text, boolean)', 'execute') then raise exception '12: helper callable'; end if;
  if has_function_privilege('authenticated', 'public._person_custody_rows(integer)', 'execute') then raise exception '12: custody rows callable'; end if;
end $$;

-- 13. a purged work takes its steps along (w4 has one, and no order).
do $$
declare w4 int := (select v from t_ctx where k = 'w4'); n int;
begin
  -- As purgeWorkPermanently: the rows that hold the work first, then the work.
  delete from public."tblImage" where "OeuvreID" = w4;
  delete from public."Oeuvres" where "OeuvreID" = w4;
  select count(*) into n from public.moment m where m.kind like 'provenance\_%'
     and not exists (select 1 from public.moment_work mw where mw.moment_id = m.id);
  if n <> 0 then raise exception '13: % steps left without a work', n; end if;
end $$;

-- 16. loans / deposits with no term: one reminder a year (Pem 2026-11-30).
select set_config('request.jwt.claims',
  json_build_object('sub', (select auth_user_id from public."Contact" where is_admin and auth_user_id is not null limit 1),
                    'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare
  w5 int; c int := (select v from t_ctx where k = 'c'); r jsonb; n int; msg text; v_ref text; at date;
  pfx text := 'Prêts et dépôts sans terme — %';
begin
  select o."OeuvreID" into w5 from public."Oeuvres" o
   where o."statusId" = 2 and o."ContactID" = 13 and coalesce(o."LocalisationID", 13) = 13 and o.deleted_at is null
     and o.fate is null and o.edition_kind is null
     and not exists (select 1 from public.work_order_work l where l.oeuvre_id = o."OeuvreID")
     and not exists (select 1 from public.moment_work mw where mw.oeuvre_id = o."OeuvreID")
   order by o."OeuvreID" limit 1;
  -- Any other no-term loan already out on the copy is in the list too: count from the orders themselves.
  r := public.save_provenance_step(jsonb_build_object('work', w5, 'kind', 'pret', 'happened_on', '2015-01-01', 'precision', 'year',
         'from', 13, 'to', c));
  v_ref := r->>'order_ref';
  if r->>'reason' <> 'order_made' then raise exception '16: %', r; end if;
  select count(*), max(message), max(remind_at) into n, msg, at from public.suivi_reminder where not lu and message like pfx;
  if n <> 1 or position(v_ref in msg) = 0 or position('depuis 2015' in msg) = 0
     or at <> ((now() at time zone 'Europe/Paris')::date + interval '1 year')::date then raise exception '16 reminder: % % %', n, msg, at; end if;
  -- Read → the next one, a year later.
  update public.suivi_reminder set lu = true where not lu and message like pfx;
  select count(*) into n from public.suivi_reminder where not lu and message like pfx;
  if n <> 1 then raise exception '16 next year: %', n; end if;
  -- The loan comes back (closed in Commandes): it leaves the list; with none left, the reminder closes.
  update public.work_order set status = 'closed' where ref = v_ref;
  select max(message) into msg from public.suivi_reminder where not lu and message like pfx;
  if msg is not null and position(v_ref in msg) > 0 then raise exception '16 closed loan still listed: %', msg; end if;
  if not exists (select 1 from public.work_order where kind in ('loan', 'consignment') and status = 'out' and end_date is null)
     and msg is not null then raise exception '16: reminder left open with no loan'; end if;
end $$;

select 'provenance_step.test.sql: all checks passed' as result;
rollback;
