-- Test for moment_work_added.sql — run on a throwaway Postgres only, NEVER on live:
--   psql -v ON_ERROR_STOP=1 -f moment_work_added.test.sql   (from supabase/sql/)
-- Builds the live shapes the file touches (moment, moment_work, Oeuvres, nodes, read live 2026-11-28: columns,
-- the kind check, the (source, external_id) unique index, the cascades), loads the file, then checks each rule.
-- Any failed check raises an error.
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;

drop table if exists public.moment_work, public.moment, public.nodes, public."Oeuvres" cascade;
create table public."Oeuvres" ("OeuvreID" int primary key, created_by uuid, deleted_at timestamptz);
create table public.nodes (node_type text, source_pk text, created_at timestamptz);
create table public.moment (
  id bigserial primary key, happened_on date, precision text, kind text, channel text, summary text,
  is_private boolean default false, document_id uuid, source text, external_id text,
  corrects_id bigint references public.moment(id) on delete set null,
  replaced_by bigint references public.moment(id) on delete set null,
  created_by uuid, created_at timestamptz default now(),
  constraint moment_kind_check check (kind = any (array['call','studio_visit','meeting','mail_in','mail_out','introduction','press','thanks','other'])),
  constraint moment_precision_check check (precision = any (array['day','month','year'])),
  constraint moment_summary_check check (length(summary) <= 4000)
);
create unique index moment_source_external_uniq on public.moment (source, external_id) where source is not null and external_id is not null;
create table public.moment_work (
  moment_id bigint references public.moment(id) on delete cascade,
  oeuvre_id int references public."Oeuvres"("OeuvreID") on delete cascade,
  primary key (moment_id, oeuvre_id)
);

-- Before the file: the one-off's sources. 10 and 11 added by a person after 12 Nov, 12 by a person before,
-- 13 by a script (no created_by), 14 deleted (in the bin).
insert into public."Oeuvres" values
  (10, gen_random_uuid(), null), (11, gen_random_uuid(), null), (12, gen_random_uuid(), null),
  (13, null, null), (14, gen_random_uuid(), now());
insert into public.nodes values
  ('oeuvre', '10', '2026-11-22 10:00+01'), ('oeuvre', '11', '2026-11-24 23:30+01'), ('oeuvre', '12', '2026-11-01 10:00+01'),
  ('oeuvre', '13', '2026-11-22 10:00+01'), ('oeuvre', '14', '2026-11-22 10:00+01');
-- A moment written by hand before (save_moment's kinds still accepted).
insert into public.moment (happened_on, precision, kind, summary) values ('2026-11-20', 'day', 'call', 'x');

\i moment_work_added.sql
-- Re-runnable: a second run writes nothing more.
\i moment_work_added.sql

do $$
declare n int; d date;
begin
  -- D. one-off: 10 and 11 only, dated their Paris day; 11 at 23:30 Paris stays the 24th.
  select count(*) into n from public.moment where kind = 'work_added';
  if n <> 2 then raise exception 'one-off: expected 2 moments, got %', n; end if;
  select happened_on into d from public.moment where external_id = '11';
  if d <> date '2026-11-24' then raise exception 'one-off: work 11 dated %, expected 2026-11-24', d; end if;
  select count(*) into n from public.moment_work mw join public.moment m on m.id = mw.moment_id where m.kind = 'work_added';
  if n <> 2 then raise exception 'one-off: expected 2 links, got %', n; end if;
end $$;

-- B. A machine insert (no auth.uid()) writes no moment.
insert into public."Oeuvres" values (20, null, null);
-- B. A person's insert writes one moment + its link, dated today in Paris.
select set_config('test.uid', '00000000-0000-0000-0000-000000000001', false);
insert into public."Oeuvres" values (21, '00000000-0000-0000-0000-000000000001', null);
do $$
declare n int;
begin
  if exists (select 1 from public.moment where external_id = '20') then raise exception 'machine insert wrote a moment'; end if;
  select count(*) into n from public.moment m join public.moment_work mw on mw.moment_id = m.id and mw.oeuvre_id = 21
   where m.kind = 'work_added' and m.happened_on = (now() at time zone 'Europe/Paris')::date
     and m.created_by = '00000000-0000-0000-0000-000000000001';
  if n <> 1 then raise exception 'person insert: expected 1 moment linked to 21, got %', n; end if;
end $$;

-- A. save_moment's kinds still pass; an unknown kind is still refused.
insert into public.moment (happened_on, precision, kind, summary) values ('2026-11-28', 'day', 'meeting', 'y');
do $$ begin
  begin
    insert into public.moment (happened_on, precision, kind, summary) values ('2026-11-28', 'day', 'nonsense', 'z');
    raise exception 'unknown kind accepted';
  exception when check_violation then null;
  end;
end $$;

-- E. A work_added moment cannot be replaced or re-kinded; other moments still can.
do $$
declare v bigint; other bigint;
begin
  select id into v from public.moment where external_id = '21';
  select id into other from public.moment where kind = 'meeting';
  begin
    update public.moment set replaced_by = other where id = v;
    raise exception 'work_added moment replaced';
  exception when raise_exception then
    if sqlerrm not like 'moment_work_added_locked%' then raise; end if;
  end;
  begin
    update public.moment set kind = 'other' where id = v;
    raise exception 'work_added moment re-kinded';
  exception when raise_exception then
    if sqlerrm not like 'moment_work_added_locked%' then raise; end if;
  end;
  update public.moment set replaced_by = v where id = other; -- a normal moment: allowed
end $$;

-- C. A purged work takes its moment with it (and the link, by cascade); others stay.
delete from public."Oeuvres" where "OeuvreID" = 10;
do $$
declare n int;
begin
  if exists (select 1 from public.moment where external_id = '10') then raise exception 'purge left the moment'; end if;
  select count(*) into n from public.moment where kind = 'work_added';
  if n <> 2 then raise exception 'purge: expected 2 work_added moments left (11, 21), got %', n; end if;
end $$;

-- Grants: the trigger functions are not callable from outside.
do $$ begin
  if has_function_privilege('authenticated', 'public.moment_on_work_added()', 'execute') then raise exception 'authenticated can call moment_on_work_added'; end if;
  if has_function_privilege('anon', 'public.moment_on_work_purged()', 'execute') then raise exception 'anon can call moment_on_work_purged'; end if;
end $$;

select 'moment_work_added.test.sql: all checks passed' as result;
