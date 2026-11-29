-- Live bug 2026-11-29: a save of a work held by Pem (LocalisationID 13) placed in a zone / furniture / box fails with
-- « permission denied for function place_in_studio ». equipment_place_rules.sql revoked place_in_studio from
-- authenticated (principle 4: helpers are not callable); works_in_boxes.sql then called it from the trigger function
-- oeuvre_location_by_stage, which ran as the caller (SECURITY INVOKER). saveWork writes the whole row back, so even a
-- title-only save fires the trigger.
-- Fix: the trigger function runs as its owner (the rule lives in the database, principle 1). Body unchanged (md5 guard).
-- A trigger function cannot be called through the API; execute is revoked anyway.
do $$
begin
  if md5((select prosrc from pg_proc where oid = 'public.oeuvre_location_by_stage()'::regprocedure))
     <> '3cd8e7ce8dfd994b894d0a145d54367f' then
    raise exception 'oeuvre_location_by_stage body changed since 2026-11-29 — re-read live before applying';
  end if;
end $$;
alter function public.oeuvre_location_by_stage() security definer;
revoke all on function public.oeuvre_location_by_stage() from public, anon, authenticated;
