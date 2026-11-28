-- Test for editions_pp_bat.sql — Docker stress copy only (it needs editions.sql + editions_guard_definer.sql and the
-- copy's seeded pem.stress account), NEVER live. Everything rolls back.
--   docker cp editions_pp_bat.sql supabase_db_stress:/tmp/ && docker cp editions_pp_bat.test.sql supabase_db_stress:/tmp/
--   MSYS_NO_PATHCONV=1 docker exec -w /tmp supabase_db_stress psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f editions_pp_bat.test.sql
\set ON_ERROR_STOP 1
begin;
\i editions_pp_bat.sql
-- Re-runnable.
\i editions_pp_bat.sql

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

-- As the copy's admin (role authenticated, RLS on).
select set_config('request.jwt.claims', json_build_object('sub', id, 'role', 'authenticated')::text, true)
  from auth.users where email = 'pem.stress@example.test';
set local role authenticated;

insert into public."Oeuvres" ("OeuvreID", "Titre", "statusId", "Catalogué", "NeedsPhotograph", edition_kind, edition_size, edition_ea, edition_pp, edition_bat)
values (990011, 'Test PP BAT', 2, true, false, 'limited', 20, 2, 2, 1);

do $$
declare s uuid; r record;
begin
  if auth.uid() is null then raise exception 'no seeded pem.stress user'; end if;
  -- A. BAT is one at most; PP not negative
  perform pg_temp.expect_error($q$update "Oeuvres" set edition_bat = 2 where "OeuvreID" = 990011$q$, 'oeuvres_edition_proofs_ck');
  perform pg_temp.expect_error($q$update "Oeuvres" set edition_pp = -1 where "OeuvreID" = 990011$q$, 'edition_size_below_printed'); -- the guard refuses first
  -- B. a run with its PP and BAT; more than announced refused
  insert into edition_run (oeuvre_id, run_no, prints, ea, pp, bat) values (990011, 1, 20, 2, 2, 1);
  perform pg_temp.expect_error($q$insert into edition_run (oeuvre_id, run_no, bat) values (990011, 2, 1)$q$, 'edition_run_over_size');
  perform pg_temp.expect_error($q$insert into edition_run (oeuvre_id, run_no, pp) values (990011, 2, 1)$q$, 'edition_run_over_size');
  -- the announced PP can't drop under what is printed
  perform pg_temp.expect_error($q$update "Oeuvres" set edition_pp = 1 where "OeuvreID" = 990011$q$, 'edition_size_below_printed');
  -- C. copies of PP / BAT on orders; another set refused
  insert into work_order (kind, party_id, price_final) values ('sale', 103, 300) returning id into s;
  insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (s, 990011, 'bat', 1), (s, 990011, 'pp', 2);
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (%L, 990011, 'bat', 1)$q$, s), 'ord_err_copy_busy');
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copy_n) values (%L, 990011, 'pp', 3)$q$, s), 'ord_err_copy_no');
  perform pg_temp.expect_error(format($q$insert into work_order_work (order_id, oeuvre_id, copy_set, copies, line_status) values (%L, 990011, 'xx', 1, 'removed')$q$, s), 'work_order_work_copy_ck'); -- an active line is refused earlier (no copies of that set)
  -- D. the counts
  select * into r from public.edition_stock where oeuvre_id = 990011 and copy_set = 'bat';
  if (r.announced, r.printed, r.reserved, r.studio) is distinct from (1, 1, 1, 0) then raise exception 'BAT %', r; end if;
  select * into r from public.edition_stock where oeuvre_id = 990011 and copy_set = 'pp';
  if (r.announced, r.printed, r.reserved, r.studio) is distinct from (2, 2, 1, 1) then raise exception 'PP %', r; end if;
  -- runs can't drop under what is out
  perform pg_temp.expect_error($q$update edition_run set bat = 0 where oeuvre_id = 990011$q$, 'edition_run_below_out');
  -- older sets unchanged
  select * into r from public.edition_stock where oeuvre_id = 990011 and copy_set = 'num';
  if (r.printed, r.studio) is distinct from (20, 20) then raise exception 'num %', r; end if;
  raise notice 'editions_pp_bat: all checks passed';
end $$;
reset role;

rollback;
