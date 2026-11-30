-- The public enquiry is written by its server door only (TODO §2 « Four database rules » n° 2, Pem « fix now »
-- 2026-11-30).
--
-- Live 2026-11-30: `anon` and `authenticated` hold INSERT on `inquiry` with policies `inquiry_anon_insert` /
-- `inquiry_authenticated_insert` (kit token empty), so anyone could insert rows through the REST API and skip the
-- checks of `sendEnquiry` (app/enquiry/actions.ts: lengths, email shape, category, ids). Both writers now use the
-- service role after their checks (`sendEnquiry`, and `sendKitEnquiry` in app/c/[token]/actions.ts already did), so the
-- browser roles lose INSERT and the two insert policies go. `anon` also loses SELECT (no anon read policy: it read
-- nothing). The team keeps its read / update policies; `authenticated` keeps SELECT / UPDATE / DELETE for them.
--
-- ORDER: apply only once the code where `sendEnquiry` uses the service role is deployed (x-build-sha), or the
-- public form stops saving.

begin;

drop policy if exists inquiry_anon_insert on public.inquiry;
drop policy if exists inquiry_authenticated_insert on public.inquiry;
revoke insert on public.inquiry from anon, authenticated, public;
revoke select on public.inquiry from anon;

do $$ begin
  if has_any_column_privilege('anon', 'public.inquiry', 'insert')
     or has_any_column_privilege('authenticated', 'public.inquiry', 'insert') then
    raise exception 'inquiry_door_only: a browser role can still insert';
  end if;
end $$;

commit;
