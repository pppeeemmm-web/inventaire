-- Test for editions.sql — run on the Docker stress copy only, NEVER on live. Everything is rolled back:
--   cd supabase/sql; docker exec -i -w /tmp supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1 < (editions.sql inlined, see below)
-- How it was run (2026-11-28, Git Bash):
--   docker cp editions.sql supabase_db_stress:/tmp/ && docker cp editions.test.sql supabase_db_stress:/tmp/
--   MSYS_NO_PATHCONV=1 docker exec -w /tmp supabase_db_stress psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f editions.test.sql
-- The copy carries the live triggers (work_order_line_one_open, work_order_after_step, oeuvre_holder_check,
-- oeuvre_order_exists: same md5 as live on 2026-11-28). Any failed check raises an error; the last line
-- prints « editions: all checks passed » and the transaction rolls back.
\set ON_ERROR_STOP 1
begin;
\i editions.sql

create or replace function pg_temp.expect_error(p_sql text, p_code text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_code in sqlerrm) = 0 then
      raise exception 'expected % from « % », got: %', p_code, p_sql, sqlerrm;
    end if;
    return;
  end;
  raise exception 'expected % from « % », it passed', p_code, p_sql;
end $$;

create or replace function pg_temp.stock(p_w int, p_set text, out printed int, out sold int, out given int, out reserved int, out out_n int, out studio int)
language sql as $$ select printed, sold, given, reserved, out_n, studio from public.edition_stock where oeuvre_id = p_w and copy_set = p_set $$;

-- Two parties (fake contacts of the copy, not team): 101 a buyer, 102 a gallery.
-- The edition: work 990001, « 30 + 5 EA », Disponible. A unique work 990002 for the old rule.
insert into public."Oeuvres" ("OeuvreID", "Titre", "statusId", "Catalogué", "NeedsPhotograph", edition_kind, edition_size, edition_ea)
values (990001, 'Test édition', 2, true, false, 'limited', 30, 5);
insert into public."Oeuvres" ("OeuvreID", "Titre", "statusId", "Catalogué", "NeedsPhotograph")
values (990002, 'Test unique', 2, true, false);

do $$
declare s1 uuid; s2 uuid; d1 uuid; g1 uuid; x uuid; r record; n int;
begin
  -- A. the edition row
  if (select "statusId" from "Oeuvres" where "OeuvreID" = 990001) <> 2 then raise exception 'A: edition not Disponible'; end if;
  perform pg_temp.expect_error($q$insert into "Oeuvres" ("OeuvreID", "Titre", "statusId", edition_kind) values (990003, 'x', 1, 'limited')$q$, 'oeuvres_edition_ck');
  perform pg_temp.expect_error($q$insert into "Oeuvres" ("OeuvreID", "Titre", "statusId", edition_kind, edition_size) values (990003, 'x', 1, 'open', 10)$q$, 'oeuvres_edition_ck');

  -- H. runs: 20 numbered + 5 EA made; more than 30 refused; EA over 5 refused; a run on a unique work refused
  insert into edition_run (oeuvre_id, run_no, made_on, prints, ea) values (990001, 1, '2026-11-28', 20, 5);
  perform pg_temp.expect_error($q$insert into edition_run (oeuvre_id, run_no, prints) values (990001, 2, 11)$q$, 'edition_run_over_size');
  perform pg_temp.expect_error($q$insert into edition_run (oeuvre_id, run_no, ea) values (990001, 2, 1)$q$, 'edition_run_over_size');
  perform pg_temp.expect_error($q$insert into edition_run (oeuvre_id, run_no, prints) values (990002, 1, 1)$q$, 'edition_run_not_edition');

  -- E. a studio sale of copies 7 and 8 (one order, two lines — the old (order, work) unique is gone)
  insert into work_order (kind, party_id, price_final) values ('sale', 101, 400) returning id into s1;
  insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (s1, 990001, 'num', 7), (s1, 990001, 'num', 8);
  insert into work_order (kind, party_id, price_final) values ('sale', 101, 200) returning id into x;
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (%L, 990001, 'num', 7)$q$, x), 'ord_err_copy_busy');
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (%L, 990001, 'num', 25)$q$, x), 'ord_err_copy_no');
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (%L, 990001, 'num', 0)$q$, x), 'work_order_work_copy_ck');
  -- copy_set defaults to num on an edition line
  insert into work_order_work (order_id, oeuvre_id, copy_n) values (x, 990001, 9);
  if (select copy_set from work_order_work where order_id = x) <> 'num' then raise exception 'E: copy_set default'; end if;
  update work_order set status = 'cancelled' where id = x;

  -- counted copies: 10 to the gallery; then the studio holds 20 − 2 − 10 = 8
  insert into work_order (kind, party_id, start_date, end_date, commission_pct) values ('consignment', 102, '2026-12-01', '2027-03-01', 40) returning id into d1;
  insert into work_order_work (order_id, oeuvre_id, copy_set, copies) values (d1, 990001, 'num', 10);
  insert into work_order (kind, party_id, start_date, end_date) values ('consignment', 102, '2026-12-01', '2027-03-01') returning id into x;
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copies) values (%L, 990001, 'num', 9)$q$, x), 'ord_err_no_copies');
  update work_order set status = 'cancelled' where id = x;
  update work_order set status = 'signed' where id = d1;
  update work_order set status = 'out' where id = d1;

  -- the gallery sells 3 (numbers unknown): a sale whose parent is the consignment; 8 more refused (it holds 7)
  insert into work_order (kind, party_id, price_final, parent_order_id) values ('sale', 102, 600, d1) returning id into s2;
  insert into work_order_work (order_id, oeuvre_id, copy_set, copies) values (s2, 990001, 'num', 3);
  insert into work_order (kind, party_id, price_final, parent_order_id) values ('sale', 102, 600, d1) returning id into x;
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copies) values (%L, 990001, 'num', 8)$q$, x), 'ord_err_no_copies');
  -- a numbered copy the gallery does not hold (its line is counted, so any number it could hold passes; copy 7 is sold elsewhere)
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (%L, 990001, 'num', 7)$q$, x), 'ord_err_copy_busy');
  update work_order set status = 'cancelled' where id = x;
  -- a parent that is not a consignment out / signed
  insert into work_order (kind, party_id, price_final, parent_order_id) values ('sale', 102, 600, s1) returning id into x;
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copies) values (%L, 990001, 'num', 1)$q$, x), 'ord_err_parent');
  update work_order set status = 'cancelled' where id = x;

  -- F. the gallery's sale paid: its consignment line stays active (7 copies still there)
  update work_order set status = 'signed' where id = s2;
  update work_order set status = 'paid' where id = s2;
  select line_status into r from work_order_work where order_id = d1;
  if r.line_status <> 'active' then raise exception 'F: consignment line closed by a copy sale (%)', r.line_status; end if;
  if (select status from work_order where id = d1) <> 'out' then raise exception 'F: consignment closed by a copy sale'; end if;

  -- J. the counts: printed 20 · sold 3 · reserved 2 (copies 7, 8 draft) · out 7 · studio 8
  select * into r from pg_temp.stock(990001, 'num');
  if (r.printed, r.sold, r.given, r.reserved, r.out_n, r.studio) is distinct from (20, 3, 0, 2, 7, 8) then
    raise exception 'J: counts %', r;
  end if;
  select * into r from pg_temp.stock(990001, 'ea');
  if (r.printed, r.studio) is distinct from (5, 5) then raise exception 'J: EA %', r; end if;

  -- a gift of EA 2 to the buyer, handed over
  insert into work_order (kind, party_id) values ('gift', 101) returning id into g1;
  insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (g1, 990001, 'ea', 2);
  update work_order set status = 'signed' where id = g1;
  update work_order set status = 'handed_over' where id = g1;
  select * into r from pg_temp.stock(990001, 'ea');
  if (r.given, r.studio) is distinct from (1, 4) then raise exception 'J: EA after gift %', r; end if;

  -- G. the edition row never moves to a sold / consigned / reserved status, never leaves Pem
  perform pg_temp.expect_error($q$update "Oeuvres" set "statusId" = 6, "ContactID" = 101 where "OeuvreID" = 990001$q$, 'edition_status_studio');
  perform pg_temp.expect_error($q$update "Oeuvres" set "statusId" = 4 where "OeuvreID" = 990001$q$, 'edition_status_studio');
  perform pg_temp.expect_error($q$update "Oeuvres" set "LocalisationID" = 102 where "OeuvreID" = 990001$q$, 'edition_status_studio');
  perform pg_temp.expect_error($q$update "Oeuvres" set edition_kind = null, edition_size = null, edition_ea = null where "OeuvreID" = 990001$q$, 'edition_has_copies');
  perform pg_temp.expect_error($q$update "Oeuvres" set edition_size = 19 where "OeuvreID" = 990001$q$, 'edition_size_below_printed');
  -- archive (3) is allowed: still the studio's
  update "Oeuvres" set "statusId" = 3 where "OeuvreID" = 990001;
  update "Oeuvres" set "statusId" = 2 where "OeuvreID" = 990001;

  -- H. a run cut below what is out / sold refused (12 taken of 20; copy 8 is numbered)
  perform pg_temp.expect_error($q$update edition_run set prints = 11 where oeuvre_id = 990001$q$, 'edition_run_below_out');
  perform pg_temp.expect_error($q$update edition_run set prints = 7 where oeuvre_id = 990001$q$, 'edition_run_below_out');
  perform pg_temp.expect_error($q$delete from edition_run where oeuvre_id = 990001$q$, 'edition_run_below_out');

  -- I. the gallery sale's parent is fixed
  perform pg_temp.expect_error(format($q$update work_order set parent_order_id = null where id = %L$q$, s2), 'ord_err_parent_locked');

  -- cancel the studio sale: copies 7 and 8 come back; copy 7 can be sold again
  update work_order set status = 'cancelled' where id = s1;
  insert into work_order (kind, party_id, price_final) values ('sale', 103, 200) returning id into x;
  insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (x, 990001, 'num', 7);

  -- the gallery returns the rest: consignment closed, 7 back in the studio → 20 − 3 − 1 = 16
  update work_order_work set line_status = 'returned', closed_at = now() where order_id = d1;
  update work_order set status = 'closed' where id = d1;
  select * into r from pg_temp.stock(990001, 'num');
  if (r.sold, r.reserved, r.out_n, r.studio) is distinct from (3, 1, 0, 16) then raise exception 'after return: %', r; end if;

  -- E. a unique work: the old rule unchanged; no copy fields
  insert into work_order (kind, party_id, price_final) values ('sale', 101, 100) returning id into x;
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copies) values (%L, 990002, 2)$q$, x), 'ord_err_not_edition');
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set) values (%L, 990002, 'num')$q$, x), 'ord_err_not_edition');
  insert into work_order_work (order_id, oeuvre_id) values (x, 990002);
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id) values (%L, 990002)$q$, x), 'work_order_work_line_uq');
  insert into work_order (kind, party_id, price_final) values ('sale', 103, 100) returning id into s1;
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id) values (%L, 990002)$q$, s1), 'ord_err_busy');
  -- a work already on an order never becomes an edition
  perform pg_temp.expect_error($q$update "Oeuvres" set edition_kind = 'open' where "OeuvreID" = 990002$q$, 'edition_has_orders');

  -- an open edition: no size, runs add up freely, numbers optional
  insert into "Oeuvres" ("OeuvreID", "Titre", "statusId", "Catalogué", "NeedsPhotograph", edition_kind)
  values (990004, 'Test ouverte', 2, true, false, 'open');
  insert into edition_run (oeuvre_id, run_no, prints) values (990004, 1, 50), (990004, 2, 50);
  select studio into n from public.edition_stock where oeuvre_id = 990004 and copy_set = 'num';
  if n <> 100 then raise exception 'open edition studio %', n; end if;
  perform pg_temp.expect_error($q$insert into edition_run (oeuvre_id, run_no, hc) values (990004, 3, 1)$q$, 'edition_run_over_size');
end $$;

-- Numbering runs across the whole edition, not per run (Pem 2026-11-29: « numbering across the whole edition,
-- across the runs, across the open editions »). A limited 30 printed 20 then 10 numbers 1–30; an open edition
-- keeps counting (run 2 of 50 + 50 holds 51–100); proofs too. Rule 2 stays: a number exists only once printed.
do $$
declare s uuid; x uuid;
begin
  insert into "Oeuvres" ("OeuvreID", "Titre", "statusId", "Catalogué", "NeedsPhotograph", edition_kind, edition_size, edition_ea)
  values (990005, 'Test numérotation', 2, true, false, 'limited', 30, 5);
  insert into edition_run (oeuvre_id, run_no, prints, ea) values (990005, 1, 20, 3);
  insert into work_order (kind, party_id, price_final) values ('sale', 101, 600) returning id into s;
  -- run 1 only: 25 and EA 4 are not printed yet
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (%L, 990005, 'num', 25)$q$, s), 'ord_err_copy_no');
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (%L, 990005, 'ea', 4)$q$, s), 'ord_err_copy_no');
  insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (s, 990005, 'num', 20);
  -- run 2 (10 + 2 EA) continues the numbers: 21–30, EA 4–5
  insert into edition_run (oeuvre_id, run_no, prints, ea) values (990005, 2, 10, 2);
  insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (s, 990005, 'num', 25), (s, 990005, 'num', 30), (s, 990005, 'ea', 5);
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (%L, 990005, 'num', 31)$q$, s), 'ord_err_copy_no');
  -- a number is one copy of the whole edition, whichever run made it
  insert into work_order (kind, party_id, price_final) values ('sale', 103, 200) returning id into x;
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (%L, 990005, 'num', 25)$q$, x), 'ord_err_copy_busy');
  update work_order set status = 'cancelled' where id = x;
  -- run 1 cannot go: 25 and 30 would no longer exist (10 printed)
  perform pg_temp.expect_error($q$delete from edition_run where oeuvre_id = 990005 and run_no = 1$q$, 'edition_run_below_out');
  if (select studio from public.edition_stock where oeuvre_id = 990005 and copy_set = 'num') <> 27 then
    raise exception 'numbering: studio after 3 reserved of 30';
  end if;

  -- open edition 990004 (runs 50 + 50): n° 75 lives in run 2; n° 101 is not printed
  insert into work_order (kind, party_id, price_final) values ('sale', 101, 100) returning id into x;
  insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (x, 990004, 'num', 75);
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (%L, 990004, 'num', 101)$q$, x), 'ord_err_copy_no');
  insert into edition_run (oeuvre_id, run_no, prints) values (990004, 3, 10);
  insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (x, 990004, 'num', 101);
end $$;

-- As a signed-in admin (the copy's seeded pem.stress account, role authenticated + RLS), not as a superuser:
-- the doors the app uses. Found 2026-11-28: the work-row guard failed here (« permission denied for function
-- edition_printed ») — editions_guard_definer.sql.
select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true)
  from auth.users where email = 'pem.stress@example.test';
set local role authenticated;
do $$
declare s uuid; n int;
begin
  if auth.uid() is null then raise exception 'as admin: no seeded pem.stress user on this copy'; end if;
  update "Oeuvres" set edition_size = 30, edition_hc = 2 where "OeuvreID" = 990001;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'as admin: edition update hidden by RLS'; end if;
  insert into edition_run (oeuvre_id, run_no, hc) values (990001, 9, 2);
  insert into work_order (kind, party_id, price_final) values ('sale', 103, 200) returning id into s;
  insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (s, 990001, 'hc', 1);
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (%L, 990001, 'hc', 1)$q$, s), 'ord_err_copy_busy');
  update work_order set status = 'signed' where id = s;
  select reserved into n from public.edition_stock where oeuvre_id = 990001 and copy_set = 'hc';
  if n <> 1 then raise exception 'as admin: HC reserved %', n; end if;
  perform pg_temp.expect_error($q$update "Oeuvres" set "statusId" = 4 where "OeuvreID" = 990001$q$, 'edition_status_studio');
end $$;
reset role;

-- Grants: nothing for anon; the helpers are not callable by a signed-in user.
do $$ begin
  if exists (select 1 from information_schema.role_table_grants where table_name in ('edition_run', 'edition_stock') and grantee = 'anon') then
    raise exception 'grants: anon has a grant';
  end if;
  if has_function_privilege('authenticated', 'public.edition_taken(int, text, uuid)', 'execute') then
    raise exception 'grants: edition_taken callable';
  end if;
  if not has_table_privilege('authenticated', 'public.edition_stock', 'select') then
    raise exception 'grants: edition_stock not readable';
  end if;
  raise notice 'editions: all checks passed';
end $$;

rollback;
