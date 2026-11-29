-- tab_use — how often each Atelier tab is opened (MasterPlan §5 item 7, FreezeSteps.md step 7; Pem « GO, both SQL OK »
-- 2026-11-29). One row per person per tab per day, a number, nothing else (no times, no pages, no device).
-- Written only by the door bump_tab_use(tab) (definer, team or admin, n + 1). Read by admin only (Overview card
-- « Onglets — 30 jours »). The day is Paris's (as the rest of the app). No insert / update / delete grant: the door is the only writer.

create table if not exists public.tab_use (
  day date not null default ((now() at time zone 'Europe/Paris')::date),
  tab text not null check (tab ~ '^[a-z][a-z-]{0,39}$'),
  user_id uuid not null,
  n integer not null default 1 check (n > 0),
  primary key (day, tab, user_id)
);

comment on table public.tab_use is 'Tab opens per person per day (MasterPlan §5.7). Writer: bump_tab_use(tab) only. Reader: admin.';

alter table public.tab_use enable row level security;

alter table public.tab_use alter column day set default ((now() at time zone 'Europe/Paris')::date);

drop policy if exists tab_use_admin_read on public.tab_use;
create policy tab_use_admin_read on public.tab_use for select to authenticated using ((select public.is_admin()));

revoke all on public.tab_use from public, anon, authenticated;
grant select on public.tab_use to authenticated;

create or replace function public.bump_tab_use(p_tab text)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_n integer;
begin
  if v_uid is null or not (public.is_team() or public.is_admin()) then
    raise exception 'bump_tab_use: team only' using errcode = '42501';
  end if;
  if p_tab is null or p_tab !~ '^[a-z][a-z-]{0,39}$' then
    raise exception 'bump_tab_use: unknown tab %', p_tab using errcode = '22023';
  end if;
  insert into public.tab_use as t (day, tab, user_id, n)
  values ((now() at time zone 'Europe/Paris')::date, p_tab, v_uid, 1)
  on conflict (day, tab, user_id) do update set n = t.n + 1
  returning t.n into v_n;
  return v_n;
end;
$$;

comment on function public.bump_tab_use(text) is 'The one door to tab_use: n + 1 for (today in Paris, tab, caller). Team or admin. Returns the new n.';

revoke all on function public.bump_tab_use(text) from public, anon;
grant execute on function public.bump_tab_use(text) to authenticated;
