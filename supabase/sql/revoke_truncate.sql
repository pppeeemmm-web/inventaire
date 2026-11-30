-- Revoke TRUNCATE from the browser roles (TODO §2 « Four database rules » n° 1, Pem « fix now » 2026-11-30).
--
-- Live 2026-11-30 (read only): TRUNCATE granted to `authenticated` on 71 tables and to `anon` on 5 (contact_sphere,
-- contact_tag, moment, moment_person, moment_work) — Supabase's default privileges give it to every new table.
-- TRUNCATE skips RLS entirely. The REST API does not offer it, so nothing could use it through the app; this closes it
-- anyway. Nothing in the app, the scripts or any public function uses TRUNCATE as anon / authenticated (checked: no
-- `truncate` in a public function body; the stress seed truncates on the copy as postgres). service_role keeps it.
--
-- Also the default privileges of the role that creates our tables (postgres), so a new table no longer gets it
-- (« revoke first » stays the rule in every new-table file). supabase_admin's defaults are changed only if allowed.

begin;

revoke truncate on all tables in schema public from anon, authenticated, public;

alter default privileges for role postgres in schema public revoke truncate on tables from anon, authenticated;

do $$ begin
  execute 'alter default privileges for role supabase_admin in schema public revoke truncate on tables from anon, authenticated';
exception when insufficient_privilege then
  raise notice 'supabase_admin default privileges left as they are (not allowed for this role)';
end $$;

-- Proof: no base table keeps it. (A view cannot be truncated whatever its grants say; on the Docker copy one view,
-- edition_stock, is owned by supabase_admin and keeps a meaningless TRUNCATE grant that postgres may not revoke.)
-- Checked over pg_class with has_table_privilege, which sees every grant whoever the grantor is.
do $$
declare n int;
begin
  select count(*) into n from pg_class c
   where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
     and (has_table_privilege('anon', c.oid, 'TRUNCATE') or has_table_privilege('authenticated', c.oid, 'TRUNCATE'));
  if n <> 0 then raise exception 'revoke_truncate: % tables still truncatable by a browser role', n; end if;
end $$;

commit;
