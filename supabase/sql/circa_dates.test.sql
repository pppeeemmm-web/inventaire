-- Test for circa_dates.sql — the throwaway Docker copy only, NEVER live. Run circa_dates.sql first, then:
--   Get-Content supabase/sql/circa_dates.test.sql | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
-- The copy is shared: to leave it as it was, run both in one transaction that rolls back (strip circa_dates.sql's
-- begin / commit and this file's begin / rollback, wrap the two in begin … rollback). Everything below rolls back. Signs in as the copy's admin (the first Contact with is_admin and an auth user).
begin;
select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where is_admin and auth_user_id is not null order by "ContactID" limit 1;
set local role authenticated;

do $$
declare
  r jsonb; v_w int; v_c int; v_m bigint; v_j bigint; v_s bigint; v_n int; ok boolean; n_before int;
  v_w2 int; v_cr bigint; v_h text; v_team uuid; v_w3 int; v_p bigint;
begin
  assert public.is_admin(), 'signed in as admin';
  select count(*) into n_before from public.date_guesses;
  select "OeuvreID" into v_w from public."Oeuvres" where deleted_at is null order by "OeuvreID" limit 1;

  -- 1. Works: « c. 1999 », a decade, a bad decade, « c. » on nothing
  update public."Oeuvres" set "Année" = '1999-01-01', annee_precision = null, annee_circa = true where "OeuvreID" = v_w;
  assert (select count(*) from public.date_guesses where home = 'work' and record_id = v_w::text and field = 'annee') = 1, 'c. year counted';
  update public."Oeuvres" set "Année" = '1990-01-01', annee_precision = 'decade', annee_circa = false where "OeuvreID" = v_w;
  assert (select precision from public.date_guesses where record_id = v_w::text and field = 'annee') = 'decade', 'decade counted';
  ok := false; begin update public."Oeuvres" set "Année" = '1995-01-01' where "OeuvreID" = v_w; exception when check_violation then ok := true; end;
  assert ok, 'decade must be YYY0-01-01';
  ok := false; begin update public."Oeuvres" set "Année" = null, annee_precision = null, annee_circa = true where "OeuvreID" = v_w; exception when check_violation then ok := true; end;
  assert ok, '« c. » needs a date';
  ok := false; begin update public."Oeuvres" set annee_precision = 'month' where "OeuvreID" = v_w; exception when check_violation then ok := true; end;
  assert ok, 'Année precision is year or decade';
  update public."Oeuvres" set production_started_on = '1990-01-01', production_started_precision = 'decade', production_started_circa = true where "OeuvreID" = v_w;
  assert (select circa from public.date_guesses where record_id = v_w::text and field = 'production_started'), 'c. decade start';
  update public."Oeuvres" set "Année" = '1999-01-01', annee_precision = null, annee_circa = false,
         production_started_on = null, production_started_precision = null, production_started_circa = false where "OeuvreID" = v_w;
  assert not exists (select 1 from public.date_guesses where record_id = v_w::text and home = 'work'), 'firmed up → gone';

  -- 1b. The Prêt rule (oeuvre_production_span) clears the end's « c. » with the end, never refuses the save
  update public."Oeuvres" set "Catalogué" = false, "NeedsPhotograph" = false,
         production_completed_on = '2001-01-01', production_completed_precision = 'year', production_completed_circa = true
   where "OeuvreID" = v_w;
  update public."Oeuvres" set "Catalogué" = true where "OeuvreID" = v_w;
  assert (select production_completed_on = (now() at time zone 'Europe/Paris')::date and not production_completed_circa
            from public."Oeuvres" where "OeuvreID" = v_w), 'becomes Prêt: end today, no c.';
  update public."Oeuvres" set "Catalogué" = false where "OeuvreID" = v_w;
  assert (select production_completed_on is null and not production_completed_circa from public."Oeuvres" where "OeuvreID" = v_w),
    'leaves Prêt: end and c. cleared';

  -- 2. Creation step: decade + c.
  insert into public.work_creation_step (oeuvre_id, on_date, date_precision, date_circa, kind)
    values (v_w, '1980-01-01', 'decade', true, 'worked')
    returning id into v_s;
  assert exists (select 1 from public.date_guesses where home = 'creation_step' and record_id = v_s::text and work_id = v_w), 'step counted';

  -- 3. Person through save_contact
  r := public.save_contact('{"fields": {"Nom": "Circa", "Prénom": "Test", "born_on": "1940-01-01", "born_precision": "decade", "born_circa": true}}');
  assert r->>'ok' = 'true', 'save_contact: ' || r;
  v_c := (select "ContactID" from public."Contact" where "Nom" = 'Circa' order by "ContactID" desc limit 1);
  assert (select born_circa from public."Contact" where "ContactID" = v_c), 'born_circa saved';
  assert exists (select 1 from public.date_guesses where home = 'person' and record_id = v_c::text and field = 'born_on'), 'person counted';
  r := public.save_contact(jsonb_build_object('id', v_c, 'fields', jsonb_build_object('died_on', '2013-03-01', 'died_precision', 'month', 'died_circa', true)));
  assert r->>'ok' = 'true' and (select died_circa from public."Contact" where "ContactID" = v_c), 'c. mars 2013: ' || r;

  -- 4. Moment through save_moment: decade is truncated to its first day, c. kept
  r := public.save_moment(jsonb_build_object('happened_on', '1997-06-12', 'precision', 'decade', 'circa', true,
                                             'kind', 'other', 'summary', 'circa test', 'people', jsonb_build_array(jsonb_build_object('contact_id', v_c))));
  assert r->>'ok' = 'true', 'save_moment: ' || r;
  v_m := (r->>'id')::bigint;
  assert (select happened_on = '1990-01-01' and circa from public.moment where id = v_m), 'decade truncated, c. kept';
  r := public.save_moment(jsonb_build_object('happened_on', '1997-06-12', 'precision', 'week', 'kind', 'other', 'people', jsonb_build_array(jsonb_build_object('contact_id', v_c))));
  assert r->>'refused' = 'bad_field', 'unknown precision refused';

  -- 5. Journal: the flag cannot be edited; journal_move_entry moves day, precision and c. together, and logs both flags
  insert into public.journal_entry (event_on, event_precision, kind, body, author_id)
    values ('2020-05-04', 'day', 'note', 'circa entry', auth.uid()) returning id into v_j;
  reset role;  -- the guard itself, not RLS, must refuse
  ok := false; begin update public.journal_entry set event_circa = true where id = v_j; exception when check_violation then ok := sqlerrm = 'journal_append_only'; end;
  assert ok, 'journal c. is append-only like its day';
  set local role authenticated;
  v_n := public.journal_move_entry(v_j, '1994-03-03', 'decade', true);
  assert v_n = 1 and (select event_on = '1990-01-01' and event_precision = 'decade' and event_circa from public.journal_entry where id = v_j), 'moved to c. années 1990';
  assert (select from_circa = false and to_circa from public.journal_entry_day_change where entry_id = v_j order by id desc limit 1), 'day change keeps both flags';
  ok := false; begin perform public.journal_move_entry(v_j, '1990-01-01', 'decade', true); exception when check_violation then ok := true; end;
  assert ok, 'same day + same c. refused';
  v_n := public.journal_move_entry(v_j, '1990-01-01', 'decade', false);
  assert v_n = 1 and not (select event_circa from public.journal_entry where id = v_j), 'only the c. changes';
  -- the « c. » list reads the entry's latest correction, as every Journal screen does
  insert into public.journal_entry (event_on, event_precision, kind, body, author_id, corrects_id)
    values ('1990-01-01', 'decade', 'note', 'circa entry corrected', auth.uid(), v_j);
  perform public.journal_move_entry(v_j, '1990-01-01', 'decade', true);
  assert (select label from public.date_guesses where home = 'journal' and record_id = v_j::text) = 'circa entry corrected',
    'journal label = latest correction';
  assert not has_function_privilege('anon', 'public.journal_move_entry(bigint, date, text, boolean)', 'execute'), 'anon cannot move';
  assert to_regprocedure('public.journal_move_entry(bigint, date, text)') is null, 'old overload gone';

  -- 6. Condition report: fate_circa follows the report
  -- (fate set first: the copy lacks consignment_order, which closing orders reads on a first fate — copy drift, not this file)
  update public."Oeuvres" set fate = 'lost', fate_on = '2000-01-01', fate_precision = 'year' where "OeuvreID" = v_w;
  insert into public.condition_report (oeuvre_id, examined_on, kind, event_on, event_precision, event_circa)
    values (v_w, current_date, 'lost', '2001-01-01', 'year', true);
  assert (select fate = 'lost' and fate_circa from public."Oeuvres" where "OeuvreID" = v_w), 'fate_circa synced';
  assert exists (select 1 from public.date_guesses where home = 'condition' and work_id = v_w), 'constat counted';

  -- 7. Stock door
  r := public.save_stock_item('{"fields": {"name": "Circa molette", "acquired_on": "1980-01-01", "acquired_precision": "decade", "acquired_circa": true}}');
  assert r->>'ok' = 'true' and (r->'row'->>'acquired_circa')::boolean, 'stock: ' || r;

  -- 8. Paper
  insert into public.document (kind, name, doc_date, doc_date_precision, doc_date_circa) values ('autre', 'circa paper', '1999-03-01', 'month', true);
  assert exists (select 1 from public.date_guesses where home = 'paper' and label = 'circa paper'), 'paper counted';

  -- 6b. Fate by decade through condition_report_fate_sync: the constat's decade and « c. » reach the work
  update public.condition_report set event_on = '1990-01-01', event_precision = 'decade', event_circa = true
   where oeuvre_id = v_w and kind = 'lost' and resolved_on is null;
  assert (select fate_on = '1990-01-01' and fate_precision = 'decade' and fate_circa from public."Oeuvres" where "OeuvreID" = v_w),
    'fate decade + c. synced from the constat';
  assert exists (select 1 from public.date_guesses where home = 'work' and record_id = v_w::text and field = 'fate_on' and precision = 'decade'),
    'fate date counted';
  assert exists (select 1 from public.date_guesses where home = 'condition' and work_id = v_w and precision = 'decade' and circa),
    'constat decade counted';
  ok := false; begin update public.condition_report set event_on = '1995-01-01' where oeuvre_id = v_w and kind = 'lost' and resolved_on is null;
    exception when check_violation then ok := true; end;
  assert ok, 'constat decade must be YYY0-01-01';

  -- 6c. oeuvre_history (§6.9): the fate line carries the true date with its decade and « c. »
  update public."Oeuvres" set fate = 'destroyed', fate_on = '1980-01-01', fate_precision = 'decade', fate_circa = true where "OeuvreID" = v_w;
  v_h := (select "Historique" from public."Oeuvres" where "OeuvreID" = v_w);
  assert v_h like '%[c. années 1980] Détruite%', 'fate line with c. décennie: ' || coalesce(v_h, '∅');

  -- 6d. Found-work line: « c. » / decade on the year
  select "OeuvreID" into v_w2 from public."Oeuvres" where deleted_at is null and "OeuvreID" <> v_w and fate is null order by "OeuvreID" desc limit 1;
  update public."Oeuvres" set production_origin = 'new', "Année" = '1999-01-01', annee_precision = null, annee_circa = true where "OeuvreID" = v_w2;
  update public."Oeuvres" set production_origin = 'found' where "OeuvreID" = v_w2;
  v_h := (select "Historique" from public."Oeuvres" where "OeuvreID" = v_w2);
  assert v_h like '%Retrouvée — œuvre oubliée, jamais cataloguée (c. 1999)%', 'found line c.: ' || coalesce(v_h, '∅');
  update public."Oeuvres" set production_origin = 'new', "Année" = '1970-01-01', annee_precision = 'decade', annee_circa = false where "OeuvreID" = v_w2;
  update public."Oeuvres" set production_origin = 'found' where "OeuvreID" = v_w2;
  v_h := (select "Historique" from public."Oeuvres" where "OeuvreID" = v_w2);
  assert v_h like '%jamais cataloguée (années 1970)%', 'found line decade: ' || coalesce(v_h, '∅');

  -- 6e. Production end by decade: an empty « Année » is filled with the decade and its « c. »; counted
  update public."Oeuvres" set "Catalogué" = false, "Année" = null, annee_precision = null, annee_circa = false,
         production_started_on = null, production_started_precision = null, production_started_circa = false where "OeuvreID" = v_w2;
  update public."Oeuvres" set production_completed_on = '1960-01-01', production_completed_precision = 'decade', production_completed_circa = true
   where "OeuvreID" = v_w2;
  assert (select "Année" = '1960-01-01' and annee_precision = 'decade' and annee_circa from public."Oeuvres" where "OeuvreID" = v_w2),
    'Année from a c. decade end';
  assert exists (select 1 from public.date_guesses where record_id = v_w2::text and field = 'production_completed' and precision = 'decade' and circa),
    'decade end counted';
  ok := false; begin update public."Oeuvres" set production_completed_on = '1965-01-01' where "OeuvreID" = v_w2; exception when check_violation then ok := true; end;
  assert ok, 'decade end must be YYY0-01-01';
  -- « Reprise en production »: the previous end as it was known
  update public."Oeuvres" set "Catalogué" = true, "NeedsPhotograph" = false where "OeuvreID" = v_w2;
  update public."Oeuvres" set production_completed_on = '1960-01-01', production_completed_precision = 'decade', production_completed_circa = true
   where "OeuvreID" = v_w2;
  update public."Oeuvres" set "Catalogué" = false where "OeuvreID" = v_w2;
  v_h := (select "Historique" from public."Oeuvres" where "OeuvreID" = v_w2);
  assert v_h like '%(fin précédente : c. années 1960)%',
    'reprise line keeps the previous end as known: ' || coalesce(v_h, '∅');

  -- 6f. A work's year (Pem 2026-11-30): search text lists the span and the « c. » reach; a decade has no automatic
  --     period (date_guesses « période à choisir ») unless a finish year falls inside it or a period is chosen.
  --     oeuvre_search_text is a helper, not callable by signed-in users (principle 4): this part runs as the owner.
  reset role;
  select "OeuvreID" into v_w3 from public."Oeuvres" where deleted_at is null and "OeuvreID" not in (v_w, v_w2) and fate is null
   order by "OeuvreID" limit 1;
  insert into public.work_period (name, start_year, end_year, start_on, end_on) values ('Circa test period', 1998, 1999, '1998-01-01', '1999-12-31')
    returning id into v_p;
  update public."Oeuvres" set "Catalogué" = false, production_origin = null,
         production_started_on = null, production_started_precision = null, production_started_circa = false,
         production_completed_on = null, production_completed_precision = null, production_completed_circa = false,
         "Année" = '1999-01-01', annee_precision = null, annee_circa = false where "OeuvreID" = v_w3;
  delete from public.work_creation_step where oeuvre_id = v_w3;
  delete from public.work_period_override where oeuvre_id = v_w3;
  assert public.oeuvre_search_text(v_w3) like '%Circa test period%', 'a firm 1999 takes the 1998–1999 period';
  update public."Oeuvres" set annee_circa = true where "OeuvreID" = v_w3;
  v_h := public.oeuvre_search_text(v_w3);
  assert v_h like '%c. 1999 (1996 1997 1998 1999 2000 2001 2002)%', 'c. year reaches 3 each side: ' || coalesce(v_h, '∅');
  update public."Oeuvres" set "Année" = '1990-01-01', annee_precision = 'decade', annee_circa = false where "OeuvreID" = v_w3;
  v_h := public.oeuvre_search_text(v_w3);
  assert v_h like '%années 1990 (1990 1991 1992 1993 1994 1995 1996 1997 1998 1999)%', 'decade answers to its ten years: ' || coalesce(v_h, '∅');
  assert v_h not like '%Circa test period%', 'a decade gets no automatic period';
  assert exists (select 1 from public.date_guesses where record_id = v_w3::text and field = 'period'), 'période à choisir listed';
  insert into public.work_period_override (oeuvre_id, period_id) values (v_w3, v_p);
  assert public.oeuvre_search_text(v_w3) like '%Circa test period%', 'a period chosen by hand holds';
  assert not exists (select 1 from public.date_guesses where record_id = v_w3::text and field = 'period'), 'chosen → off the list';
  delete from public.work_period_override where oeuvre_id = v_w3;
  update public."Oeuvres" set production_completed_on = '1998-01-01', production_completed_precision = 'year' where "OeuvreID" = v_w3;
  v_h := public.oeuvre_search_text(v_w3);
  assert v_h like '%années 1990 (1990 1991 1992 1993 1994 1995 1996 1997 1998)%', 'decade with a finish year: span to it: ' || coalesce(v_h, '∅');
  assert v_h like '%Circa test period%', 'decade with a finish year inside: period of that year';
  assert not exists (select 1 from public.date_guesses where record_id = v_w3::text and field = 'period'), 'finish year → no period to choose';
  update public."Oeuvres" set production_completed_on = null, production_completed_precision = null,
         "Année" = '1992-01-01', annee_precision = null, production_started_on = '1990-01-01', production_started_precision = 'year'
   where "OeuvreID" = v_w3;
  v_h := public.oeuvre_search_text(v_w3);
  assert v_h like '%1992 (1990 1991 1992)%', 'a production start before its year: span: ' || coalesce(v_h, '∅');
  -- A decade production start, or a last creation line dated to a decade, gives no automatic period either.
  update public.work_period set start_year = 1990, end_year = 1999, start_on = '1990-01-01', end_on = '1999-12-31' where id = v_p;
  update public."Oeuvres" set "Année" = null, production_started_on = '1990-01-01', production_started_precision = 'decade'
   where "OeuvreID" = v_w3;
  assert public.oeuvre_search_text(v_w3) not like '%Circa test period%', 'a decade start gets no automatic period';
  update public."Oeuvres" set production_started_on = null, production_started_precision = null where "OeuvreID" = v_w3;
  insert into public.work_creation_step (oeuvre_id, on_date, date_precision, date_circa, kind)
    values (v_w3, '1990-01-01', 'decade', false, 'worked');
  assert public.oeuvre_search_text(v_w3) not like '%Circa test period%', 'a decade creation line gets no automatic period';
  insert into public.work_creation_step (oeuvre_id, on_date, date_precision, date_circa, kind)
    values (v_w3, '1995-01-01', 'year', false, 'worked');
  assert public.oeuvre_search_text(v_w3) like '%Circa test period%', 'a later line dated to the year places it';
  -- The search text is re-read when the year's precision / « c. » or the production end changes.
  assert (select pg_get_triggerdef(t.oid) from pg_trigger t
           where t.tgrelid = 'public."Oeuvres"'::regclass and t.tgname = 'graph_oeuvre_embedding_dirty')
         like '%annee_precision, annee_circa%production_completed_on, production_completed_precision%', 'search re-index trigger widened';
  set local role authenticated;

  -- 8b. Paper by decade
  insert into public.document (kind, name, doc_date, doc_date_precision, doc_date_circa) values ('autre', 'circa decade paper', '1950-01-01', 'decade', false);
  assert exists (select 1 from public.date_guesses where home = 'paper' and label = 'circa decade paper' and precision = 'decade'), 'paper decade counted';

  -- 8c. Person rows hidden as the app hides cards: archived from everyone, private from non-admins
  update public."Contact" set archived_at = now() where "ContactID" = v_c;
  assert not exists (select 1 from public.date_guesses where home = 'person' and record_id = v_c::text), 'archived card not counted';
  update public."Contact" set archived_at = null, is_private = true where "ContactID" = v_c;
  assert exists (select 1 from public.date_guesses where home = 'person' and record_id = v_c::text), 'admin sees a private card';
  select auth_user_id into v_team from public."Contact" where auth_user_id is not null and not coalesce(is_admin, false) and is_team_member order by "ContactID" limit 1;
  if v_team is not null then
    perform set_config('request.jwt.claims', json_build_object('sub', v_team, 'role', 'authenticated')::text, true);
    assert not public.is_admin() and public.is_team(), 'signed in as team';
    assert not exists (select 1 from public.date_guesses where home = 'person' and record_id = v_c::text), 'team does not see a private card';
    perform set_config('request.jwt.claims', json_build_object('sub', (select auth_user_id from public."Contact" where is_admin and auth_user_id is not null order by "ContactID" limit 1), 'role', 'authenticated')::text, true);
  else
    raise notice 'no team account on this copy: private-card check skipped';
  end if;
  assert not has_table_privilege('authenticated', 'public.date_guesses', 'insert')
     and not has_table_privilege('authenticated', 'public.date_guesses', 'update')
     and not has_table_privilege('authenticated', 'public.date_guesses', 'delete'), 'the view is read only';

  -- 9. Anon reads the public year columns, nothing of the view
  assert has_column_privilege('anon', 'public."Oeuvres"', 'annee_circa', 'select')
     and has_column_privilege('anon', 'public."Oeuvres"', 'annee_precision', 'select'), 'public site reads c. / decade';
  assert not has_table_privilege('anon', 'public.date_guesses', 'select'), 'anon cannot read the view';
  assert (select count(*) from public.date_guesses) >= n_before + 7, 'all homes counted';
  raise notice 'circa_dates: all checks passed (% rows in date_guesses inside the test)', (select count(*) from public.date_guesses);
end $$;
rollback;
