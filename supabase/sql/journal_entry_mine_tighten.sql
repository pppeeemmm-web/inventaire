-- Tighten journal_correction_author_read.sql (applied live 2026-11-29). The Supabase security advisor flags its
-- helper `_journal_entry_author(id)`: any signed-in TEAM account can call it by RPC and read who wrote any entry id
-- (an auth user id). Replace it with `_journal_entry_mine(id)`: only « did I write it? » (true / false), so the
-- policy keeps the same meaning and nothing about another person can be read.
-- NOT applied — waits for Pem's own OK (it was not on the five-file list).

create or replace function public._journal_entry_mine(p_entry bigint)
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select exists (select 1 from public.journal_entry e where e.id = p_entry and e.author_id = (select auth.uid()))
$$;

revoke all on function public._journal_entry_mine(bigint) from public, anon;
grant execute on function public._journal_entry_mine(bigint) to authenticated;

alter policy journal_entry_team_select on public.journal_entry
  using (
    is_team() and (
      visibility = 'team'
      or author_id = (select auth.uid())
      or is_admin()
      or (corrects_id is not null and public._journal_entry_mine(corrects_id))
    )
  );

drop function public._journal_entry_author(bigint);
