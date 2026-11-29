-- save_contacts_batch: the Contacts batch edit writes all its cards or none (TODO §1 data safety, 2026-11-29).
-- Before: the browser called save_contact once per card and stopped at the first refusal (a private card kept
-- on screen for a team member, a card changed elsewhere): the cards before it were saved, the rest not.
-- Now: one call, one transaction. Each item is the same p as save_contact(p); the first answer that is not
-- {ok} / {unchanged} undoes every card already written in this call and is returned with the card's id.
-- Answers: {ok, saved: n} · {refused | stale | error …, at: <ContactID>} (the save_contact answer, plus `at`).
-- Rules are save_contact's own (team / admin, private card, admin-only keys, stale reads); this wrapper adds
-- none. Invoker: it only calls save_contact, which is definer and checks the caller itself.
-- Execute for authenticated only. Applied only on Pem's own OK; test save_contacts_batch.test.sql first.

create or replace function public.save_contacts_batch(p_items jsonb)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $$
declare
  v_item jsonb;
  v_res jsonb;
  v_n int := 0;
  v_detail text;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    return jsonb_build_object('refused', 'bad_field');
  end if;
  begin
    for v_item in select value from jsonb_array_elements(p_items) loop
      v_res := public.save_contact(v_item);
      if not (coalesce((v_res ->> 'ok')::boolean, false) or coalesce((v_res ->> 'unchanged')::boolean, false)) then
        -- Undo the cards already written in this call: the inner block is rolled back by the raise.
        raise exception using errcode = 'P0001', message = 'save_contacts_batch_refused',
          detail = (v_res || jsonb_build_object('at', v_item -> 'id'))::text;
      end if;
      v_n := v_n + 1;
    end loop;
  exception when sqlstate 'P0001' then
    if sqlerrm = 'save_contacts_batch_refused' then
      get stacked diagnostics v_detail = pg_exception_detail;
      return v_detail::jsonb;
    end if;
    raise;
  end;
  return jsonb_build_object('ok', true, 'saved', v_n);
end
$$;

revoke all on function public.save_contacts_batch(jsonb) from public, anon;
grant execute on function public.save_contacts_batch(jsonb) to authenticated;
