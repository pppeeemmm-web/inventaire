-- cancel_work_order: an order's « Annuler » in ONE transaction (TODO §1 data safety, 2026-11-29).
-- Before (cancelWorkOrder, orders-actions.ts): the step was set to 'cancelled' first, then each reserved work
-- was released one by one. While the order read 'cancelled', the one-open-line guard
-- (order_race_guards.sql, work_order_line_one_open) let another sale / gift open a line on the same work;
-- if a later work refused to move, the app put the order back to its old step — two open lines on one work.
-- Now: the step and every work move happen together, or nothing happens. The order row is locked first, so
-- a second « Annuler » or a step landing meanwhile waits and then finds the status changed (« step »).
-- Same moves as before: a signed sale's works still reserved (statusId 4) for this buyer go back to
-- « Disponible » (2) at Pem's (contact 13), or « Consigné » (7) when a gallery still holds them; AcheteurID
-- cleared, is_paid false; edition masters (edition_kind set) are left alone, as uniqueWorkIds did.
-- The side effects (log line, shipments, reminders, calendar) stay in the app, after this answers ok.
-- Answers: {ok, released: [ids]} · {refused: forbidden | not_found | step}. A refused work move raises
-- (its own error text) and rolls everything back.
-- Invoker: RLS applies as the caller, as the app's writes did. Applied only on Pem's own OK; test
-- cancel_work_order.test.sql on a throwaway copy first.

create or replace function public.cancel_work_order(p_order uuid, p_from text)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $$
declare
  v_kind text;
  v_status text;
  v_party int;
  v_released int[];
begin
  if not (public.is_admin() or public.is_team()) then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  select o.kind, o.status, o.party_id into v_kind, v_status, v_party
    from public.work_order o where o.id = p_order for update;
  if not found then
    return jsonb_build_object('refused', 'not_found');
  end if;
  if v_status is distinct from p_from then
    return jsonb_build_object('refused', 'step');
  end if;

  update public.work_order set status = 'cancelled' where id = p_order;

  if v_kind = 'sale' and p_from <> 'draft' then
    with moved as (
      update public."Oeuvres" w
         set "statusId" = case when w."LocalisationID" is not null and w."LocalisationID" <> 13 then 7 else 2 end,
             "AcheteurID" = null,
             is_paid = false
       where w."OeuvreID" in (select l.oeuvre_id from public.work_order_work l where l.order_id = p_order)
         and w."statusId" = 4
         and w."AcheteurID" = v_party
         and w.edition_kind is null
      returning w."OeuvreID"
    )
    select coalesce(array_agg("OeuvreID" order by "OeuvreID"), '{}') into v_released from moved;
  end if;

  return jsonb_build_object('ok', true, 'released', to_jsonb(coalesce(v_released, '{}'::int[])));
end
$$;

revoke all on function public.cancel_work_order(uuid, text) from public, anon;
grant execute on function public.cancel_work_order(uuid, text) to authenticated;
