-- Throwaway only: createdb lbs_test; psql -d lbs_test -v ON_ERROR_STOP=1 -f location_by_stage_definer.test.sql
\i works_in_boxes.test.sql
revoke all on function public.place_in_studio(bigint) from public, anon, authenticated;
grant select, insert, update on public."Oeuvres", public.place, public.contact_place to authenticated;
insert into public."Oeuvres" values (950, 'before', 3, true, false, null, 13, 4, null);
-- The bug, as a signed-in member: a title-only full-row save fails.
set role authenticated;
do $$ begin
  begin
    update public."Oeuvres" set "Titre" = 'x', "statusId" = 3, place_id = 4 where "OeuvreID" = 950;
    raise exception 'expected the bug';
  exception when insufficient_privilege then raise notice 'bug reproduced: %', sqlerrm; end;
end $$;
reset role;
\i location_by_stage_definer.sql
set role authenticated;
update public."Oeuvres" set "Titre" = 'after', "statusId" = 3, place_id = 4 where "OeuvreID" = 950;
do $$ begin
  assert (select "Titre" from public."Oeuvres" where "OeuvreID" = 950) = 'after', 'save works';
  assert (select place_id from public."Oeuvres" where "OeuvreID" = 950) = 4, 'box kept';
  assert not has_function_privilege('authenticated', 'public.place_in_studio(bigint)', 'execute'), 'helper still closed';
  assert not has_function_privilege('authenticated', 'public.oeuvre_location_by_stage()', 'execute'), 'trigger fn closed';
  raise notice 'location_by_stage_definer.test.sql: all checks passed';
end $$;
reset role;
