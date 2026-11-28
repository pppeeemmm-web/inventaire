-- Fix for editions.sql — APPLIED 2026-11-28 (Pem: « Apply the fix »), migration `editions_guard_definer`;
-- checked live after (read only): both functions security definer, not executable by authenticated.
-- Found on the Docker copy the same day, saving « Édition limitée 30 + 5 EA » on a work card as the admin:
-- « permission denied for function edition_printed ». The work-row guard (trg_oeuvre_edition_guard) ran as the
-- signed-in user and calls the internal helper edition_printed, whose EXECUTE editions.sql revokes from
-- authenticated. editions.test.sql ran as a superuser and missed it; it now also runs the flows as a team member.
-- Fix: the guard runs as its owner (security definer), like the other edition triggers; the parent-lock trigger
-- too, so it sees every line whatever RLS shows. Bodies unchanged. Nothing else is exposed: the functions are
-- trigger functions, EXECUTE stays revoked.
alter function public.oeuvre_edition_guard() security definer;
alter function public.work_order_edition_parent() security definer;
revoke execute on function public.oeuvre_edition_guard() from public, anon, authenticated;
revoke execute on function public.work_order_edition_parent() from public, anon, authenticated;
-- Check after (read only):
--   select proname, prosecdef from pg_proc where proname in ('oeuvre_edition_guard', 'work_order_edition_parent');  -- both true
