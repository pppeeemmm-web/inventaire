-- Editions (R6 part 2, CatalogueGaps §B) — APPLIED 2026-11-28 (Pem: « Apply editions.sql »), migration `editions`;
-- checked live after (read only): 4 + 3 columns, new unique in / old out, 0 anon grants, 4 triggers, helpers not callable.
-- Design: docs/archive/design/2026-11-28/Editions.md. Proof: editions.test.sql (Docker copy, rolled back).
-- Read live 2026-11-28 (Supabase, read only): work_order_line_one_open, work_order_after_step,
-- oeuvre_holder_check, oeuvre_order_exists (same md5 as the Docker copy), work_order_work constraints
-- (UNIQUE (order_id, oeuvre_id)), work_order checks, grants. Live data: 9 orders, 9 lines, 0 editions.
--
-- Pem 2026-11-28: « Build now. » Per copy: « if we can know, we track. If we don't, we go by the
-- reseller. The counts, therefore. »
--
-- Shape (one catalogue entry per edition, R6 Q7):
--   A. Oeuvres.edition_kind / edition_size / edition_ea / edition_hc — the work row IS the edition.
--      Master work(s): tblrelations « derived_from » (exists, many allowed) — no column.
--   B. edition_run — one row per printing (Pem 2026-11-19: « a new run when the stock is gone »):
--      prints / EA / HC made that day, printer, the « Lancement d'édition » event. Run cost = an
--      expense on the edition (expense_oeuvre, exists).
--   C. work_order_work.copy_set ('num' | 'ea' | 'hc'), copy_n (the number, when known), copies (how
--      many on the line: 1 for a numbered copy, n for « 10 to the gallery, numbers not known »).
--      The (order, work) unique becomes (order, work, set, number), nulls not distinct.
--   D. Internal helpers (definer, not callable from outside): printed / taken from the studio /
--      held by a custody order.
--   E. work_order_line_one_open: unchanged for a unique work; for an edition, a copy number is used
--      once, and a line takes no more copies than the studio (or the reseller's order) holds.
--   F. work_order_after_step: a sold copy never closes the reseller's whole line.
--   G. Oeuvres guard: an edition stays in the studio's statuses (1 / 2 / 3, or 9 / 10 by constat),
--      owned and held by Pem; its copies carry the sales. Size never below what is printed.
--   H. edition_run guard: caps (size, EA, HC), never fewer printed than are out or sold.
--   I. work_order guard: an order's parent (the reseller's consignment) is fixed once it has copies.
--   J. View edition_stock (security invoker): per edition and set — printed, sold, given, reserved,
--      out (with resellers, lenders, craftsmen), in the studio. The card and lists read it.
--
-- Re-runnable. Additive except E/F (function bodies replaced) and the unique swap in C.
-- No begin / commit here: apply_migration runs it as one transaction; the test wraps it and rolls back.


-- ── A. The edition on its work row ──────────────────────────────────────────────────────────────
alter table public."Oeuvres"
  add column if not exists edition_kind text,
  add column if not exists edition_size int,
  add column if not exists edition_ea int,
  add column if not exists edition_hc int;

comment on column public."Oeuvres".edition_kind is
  'Edition (multiple): limited | open; null = a unique work. Copies leave through order lines (copy_set / copy_n / copies). editions.sql';
comment on column public."Oeuvres".edition_size is 'Limited edition: numbered prints announced (« 30 »). Null for open.';
comment on column public."Oeuvres".edition_ea is 'Artist''s proofs announced (EA). Null = none.';
comment on column public."Oeuvres".edition_hc is 'Hors commerce proofs announced (HC). Null = none.';

alter table public."Oeuvres" drop constraint if exists oeuvres_edition_ck;
alter table public."Oeuvres" add constraint oeuvres_edition_ck check ((
  (edition_kind is null and edition_size is null and edition_ea is null and edition_hc is null)
  or (edition_kind = 'limited' and coalesce(edition_size, 0) >= 1)
  or (edition_kind = 'open' and edition_size is null)
) is true);
alter table public."Oeuvres" drop constraint if exists oeuvres_edition_proofs_ck;
alter table public."Oeuvres" add constraint oeuvres_edition_proofs_ck check (
  coalesce(edition_ea, 0) >= 0 and coalesce(edition_hc, 0) >= 0
);

-- ── B. Runs ─────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.edition_run (
  id bigint generated always as identity primary key,
  oeuvre_id int not null references public."Oeuvres"("OeuvreID") on delete cascade,
  run_no int not null check (run_no >= 1),
  made_on date,
  prints int not null default 0 check (prints >= 0),
  ea int not null default 0 check (ea >= 0),
  hc int not null default 0 check (hc >= 0),
  printer_id int references public."Contact"("ContactID") on delete set null,
  process_id uuid references public.suivi_process(id) on delete set null,
  note text check (note is null or length(note) <= 2000),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (oeuvre_id, run_no)
);
comment on table public.edition_run is
  'One printing of an edition: copies made that day (numbered / EA / HC), printer, its « Lancement d''édition » event. Stock = sum of runs. editions.sql';
create index if not exists edition_run_process_idx on public.edition_run (process_id) where process_id is not null;

alter table public.edition_run enable row level security;
drop policy if exists "edition_run: team all" on public.edition_run;
create policy "edition_run: team all" on public.edition_run
  for all to authenticated using (public.is_team()) with check (public.is_team());
revoke all on public.edition_run from anon;
revoke all on public.edition_run from authenticated;
grant select, insert, update, delete on public.edition_run to authenticated;
grant all on public.edition_run to service_role;

-- ── C. Copies on order lines ────────────────────────────────────────────────────────────────────
alter table public.work_order_work
  add column if not exists copy_set text,
  add column if not exists copy_n int,
  add column if not exists copies int not null default 1;

comment on column public.work_order_work.copy_set is 'Edition line: num | ea | hc (null on a unique work). editions.sql';
comment on column public.work_order_work.copy_n is 'Edition line: the copy number when known (« 7 » of 7/30, « 2 » of EA 2/5); null = counted copies.';
comment on column public.work_order_work.copies is 'How many copies the line carries: 1 for a unique work or a numbered copy; n for counted copies.';

alter table public.work_order_work drop constraint if exists work_order_work_copy_ck;
alter table public.work_order_work add constraint work_order_work_copy_ck check (
  copies >= 1
  and (copy_set is null or copy_set in ('num', 'ea', 'hc'))
  and (copy_n is null or (copy_set is not null and copy_n >= 1 and copies = 1))
  and (copy_set is not null or (copy_n is null and copies = 1))
);

alter table public.work_order_work drop constraint if exists work_order_work_order_id_oeuvre_id_key;
alter table public.work_order_work drop constraint if exists work_order_work_line_uq;
alter table public.work_order_work add constraint work_order_work_line_uq
  unique nulls not distinct (order_id, oeuvre_id, copy_set, copy_n);

-- ── D. Internal helpers (definer; execute revoked: only the triggers and the view's owner call them) ──
create or replace function public.edition_printed(p_oeuvre int, p_set text)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(case p_set when 'num' then prints when 'ea' then ea else hc end), 0)::int
    from edition_run where oeuvre_id = p_oeuvre
$$;

-- What one custody order still holds of a set: its active lines minus the copies sold out of it.
create or replace function public.edition_held(p_order uuid, p_oeuvre int, p_set text, p_except uuid default null)
returns int language sql stable security definer set search_path = public as $$
  select greatest(0,
    coalesce((select sum(copies) from work_order_work
               where order_id = p_order and oeuvre_id = p_oeuvre and copy_set = p_set
                 and line_status = 'active' and id is distinct from p_except), 0)
    - coalesce((select sum(l.copies) from work_order_work l join work_order o on o.id = l.order_id
                 where o.parent_order_id = p_order and o.status <> 'cancelled'
                   and l.oeuvre_id = p_oeuvre and l.copy_set = p_set and l.id is distinct from p_except
                   and l.line_status in ('active', 'sold', 'given')), 0))::int
$$;

-- Copies of one set no longer in the studio: on sales / gifts not cancelled (sold, given, reserved,
-- also those sold through a reseller), plus what open custody orders still hold.
create or replace function public.edition_taken(p_oeuvre int, p_set text, p_except uuid default null)
returns int language sql stable security definer set search_path = public as $$
  select (
    coalesce((select sum(l.copies) from work_order_work l join work_order o on o.id = l.order_id
               where l.oeuvre_id = p_oeuvre and l.copy_set = p_set and l.id is distinct from p_except
                 and l.line_status in ('active', 'sold', 'given')
                 and o.kind in ('sale', 'gift') and o.status <> 'cancelled'), 0)
    + coalesce((select sum(public.edition_held(o.id, p_oeuvre, p_set, p_except))
                  from work_order o
                 where o.kind in ('consignment', 'loan', 'entrusted') and o.status not in ('closed', 'cancelled')
                   and exists (select 1 from work_order_work l where l.order_id = o.id and l.oeuvre_id = p_oeuvre
                                 and l.copy_set = p_set and l.line_status = 'active' and l.id is distinct from p_except)), 0)
  )::int
$$;

revoke execute on function public.edition_printed(int, text) from public, anon, authenticated;
revoke execute on function public.edition_taken(int, text, uuid) from public, anon, authenticated;
revoke execute on function public.edition_held(uuid, int, text, uuid) from public, anon, authenticated;

-- ── E. One open line per work — and, for an edition, per copy ───────────────────────────────────
create or replace function public.work_order_line_one_open()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  k text;
  st text;
  parent uuid;
  fam text[];
  ed text;
  printed int;
  free int;
  pk text;
begin
  select o.kind, o.status, o.parent_order_id into k, st, parent from work_order o where o.id = new.order_id;
  select "Oeuvres".edition_kind into ed from "Oeuvres" where "OeuvreID" = new.oeuvre_id;

  -- A unique work carries no copy fields; an edition line always names its set.
  if ed is null then
    if new.copy_set is not null or new.copy_n is not null or new.copies <> 1 then
      raise exception 'ord_err_not_edition:#%', new.oeuvre_id using errcode = 'P0001';
    end if;
  else
    new.copy_set := coalesce(new.copy_set, 'num');
  end if;

  if new.line_status is distinct from 'active' then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtext('work_order_line'), new.oeuvre_id);

  if ed is null then
    -- Unchanged (order_race_guards.sql, 2026-11-18).
    fam := case when k in ('sale', 'gift') then array['sale', 'gift'] else array['consignment', 'loan', 'entrusted'] end;
    if exists (
      select 1
        from work_order_work l
        join work_order o on o.id = l.order_id
       where l.oeuvre_id = new.oeuvre_id
         and l.line_status = 'active'
         and l.id is distinct from new.id
         and l.order_id <> new.order_id
         and o.kind = any (fam)
         and o.status not in ('closed', 'cancelled', 'delivered', 'handed_over')
    ) then
      raise exception 'ord_err_busy:#%', new.oeuvre_id using errcode = 'P0001';
    end if;
    return new;
  end if;

  -- An edition. Only a closed / cancelled order's line needs no check.
  if st in ('closed', 'cancelled') then
    return new;
  end if;

  -- A sale out of a reseller's stock names that consignment (signed / out) as its parent.
  if parent is not null then
    select o.kind, o.status into pk, st from work_order o where o.id = parent;
    if pk is distinct from 'consignment' or st not in ('signed', 'out') then
      raise exception 'ord_err_parent:#%', new.oeuvre_id using errcode = 'P0001';
    end if;
  end if;

  printed := edition_printed(new.oeuvre_id, new.copy_set);

  if new.copy_n is not null then
    if new.copy_n > printed then
      raise exception 'ord_err_copy_no:#%', new.oeuvre_id using errcode = 'P0001';
    end if;
    -- The number is used once: sold / given / reserved for good, or out on an open custody order.
    -- Its one way out of a reseller's order is a sale through that order.
    if exists (
      select 1 from work_order_work l join work_order o on o.id = l.order_id
       where l.oeuvre_id = new.oeuvre_id and l.copy_set = new.copy_set and l.copy_n = new.copy_n
         and l.id is distinct from new.id
         and l.line_status in ('active', 'sold', 'given')
         and ((o.kind in ('sale', 'gift') and o.status <> 'cancelled')
           or (o.kind in ('consignment', 'loan', 'entrusted') and o.status not in ('closed', 'cancelled')
               and o.id is distinct from parent and l.line_status = 'active'))
    ) then
      raise exception 'ord_err_copy_busy:#%', new.oeuvre_id using errcode = 'P0001';
    end if;
    if parent is not null and not exists (
      select 1 from work_order_work l where l.order_id = parent and l.oeuvre_id = new.oeuvre_id
        and l.copy_set = new.copy_set and l.line_status = 'active' and (l.copy_n = new.copy_n or l.copy_n is null)
    ) then
      raise exception 'ord_err_parent:#%', new.oeuvre_id using errcode = 'P0001';
    end if;
  end if;

  -- Enough copies where they come from: the reseller's order, else the studio.
  if parent is not null then
    free := edition_held(parent, new.oeuvre_id, new.copy_set, new.id);
  else
    free := printed - edition_taken(new.oeuvre_id, new.copy_set, new.id);
  end if;
  if new.copies > free then
    raise exception 'ord_err_no_copies:#%', new.oeuvre_id using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists work_order_line_one_open on public.work_order_work;
create trigger work_order_line_one_open
  before insert or update of line_status, oeuvre_id, order_id, copy_set, copy_n, copies on public.work_order_work
  for each row execute function public.work_order_line_one_open();
revoke execute on function public.work_order_line_one_open() from public, anon, authenticated;

-- ── F. A sale / gift closes the work's other custody lines — never an edition's ──────────────────
create or replace function public.work_order_after_step()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_outcome text;
begin
  if new.status is not distinct from old.status then return new; end if;
  if new.kind = 'sale' and new.status in ('paid', 'delivered') and old.status not in ('paid', 'delivered') then
    v_outcome := 'sold';
  elsif new.kind = 'gift' and new.status = 'handed_over' and old.status is distinct from 'handed_over' then
    v_outcome := 'given';
  else
    return new;
  end if;

  update work_order_work l
     set line_status = v_outcome, closed_at = now(), closed_by_order_id = new.id
    from work_order o
   where l.order_id = o.id
     and o.id <> new.id
     and o.kind in ('consignment', 'loan')
     and o.status in ('signed', 'out')
     and l.line_status = 'active'
     and l.copy_set is null   -- editions: the reseller keeps the rest of its copies (editions.sql)
     and l.oeuvre_id in (select oeuvre_id from work_order_work where order_id = new.id and copy_set is null);

  update work_order o
     set status = 'closed'
   where o.kind in ('consignment', 'loan')
     and o.status in ('signed', 'out')
     and exists (select 1 from work_order_work l where l.order_id = o.id and l.closed_by_order_id = new.id)
     and not exists (select 1 from work_order_work l where l.order_id = o.id and l.line_status = 'active');
  return new;
end;
$$;
revoke execute on function public.work_order_after_step() from public, anon, authenticated;

-- ── G. The edition row stays the studio's ───────────────────────────────────────────────────────
-- Security definer (fix 2026-11-28, editions_guard_definer.sql): it calls the internal helpers, whose EXECUTE
-- is revoked from the signed-in roles; as invoker a team save failed with « permission denied for edition_printed ».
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
  ) then
    raise exception 'edition_size_below_printed' using errcode = '23514';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_oeuvre_edition_guard on public."Oeuvres";
create trigger trg_oeuvre_edition_guard
  before insert or update of edition_kind, edition_size, edition_ea, edition_hc, "statusId", "ContactID", "LocalisationID"
  on public."Oeuvres" for each row execute function public.oeuvre_edition_guard();
revoke execute on function public.oeuvre_edition_guard() from public, anon, authenticated;

-- ── H. Runs: within the announced edition, never fewer than are out ─────────────────────────────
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
  select edition_kind, edition_size, edition_ea, edition_hc into e from "Oeuvres" where "OeuvreID" = w;
  if tg_op <> 'DELETE' and e.edition_kind is null then
    raise exception 'edition_run_not_edition' using errcode = '23514';
  end if;
  if (e.edition_kind = 'limited' and edition_printed(w, 'num') > e.edition_size)
     or edition_printed(w, 'ea') > coalesce(e.edition_ea, 0)
     or edition_printed(w, 'hc') > coalesce(e.edition_hc, 0) then
    raise exception 'edition_run_over_size' using errcode = '23514';
  end if;
  foreach s in array array['num', 'ea', 'hc'] loop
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

drop trigger if exists trg_edition_run_check on public.edition_run;
create trigger trg_edition_run_check
  after insert or update or delete on public.edition_run
  for each row execute function public.edition_run_check();
revoke execute on function public.edition_run_check() from public, anon, authenticated;

-- ── I. A reseller sale keeps its parent once it carries copies ──────────────────────────────────
create or replace function public.work_order_edition_parent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.parent_order_id is distinct from old.parent_order_id
     and exists (select 1 from work_order_work where order_id = new.id and copy_set is not null) then
    raise exception 'ord_err_parent_locked' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_work_order_edition_parent on public.work_order;
create trigger trg_work_order_edition_parent
  before update of parent_order_id on public.work_order
  for each row execute function public.work_order_edition_parent();
revoke execute on function public.work_order_edition_parent() from public, anon, authenticated;

-- ── J. The counts, asked of the database (commandment 7) ────────────────────────────────────────
-- Security invoker: a reader sees what RLS lets them read (team). Per edition × set, sets with no
-- copy announced or printed left out. out = custody orders' net hold; reserved = sales / gifts not yet
-- paid / handed over (from the studio or from a reseller); studio = printed − all of them.
create or replace view public.edition_stock with (security_invoker = true) as
select w."OeuvreID" as oeuvre_id, s.copy_set,
       case s.copy_set when 'num' then w.edition_size when 'ea' then w.edition_ea else w.edition_hc end as announced,
       coalesce(r.printed, 0)::int as printed,
       coalesce(x.sold, 0)::int as sold,
       coalesce(x.given, 0)::int as given,
       coalesce(x.reserved, 0)::int as reserved,
       coalesce(c.out_n, 0)::int as out_n,
       (coalesce(r.printed, 0) - coalesce(x.sold, 0) - coalesce(x.given, 0) - coalesce(x.reserved, 0) - coalesce(c.out_n, 0))::int as studio
  from public."Oeuvres" w
  cross join (values ('num'), ('ea'), ('hc')) as s(copy_set)
  left join lateral (
    select sum(case s.copy_set when 'num' then prints when 'ea' then ea else hc end) as printed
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
   and (s.copy_set = 'num' or coalesce(case s.copy_set when 'ea' then w.edition_ea else w.edition_hc end, 0) > 0
        or coalesce(r.printed, 0) > 0);

comment on view public.edition_stock is
  'Edition copies per set: announced, printed (runs), sold, given, reserved, out (net of custody orders), studio. Security invoker. editions.sql';
revoke all on public.edition_stock from anon;
grant select on public.edition_stock to authenticated;
grant select on public.edition_stock to service_role;


-- Checks after applying (read only):
--   select column_name from information_schema.columns where table_name = 'Oeuvres' and column_name like 'edition_%';  -- 4
--   select conname from pg_constraint where conrelid = 'public.work_order_work'::regclass and conname = 'work_order_work_line_uq';  -- 1
--   select grantee, privilege_type from information_schema.role_table_grants where table_name in ('edition_run', 'edition_stock') and grantee = 'anon';  -- 0
--   select tgname from pg_trigger where tgname in ('trg_oeuvre_edition_guard', 'trg_edition_run_check', 'trg_work_order_edition_parent');  -- 3
-- Then: npm run gen:types, npm run typecheck; ARCHITECTURE §3 / §4 rows (same change).
