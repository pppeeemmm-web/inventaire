-- A correction of a private Journal entry is readable by the entry's author (TODO §1 data safety, 2026-11-29).
-- Before: Pem's « Corriger » on a team member's private entry inserts a correction with visibility 'private'
-- and author Pem; the select policy lets a reader see a private row only as its author or admin, so the
-- original author saw their uncorrected words for ever (every reader shows « the latest visible correction »,
-- and to them there was none).
-- Now: a reader also sees a correction whose ORIGINAL they wrote. Nothing else widens: a correction of a team
-- entry was already readable (visibility 'team'); no other private row becomes visible.
-- The original's author is read through a definer helper (a policy reading its own table would recurse).
-- Guard: the live policy must be the one read on 2026-11-29, else nothing changes.
-- Applied only on Pem's own OK; test journal_correction_author_read.test.sql on a throwaway copy first.

create or replace function public._journal_entry_author(p_entry bigint)
returns uuid
language sql
stable
security definer
set search_path to ''
as $$
  select e.author_id from public.journal_entry e where e.id = p_entry
$$;

revoke all on function public._journal_entry_author(bigint) from public, anon;
grant execute on function public._journal_entry_author(bigint) to authenticated;

do $$
declare
  v_q text;
begin
  select pg_get_expr(p.polqual, p.polrelid) into v_q
    from pg_policy p
   where p.polrelid = 'public.journal_entry'::regclass and p.polname = 'journal_entry_team_select';
  if v_q is distinct from '(is_team() AND ((visibility = ''team''::text) OR (author_id = ( SELECT auth.uid() AS uid)) OR is_admin()))' then
    raise exception 'journal_entry_team_select differs from the body read on 2026-11-29: %', v_q;
  end if;
end;
$$;

alter policy journal_entry_team_select on public.journal_entry
  using (
    is_team() and (
      visibility = 'team'
      or author_id = (select auth.uid())
      or is_admin()
      or (corrects_id is not null and public._journal_entry_author(corrects_id) = (select auth.uid()))
    )
  );
