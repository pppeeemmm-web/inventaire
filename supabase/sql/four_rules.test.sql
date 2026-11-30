-- Test for revoke_truncate.sql, work_action_type_restrict.sql, inquiry_door_only.sql, save_expense.sql
-- Throwaway Docker copy only, NEVER live; every write is rolled back:
--   Get-Content supabase/sql/four_rules.test.sql | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
-- Needs the four files applied to the copy first, and the copy's fake accounts (pem.stress = admin, team.stress = team).

begin;

-- 1. TRUNCATE: no browser role holds it any more.
do $$ begin
  assert not has_table_privilege('authenticated', 'public."Oeuvres"', 'truncate'), 'authenticated truncate Oeuvres';
  assert not has_table_privilege('anon', 'public.moment', 'truncate'), 'anon truncate moment';
  assert (select count(*) from pg_class c
           where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
             and (has_table_privilege('anon', c.oid, 'TRUNCATE') or has_table_privilege('authenticated', c.oid, 'TRUNCATE'))) = 0,
         'tables still truncatable';
end $$;

-- 2. Production column: a column with a task is refused by the database; an empty one goes.
do $$
declare t_used bigint; t_empty bigint; w int := (select min("OeuvreID") from public."Oeuvres");
begin
  insert into public.work_action_type (label) values ('test used') returning id into t_used;
  insert into public.work_action_type (label) values ('test empty') returning id into t_empty;
  insert into public.work_action (oeuvre_id, action_type_id) values (w, t_used);
  begin
    delete from public.work_action_type where id = t_used;
    raise exception 'column with a task was deleted';
  exception when foreign_key_violation then null;
  end;
  assert exists (select 1 from public.work_action where action_type_id = t_used), 'task kept';
  delete from public.work_action_type where id = t_empty;
  assert not exists (select 1 from public.work_action_type where id = t_empty), 'empty column deleted';
end $$;

-- 3. inquiry: a visitor and a signed-in account cannot insert; the service role can.
set local role anon;
do $$ begin
  insert into public.inquiry (name, email, message, category, status) values ('x', 'x@example.test', 'x', 'other', 'open');
  raise exception 'anon inserted an inquiry';
exception when insufficient_privilege then null;
end $$;
reset role;
select set_config('request.jwt.claims', '{"sub":"662e8ce3-d817-4a94-b2a7-fe6c09dea6ba","role":"authenticated"}', true);
set local role authenticated;
do $$ begin
  insert into public.inquiry (name, email, message, category, status) values ('x', 'x@example.test', 'x', 'other', 'open');
  raise exception 'authenticated inserted an inquiry';
exception when insufficient_privilege then null;
end $$;
reset role;
set local role service_role;
insert into public.inquiry (name, email, message, category, status) values ('door', 'door@example.test', 'door', 'other', 'open');
reset role;

-- 4. save_expense as the team member: a row without links passes; links are refused and nothing is written.
select set_config('request.jwt.claims', '{"sub":"662e8ce3-d817-4a94-b2a7-fe6c09dea6ba","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r jsonb; n_before int := (select count(*) from public.expense);
begin
  r := public.save_expense(null, '{"date":"2026-03-04","libelle":"team row","montant_ttc":12}'::jsonb);
  assert (r->>'fiscal_year')::int = 2026 and r->>'type' = 'receipt' and (r->>'tva_rate')::numeric = 0, 'team row: ' || r;
  begin
    perform public.save_expense(null, '{"date":"2026-03-04","libelle":"team links","montant_ttc":5}'::jsonb,
      jsonb_build_array(jsonb_build_object('oeuvre_id', (select min("OeuvreID") from public."Oeuvres"))));
    raise exception 'team saved links';
  exception when insufficient_privilege then null;
  end;
  assert (select count(*) from public.expense) = n_before + 1, 'team links: no row written';
end $$;
reset role;

-- 5. save_expense as the admin: row + links in one go; links replaced; a bad link rolls the whole change back.
select set_config('request.jwt.claims', '{"sub":"37ca6725-97d7-400e-beff-f9526dabc19a","role":"authenticated"}', true);
set local role authenticated;
do $$
declare r jsonb; eid bigint; w1 int; w2 int;
begin
  select min("OeuvreID"), max("OeuvreID") into w1, w2 from public."Oeuvres";
  r := public.save_expense(null, '{"date":"2025-12-31","libelle":"admin row","montant_ttc":100,"montant_ht":83.33,"tva_rate":20}'::jsonb,
    jsonb_build_array(jsonb_build_object('oeuvre_id', w1, 'amount', 40), jsonb_build_object('oeuvre_id', w2),
                      jsonb_build_object('oeuvre_id', w1, 'amount', 1)));
  eid := (r->>'id')::bigint;
  assert (r->>'fiscal_year')::int = 2025, 'fiscal year';
  assert (select count(*) from public.expense_oeuvre where expense_id = eid) = 2, 'two links (duplicate dropped)';
  assert (select amount from public.expense_oeuvre where expense_id = eid and oeuvre_id = w1) = 40, 'first amount kept';

  -- change the row, links untouched
  r := public.save_expense(eid, '{"date":"2026-01-02","libelle":"admin row 2","montant_ttc":100}'::jsonb);
  assert (r->>'fiscal_year')::int = 2026 and r->>'libelle' = 'admin row 2', 'changed';
  assert (select count(*) from public.expense_oeuvre where expense_id = eid) = 2, 'links untouched';

  -- a link to a work that does not exist: the whole call fails, the row keeps its old text and links
  begin
    perform public.save_expense(eid, '{"date":"2026-01-02","libelle":"must not stay","montant_ttc":100}'::jsonb,
      '[{"oeuvre_id": 999999999}]'::jsonb);
    raise exception 'bad link accepted';
  exception when foreign_key_violation then null;
  end;
  assert (select libelle from public.expense where id = eid) = 'admin row 2', 'row rolled back';
  assert (select count(*) from public.expense_oeuvre where expense_id = eid) = 2, 'links rolled back';

  -- empty list clears the links
  perform public.save_expense(eid, '{"date":"2026-01-02","libelle":"admin row 2","montant_ttc":100}'::jsonb, '[]'::jsonb);
  assert (select count(*) from public.expense_oeuvre where expense_id = eid) = 0, 'links cleared';

  -- unknown id
  begin
    perform public.save_expense(999999999, '{"date":"2026-01-02","montant_ttc":1}'::jsonb);
    raise exception 'unknown id saved';
  exception when no_data_found then null;
  end;
end $$;
reset role;

-- 6. anon cannot call save_expense
set local role anon;
do $$ begin
  perform public.save_expense(null, '{"date":"2026-01-02","montant_ttc":1}'::jsonb);
  raise exception 'anon called save_expense';
exception when insufficient_privilege then null;
end $$;
reset role;

select 'four_rules.test.sql: all assertions passed' as result;
rollback;
