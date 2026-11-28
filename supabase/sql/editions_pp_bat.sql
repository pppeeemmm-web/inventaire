-- Editions: two more copy sets — PP and BAT. APPLIED 2026-11-29 (Pem « yes »), migration `editions_pp_bat`; checked live after: 4 columns, guard definer, no anon grant, helper closed.
-- PP = épreuve d'imprimeur (the printer's proof); BAT = bon à tirer (the one proof the artist approves before the run). Pem 2026-11-29: « yes » to adding them.
-- Builds on editions.sql + editions_guard_definer.sql (both live 2026-11-28). Proof: editions_pp_bat.test.sql
-- on the Docker copy (rolled back).
--
--   A. Oeuvres.edition_pp, edition_bat (announced counts; BAT at most 1); the edition check covers them.
--   B. edition_run.pp, bat (made in that run).
--   C. work_order_work.copy_set accepts 'pp' and 'bat'.
--   D. edition_printed, oeuvre_edition_guard, edition_run_check, view edition_stock: the two sets added.
--      Same bodies otherwise; the guard stays security definer.
-- Re-runnable. No begin / commit: apply_migration runs it as one transaction.

-- ── A ──
alter table public."Oeuvres"
  add column if not exists edition_pp int,
  add column if not exists edition_bat int;
comment on column public."Oeuvres".edition_pp is 'Printer''s proofs announced (PP, épreuves d''imprimeur). Null = none. editions_pp_bat.sql';
comment on column public."Oeuvres".edition_bat is 'Bon à tirer announced (BAT): 1 or none. editions_pp_bat.sql';

alter table public."Oeuvres" drop constraint if exists oeuvres_edition_ck;
alter table public."Oeuvres" add constraint oeuvres_edition_ck check ((
  (edition_kind is null and edition_size is null and edition_ea is null and edition_hc is null
     and edition_pp is null and edition_bat is null)
  or (edition_kind = 'limited' and coalesce(edition_size, 0) >= 1)
  or (edition_kind = 'open' and edition_size is null)
) is true);
alter table public."Oeuvres" drop constraint if exists oeuvres_edition_proofs_ck;
alter table public."Oeuvres" add constraint oeuvres_edition_proofs_ck check (
  coalesce(edition_ea, 0) >= 0 and coalesce(edition_hc, 0) >= 0 and coalesce(edition_pp, 0) >= 0
  and coalesce(edition_bat, 0) between 0 and 1
);

-- ── B ──
alter table public.edition_run
  add column if not exists pp int not null default 0 check (pp >= 0),
  add column if not exists bat int not null default 0 check (bat >= 0);

-- ── C ──
alter table public.work_order_work drop constraint if exists work_order_work_copy_ck;
alter table public.work_order_work add constraint work_order_work_copy_ck check (
  copies >= 1
  and (copy_set is null or copy_set in ('num', 'ea', 'hc', 'pp', 'bat'))
  and (copy_n is null or (copy_set is not null and copy_n >= 1 and copies = 1))
  and (copy_set is not null or (copy_n is null and copies = 1))
);
comment on column public.work_order_work.copy_set is 'Edition line: num | ea | hc | pp | bat (null on a unique work). editions.sql, editions_pp_bat.sql';

-- ── D ──
create or replace function public.edition_printed(p_oeuvre int, p_set text)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(case p_set when 'num' then prints when 'ea' then ea when 'hc' then hc
                                 when 'pp' then pp when 'bat' then bat else 0 end), 0)::int
    from edition_run where oeuvre_id = p_oeuvre
$$;
revoke execute on function public.edition_printed(int, text) from public, anon, authenticated;

create or replace function public.oeuvre_edition_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  became boolean := new.edition_kind is not null and (tg_op = 'INSERT' or old.edition_kind is null);
begin
  if tg_op = 'UPDATE' and old.edition_kind is not null and new.edition_kind is null then
    if exists (select 1 from edition_run where oeuvre_id = new."OeuvreID")
       or exists (select 1 from work_order_work where oeuvre_id = new."OeuvreID" and copy_set is not null) then
      raise exception 'edition_has_copies' using errcode = '23514',
        detail = 'An edition with runs or copies on orders stays an edition.';
    end if;
  end if;
  if new.edition_kind is null then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('work_order_line'), new."OeuvreID");
  if new."statusId" not in (1, 2, 3, 9, 10)
     or coalesce(new."ContactID", 13) <> 13 or coalesce(new."LocalisationID", 13) <> 13 then
    raise exception 'edition_status_studio' using errcode = '23514',
      detail = 'An edition stays in the studio (en production / disponible / archive); its copies are sold, lent or given.';
  end if;
  if became and tg_op = 'UPDATE' and exists (
    select 1 from work_order_work l join work_order o on o.id = l.order_id
     where l.oeuvre_id = new."OeuvreID" and l.line_status <> 'removed' and o.status <> 'cancelled'
  ) then
    raise exception 'edition_has_orders' using errcode = '23514',
      detail = 'A work already on an order cannot become an edition; make the edition its own entry.';
  end if;
  if tg_op = 'UPDATE' and (
       (new.edition_kind = 'limited' and new.edition_size < edition_printed(new."OeuvreID", 'num'))
    or coalesce(new.edition_ea, 0) < edition_printed(new."OeuvreID", 'ea')
    or coalesce(new.edition_hc, 0) < edition_printed(new."OeuvreID", 'hc')
    or coalesce(new.edition_pp, 0) < edition_printed(new."OeuvreID", 'pp')
    or coalesce(new.edition_bat, 0) < edition_printed(new."OeuvreID", 'bat')
  ) then
    raise exception 'edition_size_below_printed' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists trg_oeuvre_edition_guard on public."Oeuvres";
create trigger trg_oeuvre_edition_guard
  before insert or update of edition_kind, edition_size, edition_ea, edition_hc, edition_pp, edition_bat, "statusId", "ContactID", "LocalisationID"
  on public."Oeuvres" for each row execute function public.oeuvre_edition_guard();
revoke execute on function public.oeuvre_edition_guard() from public, anon, authenticated;

create or replace function public.edition_run_check()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  w int := coalesce(new.oeuvre_id, old.oeuvre_id);
  e record;
  s text;
begin
  perform pg_advisory_xact_lock(hashtext('work_order_line'), w);
  if tg_op = 'UPDATE' and new.oeuvre_id <> old.oeuvre_id then
    raise exception 'edition_run_moved' using errcode = '23514';
  end if;
  select edition_kind, edition_size, edition_ea, edition_hc, edition_pp, edition_bat into e from "Oeuvres" where "OeuvreID" = w;
  if tg_op <> 'DELETE' and e.edition_kind is null then
    raise exception 'edition_run_not_edition' using errcode = '23514';
  end if;
  if (e.edition_kind = 'limited' and edition_printed(w, 'num') > e.edition_size)
     or edition_printed(w, 'ea') > coalesce(e.edition_ea, 0)
     or edition_printed(w, 'hc') > coalesce(e.edition_hc, 0)
     or edition_printed(w, 'pp') > coalesce(e.edition_pp, 0)
     or edition_printed(w, 'bat') > coalesce(e.edition_bat, 0) then
    raise exception 'edition_run_over_size' using errcode = '23514';
  end if;
  foreach s in array array['num', 'ea', 'hc', 'pp', 'bat'] loop
    if edition_taken(w, s) > edition_printed(w, s)
       or exists (select 1 from work_order_work l join work_order o on o.id = l.order_id
                   where l.oeuvre_id = w and l.copy_set = s and l.copy_n > edition_printed(w, s)
                     and l.line_status in ('active', 'sold', 'given') and o.status <> 'cancelled') then
      raise exception 'edition_run_below_out' using errcode = '23514',
        detail = 'More copies are sold or out than the runs would leave.';
    end if;
  end loop;
  return null;
end;
$$;
revoke execute on function public.edition_run_check() from public, anon, authenticated;

create or replace view public.edition_stock with (security_invoker = true) as
select w."OeuvreID" as oeuvre_id, s.copy_set,
       case s.copy_set when 'num' then w.edition_size when 'ea' then w.edition_ea when 'hc' then w.edition_hc
                       when 'pp' then w.edition_pp else w.edition_bat end as announced,
       coalesce(r.printed, 0)::int as printed,
       coalesce(x.sold, 0)::int as sold,
       coalesce(x.given, 0)::int as given,
       coalesce(x.reserved, 0)::int as reserved,
       coalesce(c.out_n, 0)::int as out_n,
       (coalesce(r.printed, 0) - coalesce(x.sold, 0) - coalesce(x.given, 0) - coalesce(x.reserved, 0) - coalesce(c.out_n, 0))::int as studio
  from public."Oeuvres" w
  cross join (values ('num'), ('ea'), ('hc'), ('pp'), ('bat')) as s(copy_set)
  left join lateral (
    select sum(case s.copy_set when 'num' then prints when 'ea' then ea when 'hc' then hc when 'pp' then pp else bat end) as printed
      from public.edition_run where oeuvre_id = w."OeuvreID") r on true
  left join lateral (
    select sum(l.copies) filter (where o.kind = 'sale' and o.status in ('paid', 'delivered')) as sold,
           sum(l.copies) filter (where o.kind = 'gift' and o.status = 'handed_over') as given,
           sum(l.copies) filter (where (o.kind = 'sale' and o.status in ('draft', 'signed', 'deposit_paid'))
                                    or (o.kind = 'gift' and o.status in ('draft', 'signed'))) as reserved
      from public.work_order_work l join public.work_order o on o.id = l.order_id
     where l.oeuvre_id = w."OeuvreID" and l.copy_set = s.copy_set and l.line_status in ('active', 'sold', 'given')) x on true
  left join lateral (
    select sum(greatest(0, h.held - coalesce(ch.sold_out, 0))) as out_n
      from (select l.order_id, sum(l.copies) as held
              from public.work_order_work l join public.work_order o on o.id = l.order_id
             where l.oeuvre_id = w."OeuvreID" and l.copy_set = s.copy_set and l.line_status = 'active'
               and o.kind in ('consignment', 'loan', 'entrusted') and o.status not in ('closed', 'cancelled')
             group by l.order_id) h
      left join lateral (
        select sum(l2.copies) as sold_out
          from public.work_order_work l2 join public.work_order o2 on o2.id = l2.order_id
         where o2.parent_order_id = h.order_id and o2.status <> 'cancelled'
           and l2.oeuvre_id = w."OeuvreID" and l2.copy_set = s.copy_set and l2.line_status in ('active', 'sold', 'given')) ch on true) c on true
 where w.edition_kind is not null
   and (s.copy_set = 'num'
        or coalesce(case s.copy_set when 'ea' then w.edition_ea when 'hc' then w.edition_hc
                                    when 'pp' then w.edition_pp else w.edition_bat end, 0) > 0
        or coalesce(r.printed, 0) > 0);
revoke all on public.edition_stock from anon;
grant select on public.edition_stock to authenticated;
grant select on public.edition_stock to service_role;

-- Checks after applying (read only):
--   select column_name from information_schema.columns where table_name in ('Oeuvres', 'edition_run') and column_name in ('edition_pp', 'edition_bat', 'pp', 'bat');  -- 4
--   select prosecdef from pg_proc where proname = 'oeuvre_edition_guard';  -- true
