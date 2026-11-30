-- `profiles` is no longer readable by everyone (Pem « Yes, all three », 2026-11-30).
--
-- Live 2026-11-30: policy « Public profiles are viewable by everyone. » (select, all roles, `true`) + SELECT granted
-- to anon: anyone on the internet could read the 2 rows (full name, username, role…). The table is a leftover
-- (`profiles.role` is dead, CLAUDE.md); its one reader is the Vault, which reads the signed-in person's own
-- `full_name` on the server (app/atelier/(portal)/vault/actions.ts). Now: each signed-in person reads only their own
-- row; visitors read nothing. The insert / update-own policies stay as they are.

begin;

drop policy if exists "Public profiles are viewable by everyone." on public.profiles;
drop policy if exists profiles_own_read on public.profiles;
create policy profiles_own_read on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

revoke select on public.profiles from anon;

do $$ begin
  if has_any_column_privilege('anon', 'public.profiles', 'select') then
    raise exception 'profiles_private: anon can still read profiles';
  end if;
  if exists (select 1 from pg_policy p where p.polrelid = 'public.profiles'::regclass and p.polcmd in ('r', '*')
             and pg_get_expr(p.polqual, p.polrelid) = 'true') then
    raise exception 'profiles_private: an open read policy is left';
  end if;
end $$;

commit;
