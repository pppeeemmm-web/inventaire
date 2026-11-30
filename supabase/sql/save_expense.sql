-- An expense and its work links are saved in one transaction (TODO §2 « Four database rules » n° 4, Pem « fix now »
-- 2026-11-30).
--
-- Before: `saveExpense` (app/atelier/(portal)/fiscal/expense-actions.ts) saved the row, then the Fiscal form called
-- `setExpenseWorkLinks` (cost-actions.ts), which deleted and re-inserted `expense_oeuvre` rows: a failure in the second
-- step left the expense with no links, or with none of the new ones, and nothing said so.
-- Now one door `save_expense(p_id, p, p_links)`: the row and (when p_links is given) its links, all or nothing.
--
-- SECURITY INVOKER: the caller's RLS applies as before — `expense: team all` (is_team()), `expense_oeuvre_admin_all`
-- (is_admin()). p_links null = links untouched (a team member's save never sends them). The JS door keeps its input
-- checks; fiscal_year is the year of the date (as the door set it). Returns the saved row as jsonb.
-- Additive: the old two-step code keeps working until the new code is deployed.

begin;

create or replace function public.save_expense(p_id bigint, p jsonb, p_links jsonb default null)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_row public.expense;
  v_date date := (p->>'date')::date;
begin
  if not public.is_team() then
    raise exception 'save_expense: team only' using errcode = '42501';
  end if;
  if v_date is null then
    raise exception 'save_expense: date required' using errcode = '22023';
  end if;
  if p_links is not null and jsonb_typeof(p_links) <> 'array' then
    raise exception 'save_expense: links must be an array' using errcode = '22023';
  end if;
  if p_links is not null and not public.is_admin() then
    raise exception 'save_expense: work links are admin only' using errcode = '42501';
  end if;

  if p_id is null then
    insert into public.expense (date, fiscal_year, libelle, category, type, contact_id,
                                montant_ht, tva_rate, montant_ttc, notes, receipt_ref)
    values (v_date, extract(year from v_date)::int, p->>'libelle', p->>'category', coalesce(p->>'type', 'receipt'),
            (p->>'contact_id')::int, (p->>'montant_ht')::numeric, coalesce((p->>'tva_rate')::numeric, 0),
            (p->>'montant_ttc')::numeric, p->>'notes', p->>'receipt_ref')
    returning * into v_row;
  else
    update public.expense set
      date = v_date, fiscal_year = extract(year from v_date)::int,
      libelle = p->>'libelle', category = p->>'category', type = coalesce(p->>'type', 'receipt'),
      contact_id = (p->>'contact_id')::int, montant_ht = (p->>'montant_ht')::numeric,
      tva_rate = coalesce((p->>'tva_rate')::numeric, 0), montant_ttc = (p->>'montant_ttc')::numeric,
      notes = p->>'notes', receipt_ref = p->>'receipt_ref'
    where id = p_id
    returning * into v_row;
    if not found then
      raise exception 'save_expense: expense % not found', p_id using errcode = 'P0002';
    end if;
  end if;

  if p_links is not null then
    delete from public.expense_oeuvre where expense_id = v_row.id;
    insert into public.expense_oeuvre (expense_id, oeuvre_id, amount)
    select v_row.id, (l->>'oeuvre_id')::int, (l->>'amount')::numeric
      from jsonb_array_elements(p_links) l
    on conflict (expense_id, oeuvre_id) do nothing;
  end if;

  return to_jsonb(v_row);
end $$;

revoke all on function public.save_expense(bigint, jsonb, jsonb) from public, anon;
grant execute on function public.save_expense(bigint, jsonb, jsonb) to authenticated, service_role;

commit;
