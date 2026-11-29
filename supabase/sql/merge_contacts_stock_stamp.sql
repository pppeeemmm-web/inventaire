-- merge_contacts: a Stock line whose supplier is the merged-away contact is marked changed (TODO §1 small fixes,
-- 2026-11-29). Before: the merge set stock_item.supplier_id only, so a Stock card open across the merge kept its
-- old updated_at, passed save_stock_item's stale check and saved the deleted supplier back (« erreur de la base »,
-- a foreign-key failure). Now the same UPDATE also sets updated_at = now(): that card's save is refused as
-- stale and the card reloads the line with the kept supplier.
-- Built from the LIVE body (md5 f9ccb0e39690c2c9ac4d5c4baf1c8248 read 2026-11-29), never from a repo copy:
-- one exact line replaced; anything else differing → nothing changes.
-- Applied only on Pem's own OK; proved on a throwaway copy first (merge_contacts_stock_stamp.test.sql).

do $$
declare
  v_def text;
  v_old text := 'update public.stock_item     set supplier_id     = p_keep where supplier_id     = p_lose;';
  v_new text := 'update public.stock_item     set supplier_id     = p_keep, updated_at = now() where supplier_id     = p_lose;';
begin
  select pg_get_functiondef('public.merge_contacts(integer,integer)'::regprocedure) into v_def;
  if md5(v_def) <> 'f9ccb0e39690c2c9ac4d5c4baf1c8248' then
    raise exception 'merge_contacts: live body differs from the one read on 2026-11-29 (md5 %)', md5(v_def);
  end if;
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'merge_contacts: the stock_item line is not found exactly once';
  end if;
  execute replace(v_def, v_old, v_new);
end;
$$;
