-- The provenance box — design docs/archive/design/2026-11-29/CircaAndProvenance.md §4 + §6 (Pem's answers 7–11 are binding),
-- draft docs/archive/design/2026-11-27/ProvenanceInput.md, custody docs/reference/custody.md.
--
-- NEEDS circa_dates.sql FIRST (moment.circa, the « decade » precision). Stops at once if it is not there.
--
-- What it does (one transaction):
--   1. moment.kind gains eight kinds `provenance_<quoi>`: don · vente · succession · pret · depot · perdu · retrouve ·
--      autre. A step is a moment (moment_person roles « de » / « à », moment_work). No new table.
--   2. One door `save_provenance_step(p jsonb)` (admin only, all or nothing): the moment + its people + its work
--      (+ an optional Vault document), or a correction of a step (`corrects`). When the step is the work's LATEST
--      (no later step, no order moved after it) it also sets today's owner / holder through the work row, whose
--      triggers keep every rule (Pem's answers 7, 8): no order, no papers.
--        don / vente / succession → owner = holder = « à »; a work leaving Pem becomes Don (11) / Vendu (6), so public
--          (answer 10, `sync_is_public_from_status`); a move between others keeps 6 / 11; « à » Pem brings it home
--          (status 2, the stage rule settles 1 / 2).
--        pret / depot → holder = « à » for a work no longer Pem's. Pem's own loan / deposit still running (Pem
--          2026-11-30: « through an order, from the start date »): the door opens a reconstituted order sent out to
--          « à » (loan P-R-nnn / deposit D-R-nnn, start = the step's day, end = `until` when given — the « retour »
--          reminder — else no term), so the work is Prêt / Consigné there through the usual rules and comes back
--          through « Rentré » in Commandes. The step keeps its order (moment.work_order_id).
--        vente from Pem → the price typed in the step (`price`, optional) is the work's PrixFinal; none → none: Revenus
--          never counts a past sale at its catalogue price (Pem 2026-11-30).
--        perdu / retrouve / autre → noted only (a fate goes through a constat, ARCHITECTURE §1).
--      Refused, nothing written: not admin (forbidden), bad kind / date / precision / people (bad_field), unknown work
--      / person / document / step (not_found), a corrected step already replaced (stale), « de » that is not today's
--      owner (holder for a loan) when the step would move the work (chain_break), any refusal of the work triggers
--      (its own code: edition_status_studio, holder_required…).
--      Answered, never « ok » for nothing: state `changed` or `unchanged` + why (not_latest, order_later,
--      order_running, order_needed, record_only, same).
--   3. oeuvre_holder_check (patched in place from its stored body): Vendu / Don also accept, instead of a paid sale /
--      handed-over gift order, a live provenance step « à » the new owner (don / vente / succession); a sold work's
--      custody, a step « à » the new holder (any of the five moving kinds). Inline reads (the trigger runs as the
--      caller): no new callable helper.
--   4. Historique / Garde read the step's own date (answer 9): the door sets `pem.provenance_moment` for its one update;
--      oeuvre_history (patched in place) dates its lines « [c. 1999] Don à … — noté le 2026/11/30 »; snapshot_oeuvre
--      (patched in place) tags the version row (oeuvre_versions.provenance_moment_id); person_custody (rebuilt, read
--      live 2026-11-30, two new columns) dates such a change by the step, « noté le » = the version's day. Both
--      triggers only trust the setting when that moment belongs to the work being written.
--   5. moment_work_added_guard (patched in place): a provenance step's kind never changes and it is replaced only by
--      its door (save_moment cannot correct one).
--   6. moment_on_work_purged (patched in place): a purged work takes its steps along.
--   7. The note links the way every text does (principle 13): a person typed with `@` → moment_person role « cité »,
--      a work typed with `#` → moment_work role « cité ». moment_work gains `role` (null = the step's own work): every
--      reader of a step's work reads role null only, so a work named in a note is never moved, listed or checked as
--      the step's work. Ideas (`#` an idea) are not kept, as in save_moment.
--   8. Leaving Pem's hands closes the studio stage (Pem 2026-11-30: « the photo I got is the best I got … it is not my
--      place »): the work becomes catalogued with its photo done, so the Cataloguer / Photographier tasks close
--      (oeuvre_tasks_follow_stage); its end of production is the step's date when it has none (a found work keeps its
--      own, as the stage rule does), never today.
--   9. A second door `delete_provenance_step(p_step bigint)` (admin, all or nothing; Pem 2026-11-30 « if it's a mistake,
--      you can delete it, with prudence »): removes a live step with the steps it corrected. When the step moved the
--      work (a version row carries it), the work goes back to that version's owner / holder / status / buyer / stage —
--      only if nothing changed on the work since (else `work_changed_since`: correct the step instead).
--  10. Loans / deposits with no term, listed once a year (Pem 2026-11-30): one reminder (suivi_reminder) « Prêts et
--      dépôts sans terme — … » naming every loan / deposit out with no end date (ref, person, since). Kept by the
--      database: rewritten when such an order opens, changes or comes back (trigger on work_order), closed when none is
--      left; read → the next one a year later while any is still out (trigger on suivi_reminder).
--   Buyer field as the orders write it: AcheteurID = the owner the work went to; a sale from Pem is paid (is_paid);
--   back to Pem clears both (as an order's return).
--
-- A step with no paper is fine; the screen says « pas d'acte » (answer 11) — nothing stored for it.
-- Proved on the throwaway copy with provenance_step.test.sql. NOT applied to live: the lead applies it with Pem's OK,
-- after circa_dates.sql, then `npm run gen:types`.

begin;

do $$ begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'moment' and column_name = 'circa') then
    raise exception 'provenance_step.sql needs circa_dates.sql first (moment.circa is missing)';
  end if;
end $$;

-- ── helper: patch a function from its stored body, each anchor exactly once (same as circa_dates.sql) ─────────
create or replace function pg_temp.prov_patch(p_fn regprocedure, p_pairs text[])
returns void language plpgsql as $$
declare
  v_src text := replace(pg_get_functiondef(p_fn), E'\r', '');
  v_n int;
  i int;
begin
  -- A Windows checkout (core.autocrlf) gives this file CRLF line ends: compare and patch without the CRs.
  p_pairs := array(select replace(x, E'\r', '') from unnest(p_pairs) with ordinality u(x, n) order by n);
  for i in 1 .. array_length(p_pairs, 1) by 2 loop
    continue when position(p_pairs[i + 1] in v_src) > 0;  -- a re-run: already patched
    v_n := (length(v_src) - length(replace(v_src, p_pairs[i], ''))) / length(p_pairs[i]);
    if v_n <> 1 then
      raise exception 'prov_patch %: anchor found % times: %', p_fn, v_n, p_pairs[i];
    end if;
    v_src := replace(v_src, p_pairs[i], p_pairs[i + 1]);
  end loop;
  execute v_src;
end $$;

-- ── 1. kinds + the version tag ────────────────────────────────────────────────────────────────────────────────
alter table public.moment drop constraint if exists moment_kind_check,
  add constraint moment_kind_check check (kind = any (array[
    'call', 'studio_visit', 'meeting', 'mail_in', 'mail_out', 'introduction', 'press', 'thanks', 'other', 'work_added',
    'provenance_don', 'provenance_vente', 'provenance_succession', 'provenance_pret', 'provenance_depot',
    'provenance_perdu', 'provenance_retrouve', 'provenance_autre']));

alter table public.oeuvre_versions
  add column if not exists provenance_moment_id bigint references public.moment(id) on delete set null;
comment on column public.oeuvre_versions.provenance_moment_id is
  'The provenance step (moment) whose door made this change: Garde dates it by the step (provenance_step.sql).';

create index if not exists moment_work_oeuvre_idx on public.moment_work (oeuvre_id);
alter table public.moment_work add column if not exists role text;
alter table public.moment add column if not exists work_order_id uuid references public.work_order(id) on delete set null;
comment on column public.moment.work_order_id is
  'The reconstituted order a provenance step opened (Pem''s own loan / deposit still running): provenance_step.sql.';
alter table public.moment_work drop constraint if exists moment_work_role_ck,
  add constraint moment_work_role_ck check (role is null or role = 'cité');
comment on column public.moment_work.role is
  'null = the moment''s own work; ''cité'' = a work named in its text (provenance_step.sql).';

-- ── the Historique form of a step's date: « 1999/03/12 », « 1999/03 », « 1999 », « années 1990 », « c. » before ──
create or replace function public._provenance_date_text(p_on date, p_precision text, p_circa boolean)
returns text language sql immutable set search_path = '' as $$
  select case when coalesce(p_circa, false) then 'c. ' else '' end
    || case coalesce(p_precision, 'day')
         when 'decade' then 'années ' || (extract(year from p_on)::int / 10 * 10)::text
         when 'year'   then to_char(p_on, 'YYYY')
         when 'month'  then to_char(p_on, 'YYYY/MM')
         else to_char(p_on, 'YYYY/MM/DD') end
$$;
revoke all on function public._provenance_date_text(date, text, boolean) from public, anon, authenticated;

-- ── 5. guard: kind frozen, replaced only through the door ────────────────────────────────────────────────────
select pg_temp.prov_patch('public.moment_work_added_guard()'::regprocedure, array[
  $a$  return new;
end;$a$,
  $b$  if old.kind like 'provenance\_%' and (new.kind is distinct from old.kind
     or (new.replaced_by is distinct from old.replaced_by
         and nullif(current_setting('pem.provenance_moment', true), '') is null)) then
    raise exception 'moment_provenance_locked: a provenance step is corrected through its own door';
  end if;
  return new;
end;$b$]);

-- ── 3. holder check: a provenance step stands for the order ──────────────────────────────────────────────────
select pg_temp.prov_patch('public.oeuvre_holder_check()'::regprocedure, array[
  $a$         and not oeuvre_order_exists(new."OeuvreID", 'paid', new."ContactID") then$a$,
  $b$         and not oeuvre_order_exists(new."OeuvreID", 'paid', new."ContactID")
         and not exists (  -- provenance_step.sql: a live step « à » the new owner stands for the order
           select 1 from moment m join moment_work mw on mw.moment_id = m.id join moment_person mp on mp.moment_id = m.id
            where mw.oeuvre_id = new."OeuvreID" and mw.role is null and mp.contact_id = new."ContactID" and mp.role = 'à'
              and m.replaced_by is null and m.kind in ('provenance_don', 'provenance_vente', 'provenance_succession')) then$b$,
  $a$         and not oeuvre_order_exists(new."OeuvreID", 'delivered', new."ContactID") then$a$,
  $b$         and not oeuvre_order_exists(new."OeuvreID", 'delivered', new."ContactID")
         and not exists (  -- provenance_step.sql: a live step « à » the new holder
           select 1 from moment m join moment_work mw on mw.moment_id = m.id join moment_person mp on mp.moment_id = m.id
            where mw.oeuvre_id = new."OeuvreID" and mw.role is null and mp.contact_id = new."LocalisationID" and mp.role = 'à'
              and m.replaced_by is null
              and m.kind in ('provenance_don', 'provenance_vente', 'provenance_succession', 'provenance_pret', 'provenance_depot')) then$b$,
  $a$         and not oeuvre_order_exists(new."OeuvreID", 'gift_handed', new."ContactID") then$a$,
  $b$         and not oeuvre_order_exists(new."OeuvreID", 'gift_handed', new."ContactID")
         and not exists (  -- provenance_step.sql: a live step « à » the new owner stands for the order
           select 1 from moment m join moment_work mw on mw.moment_id = m.id join moment_person mp on mp.moment_id = m.id
            where mw.oeuvre_id = new."OeuvreID" and mw.role is null and mp.contact_id = new."ContactID" and mp.role = 'à'
              and m.replaced_by is null and m.kind in ('provenance_don', 'provenance_vente', 'provenance_succession')) then$b$]);

-- ── 4a. Historique: the step's date, « noté le » the day ─────────────────────────────────────────────────────
select pg_temp.prov_patch('public.oeuvre_history()'::regprocedure, array[
  $a$  ln text;
  hist text;$a$,
  $b$  ln text;
  hist text;
  v_noted text := '';  -- provenance_step.sql: « — noté le YYYY/MM/DD » when the door writes the step's date
  v_step text;$b$,
  $a$begin
  if new.fate is distinct from old.fate then$a$,
  $b$begin
  -- provenance_step.sql: a provenance step's door dates the lines by the step (« [c. 1999] Don à … »).
  select public._provenance_date_text(m.happened_on, m.precision, m.circa) into v_step
    from moment m join moment_work mw on mw.moment_id = m.id
   where m.id = nullif(current_setting('pem.provenance_moment', true), '')::bigint and mw.oeuvre_id = new."OeuvreID"
     and mw.role is null;
  if v_step is not null then
    v_noted := ' — noté le ' || d;
    d := v_step;
  end if;
  if new.fate is distinct from old.fate then$b$,
  $a$  if cardinality(lines) = 0 then
    return new;
  end if;$a$,
  $b$  if cardinality(lines) = 0 then
    return new;
  end if;
  if v_noted <> '' then
    select array_agg(x || v_noted order by i) into lines from unnest(lines) with ordinality as u(x, i);
  end if;$b$]);

-- ── 4b. version rows: which step made the change ─────────────────────────────────────────────────────────────
select pg_temp.prov_patch('public.snapshot_oeuvre()'::regprocedure, array[
  $a$  insert into public.oeuvre_versions (oeuvre_id, snapshot, changed_by, approved_by, changed_via, source)
  values (old."OeuvreID", to_jsonb(old), v_by, v_ok_by, v_via, 'trigger');$a$,
  $b$  insert into public.oeuvre_versions (oeuvre_id, snapshot, changed_by, approved_by, changed_via, source, provenance_moment_id)
  values (old."OeuvreID", to_jsonb(old), v_by, v_ok_by, v_via, 'trigger',
          (select m.id from public.moment m join public.moment_work mw on mw.moment_id = m.id  -- provenance_step.sql
            where m.id = nullif(current_setting('pem.provenance_moment', true), '')::bigint and mw.oeuvre_id = old."OeuvreID"
              and mw.role is null));$b$]);

-- ── 4c. Garde: rebuilt from the live body (2026-11-30), a provenance change dated by its step ────────────────
drop function if exists public.person_custody(integer, timestamptz, bigint, text, integer);
drop function if exists public._person_custody_rows(integer);

create function public._person_custody_rows(p_contact integer)
returns table (at timestamptz, version_id bigint, oeuvre_id integer, role text, direction text, other_contact integer,
               noted_at timestamptz, step_precision text, step_circa boolean)
language sql
stable
security definer
set search_path = public
as $$
  with x as (select p_contact::text as id),
  works as (
    select v.oeuvre_id from public.oeuvre_versions v, x
    where v.snapshot->>'ContactID' = x.id or v.snapshot->>'LocalisationID' = x.id or v.snapshot->>'AcheteurID' = x.id
    union
    select o."OeuvreID" from public."Oeuvres" o
    where o."ContactID" = p_contact or o."LocalisationID" = p_contact or o."AcheteurID" = p_contact
  ),
  seq as (
    select v.id, v.oeuvre_id, v.changed_at, v.provenance_moment_id as prov,
      v.snapshot->>'ContactID' as o0, v.snapshot->>'LocalisationID' as h0, v.snapshot->>'AcheteurID' as b0,
      lead(v.snapshot->>'ContactID') over w as o1n,
      lead(v.snapshot->>'LocalisationID') over w as h1n,
      lead(v.snapshot->>'AcheteurID') over w as b1n,
      lead(v.id) over w as next_id
    from public.oeuvre_versions v
    where v.oeuvre_id in (select oeuvre_id from works)
    window w as (partition by v.oeuvre_id order by v.changed_at, v.id)
  ),
  pairs as (
    select s.id, s.oeuvre_id, s.changed_at, s.prov, s.o0, s.h0, s.b0,
      case when s.next_id is null then o."ContactID"::text else s.o1n end as o1,
      case when s.next_id is null then o."LocalisationID"::text else s.h1n end as h1,
      case when s.next_id is null then o."AcheteurID"::text else s.b1n end as b1
    from seq s join public."Oeuvres" o on o."OeuvreID" = s.oeuvre_id
  ),
  roles as (
    select p.changed_at, p.id, p.oeuvre_id, p.prov, r.role, r.was, r.now
    from pairs p
    cross join lateral (values ('owner', p.o0, p.o1), ('holder', p.h0, p.h1), ('buyer', p.b0, p.b1)) as r(role, was, now)
    where r.was is distinct from r.now
  )
  select coalesce((m.happened_on + time '12:00') at time zone 'Europe/Paris', r.changed_at), r.id, r.oeuvre_id, r.role,
    case when r.now = x.id then 'in' else 'out' end,
    nullif(case when r.now = x.id then r.was else r.now end, '')::integer,
    case when m.id is not null then r.changed_at end,
    m.precision,
    coalesce(m.circa, false)
  from roles r cross join x
  left join public.moment m on m.id = r.prov
  where r.was = x.id or r.now = x.id
$$;
revoke all on function public._person_custody_rows(integer) from public, anon, authenticated;

create function public.person_custody(p_contact integer, p_before_at timestamptz default null, p_before_id bigint default null,
                                      p_before_role text default null, p_limit integer default 20)
returns table (at timestamptz, version_id bigint, oeuvre_id integer, role text, direction text, other_contact integer,
               noted_at timestamptz, step_precision text, step_circa boolean)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public._person_custody_allowed(p_contact) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select r.* from public._person_custody_rows(p_contact) r
    where p_before_at is null
       or (r.at, r.version_id, r.role) < (p_before_at, coalesce(p_before_id, 9223372036854775807), coalesce(p_before_role, '~'))
    order by r.at desc, r.version_id desc, r.role desc
    limit least(greatest(coalesce(p_limit, 20), 1), 100);
end;
$$;
revoke all on function public.person_custody(integer, timestamptz, bigint, text, integer) from public, anon;
grant execute on function public.person_custody(integer, timestamptz, bigint, text, integer) to authenticated;

-- ── 6. a purged work takes its provenance steps along (as its « work added » moment) ─────────────────────────
select pg_temp.prov_patch('public.moment_on_work_purged()'::regprocedure, array[
  $a$  delete from public.moment where kind = 'work_added' and source = 'oeuvre' and external_id = old."OeuvreID"::text;$a$,
  $b$  delete from public.moment where kind = 'work_added' and source = 'oeuvre' and external_id = old."OeuvreID"::text;
  -- provenance_step.sql: its steps (still linked, or left without a work once the link cascaded).
  delete from public.moment m using public.moment_work mw
   where mw.moment_id = m.id and mw.oeuvre_id = old."OeuvreID" and mw.role is null and m.kind like 'provenance\_%';
  delete from public.moment m
   where m.kind like 'provenance\_%'
     and not exists (select 1 from public.moment_work mw where mw.moment_id = m.id and mw.role is null);$b$]);

-- ── 2. the door ──────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.save_provenance_step(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_work     int;
  v_kind     text := coalesce(p->>'kind', '');
  v_prec     text := coalesce(nullif(p->>'precision', ''), 'day');
  v_circa    boolean;
  v_day      date;
  v_from     int;
  v_to       int;
  v_doc      uuid;
  v_corrects bigint;
  v_summary  text := coalesce(p->>'summary', '');
  v_old      public.moment;
  v_w        public."Oeuvres";
  v_id       bigint;
  v_last_order date;
  v_price    numeric;
  v_until    date;
  v_make     text;              -- the order a running loan / deposit of Pem's opens: 'loan' / 'consignment'
  v_order    uuid;
  v_ref      text;
  v_state    text := 'unchanged';
  v_reason   text;
  v_status   int;
  v_owner    int;
  v_holder   int;
  v_buyer    int;
  v_paid     boolean;
  v_cited_p  int[];
  v_cited_w  int[];
  v_close    boolean := false;  -- leaving Pem: the studio stage closes (8.)
  v_end      boolean := false;
  v_err      text;
begin
  if not public.is_admin() then
    return jsonb_build_object('refused', 'forbidden');
  end if;

  -- ── read and check every field; nothing is written before all pass ──
  begin
    v_work := nullif(p->>'work', '')::int;
    v_from := nullif(p->>'from', '')::int;
    v_to := nullif(p->>'to', '')::int;
    v_corrects := nullif(p->>'corrects', '')::bigint;
    v_circa := coalesce((p->>'circa')::boolean, false);
    v_price := nullif(p->>'price', '')::numeric;
    v_until := nullif(p->>'until', '')::date;
    v_cited_p := array(select distinct x::int from jsonb_array_elements_text(coalesce(p->'cited_people', '[]'::jsonb)) x);
    v_cited_w := array(select distinct x::int from jsonb_array_elements_text(coalesce(p->'cited_works', '[]'::jsonb)) x);
  exception when others then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'ids');
  end;
  if v_kind not in ('don', 'vente', 'succession', 'pret', 'depot', 'perdu', 'retrouve', 'autre') then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'kind');
  end if;
  if v_prec not in ('day', 'month', 'year', 'decade') then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'precision');
  end if;
  begin
    v_day := (p->>'happened_on')::date;
  exception when others then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'happened_on');
  end;
  if v_day is null or v_day > (now() at time zone 'Europe/Paris')::date then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'happened_on');
  end if;
  -- Stored as the period's first day (circa_dates.sql): a decade 1990-01-01, a year 1999-01-01, a month the 1st.
  v_day := case v_prec
    when 'decade' then make_date(extract(year from v_day)::int / 10 * 10, 1, 1)
    when 'year'   then date_trunc('year', v_day)::date
    when 'month'  then date_trunc('month', v_day)::date
    else v_day end;
  if v_price is not null and (v_price < 0 or v_kind <> 'vente') then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'price');
  end if;
  if v_until is not null and (v_kind not in ('pret', 'depot') or v_until < v_day) then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'until');
  end if;
  if length(v_summary) > 4000 then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'summary');
  end if;
  begin
    v_doc := nullif(p->>'document_id', '')::uuid;
  exception when others then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'document');
  end;
  if v_doc is not null and not exists (select 1 from public.document d where d.id = v_doc) then
    return jsonb_build_object('refused', 'not_found', 'detail', 'document');
  end if;
  if v_kind in ('don', 'vente', 'succession', 'pret', 'depot') and v_to is null then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'to');
  end if;
  if v_from is not null and v_from = v_to then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'people');
  end if;
  if v_from is not null and not exists (select 1 from public."Contact" c where c."ContactID" = v_from) then
    return jsonb_build_object('refused', 'not_found', 'detail', 'from');
  end if;
  if v_to is not null and not exists (select 1 from public."Contact" c where c."ContactID" = v_to) then
    return jsonb_build_object('refused', 'not_found', 'detail', 'to');
  end if;
  -- The note's links: people and works named in it (the step's own people and work are not repeated).
  v_cited_p := array(select x from unnest(v_cited_p) x where x is distinct from v_from and x is distinct from v_to);
  v_cited_w := array(select x from unnest(v_cited_w) x where x is distinct from v_work);
  if cardinality(v_cited_p) > 20 or cardinality(v_cited_w) > 20 then
    return jsonb_build_object('refused', 'bad_field', 'detail', 'links');
  end if;
  if exists (select 1 from unnest(v_cited_p) x where not exists (select 1 from public."Contact" c where c."ContactID" = x)) then
    return jsonb_build_object('refused', 'not_found', 'detail', 'cited person');
  end if;
  if exists (select 1 from unnest(v_cited_w) x
              where not exists (select 1 from public."Oeuvres" o where o."OeuvreID" = x and o.deleted_at is null)) then
    return jsonb_build_object('refused', 'not_found', 'detail', 'cited work');
  end if;

  select * into v_w from public."Oeuvres" o where o."OeuvreID" = v_work and o.deleted_at is null for update;
  if not found then
    return jsonb_build_object('refused', 'not_found', 'detail', 'work');
  end if;

  if v_corrects is not null then
    select m.* into v_old from public.moment m
      join public.moment_work mw on mw.moment_id = m.id and mw.oeuvre_id = v_work and mw.role is null
     where m.id = v_corrects and m.kind like 'provenance\_%'
     for update of m;
    if not found then
      return jsonb_build_object('refused', 'not_found', 'detail', 'corrects');
    end if;
    if v_old.replaced_by is not null then
      return jsonb_build_object('refused', 'stale', 'detail', 'corrects');
    end if;
  end if;

  -- ── does this step decide today's owner / holder? ──
  v_status := v_w."statusId";
  v_owner := coalesce(v_w."ContactID", 13);
  v_holder := coalesce(v_w."LocalisationID", v_owner);
  v_buyer := v_w."AcheteurID";
  v_paid := coalesce(v_w.is_paid, false);

  if exists (select 1 from public.moment m join public.moment_work mw on mw.moment_id = m.id
              where mw.oeuvre_id = v_work and mw.role is null and m.kind like 'provenance\_%' and m.replaced_by is null
                and m.id is distinct from v_corrects and m.happened_on > v_day) then
    v_reason := 'not_latest';
  end if;
  if v_reason is null then
    select max(coalesce(o.start_date, (o.created_at at time zone 'Europe/Paris')::date)) into v_last_order
      from public.work_order o join public.work_order_work l on l.order_id = o.id
     where l.oeuvre_id = v_work and o.status not in ('draft', 'cancelled');
    if v_last_order is not null and v_day <= v_last_order then
      v_reason := 'order_later';  -- an order moved the work after this step: the order decides
    end if;
  end if;
  if v_reason is null then
    if v_kind in ('perdu', 'retrouve', 'autre') then
      v_reason := 'record_only';
    elsif v_status in (4, 7, 8) or (v_status in (1, 2, 3) and v_holder <> 13) then
      v_reason := 'order_running';
    elsif v_kind in ('pret', 'depot') then
      if v_owner = 13 then
        if v_corrects is null and v_from is not null and v_from <> v_holder then
          return jsonb_build_object('refused', 'chain_break', 'detail', 'holder', 'current', v_holder);
        end if;
        if v_corrects is not null then
          v_reason := 'order_needed';  -- a correction never opens a second order: Commandes holds the loan
        else
          v_make := case v_kind when 'pret' then 'loan' else 'consignment' end;
          v_status := case v_kind when 'pret' then 8 else 7 end;
          v_holder := v_to;
          v_state := 'changed';
          v_reason := 'order_made';
        end if;
      else
        if v_corrects is null and v_from is not null and v_from <> v_holder then
          return jsonb_build_object('refused', 'chain_break', 'detail', 'holder', 'current', v_holder);
        end if;
        if v_to = v_holder then
          v_reason := 'same';
        else
          v_holder := v_to;
          v_state := 'changed';
        end if;
      end if;
    else  -- don / vente / succession
      if v_corrects is null and v_from is not null and v_from <> v_owner then
        return jsonb_build_object('refused', 'chain_break', 'detail', 'owner', 'current', v_owner);
      end if;
      -- « De » left empty on a step that moves the work = today's owner (the box treats it as Pem): the step names it,
      -- so the chain is whole and Revenus finds a sale from Pem (listStepSales reads « de » 13) — lead 2026-11-30.
      if v_corrects is null and v_from is null and v_to <> v_owner then
        v_from := v_owner;
      end if;
      if v_to = v_owner and v_to = v_holder then
        v_reason := 'same';
      elsif v_to = v_owner then
        v_holder := v_to;
        v_state := 'changed';
      elsif v_to = 13 then
        v_status := 2;  -- home again: the stage rule settles Disponible / En production
        v_owner := 13;
        v_holder := 13;
        v_buyer := null;  -- as an order's return does
        v_paid := false;
        v_state := 'changed';
      else
        if v_owner = 13 and v_kind = 'succession' then
          return jsonb_build_object('refused', 'bad_field', 'detail', 'succession_from_pem');
        end if;
        v_status := case when v_owner <> 13 and v_status in (6, 11) then v_status
                         when v_kind = 'vente' then 6 else 11 end;
        -- As the orders write it: the buyer / recipient is the owner the work went to (the collector portal and
        -- « Achats » read it); a past sale from Pem is paid.
        v_buyer := v_to;
        if v_owner = 13 and v_kind = 'vente' then
          v_paid := true;
        end if;
        v_close := v_owner = 13 and not (coalesce(v_w."Catalogué", false) and not coalesce(v_w."NeedsPhotograph", false));
        v_owner := v_to;
        v_holder := v_to;
        v_state := 'changed';
      end if;
    end if;
  end if;

  -- The end of production a closing step writes: the step's date, when the work has none, is not a found work (it keeps
  -- its known year), and was not started after it.
  v_end := v_close and coalesce(v_w.production_origin, '') <> 'found' and v_w.production_completed_on is null
           and (v_w.production_started_on is null or v_w.production_started_on <= v_day);

  -- ── write, all or nothing ──
  begin
    insert into public.moment (happened_on, precision, circa, kind, summary, is_private, document_id, corrects_id, source)
    values (v_day, v_prec, v_circa, 'provenance_' || v_kind, v_summary, false, v_doc, v_corrects, 'provenance')
    returning id into v_id;
    insert into public.moment_work (moment_id, oeuvre_id, role)
      select v_id, v_work, null
      union all
      select v_id, x, 'cité' from unnest(v_cited_w) x;
    insert into public.moment_person (moment_id, contact_id, role)
      select v_id, v_from, 'de' where v_from is not null
      union all
      select v_id, v_to, 'à' where v_to is not null
      union all
      select v_id, x, 'cité' from unnest(v_cited_p) x;
    perform set_config('pem.provenance_moment', v_id::text, true);
    if v_make is not null then
      -- A reconstituted order, numbered apart (as G-R-nnn): P-R-nnn for a loan, D-R-nnn for a deposit.
      select (case v_make when 'loan' then 'P' else 'D' end) || '-R-'
             || lpad((coalesce(max(substring(o.ref from '-R-(\d+)$')::int), 0) + 1)::text, 3, '0')
        into v_ref
        from public.work_order o where o.kind = v_make and o.reconstituted;
      insert into public.work_order (kind, status, ref, reconstituted, party_id, start_date, end_date, created_at, notes)
      values (v_make, 'out', v_ref, true, v_to, v_day, v_until,
              (v_day + time '12:00') at time zone 'Europe/Paris',
              'Reconstituée depuis la provenance : ' || public._provenance_date_text(v_day, v_prec, v_circa)
                || case when v_until is null then ', sans terme' else '' end)
      returning id into v_order;
      insert into public.work_order_work (order_id, oeuvre_id, line_status) values (v_order, v_work, 'active');
      update public.moment set work_order_id = v_order where id = v_id;
    end if;
    if v_corrects is not null then
      update public.moment set replaced_by = v_id where id = v_corrects;
    end if;
    if v_state = 'changed' then
      update public."Oeuvres"
         set "statusId" = v_status, "ContactID" = v_owner, "LocalisationID" = v_holder, "AcheteurID" = v_buyer,
             is_paid = v_paid,
             "PrixFinal" = case when v_kind = 'vente' and coalesce(v_w."ContactID", 13) = 13 and v_price is not null
                                then v_price else "PrixFinal" end,
             "ReturnDate" = case when v_make is not null then v_until else "ReturnDate" end,
             "Catalogué" = case when v_close then true else "Catalogué" end,
             "NeedsPhotograph" = case when v_close then false else "NeedsPhotograph" end,
             production_completed_on = case when v_close and v_end then v_day else production_completed_on end,
             production_completed_precision = case when v_close and v_end then nullif(v_prec, 'day') else production_completed_precision end,
             production_completed_circa = case when v_close and v_end then v_circa else production_completed_circa end
       where "OeuvreID" = v_work;
    end if;
    perform set_config('pem.provenance_moment', '', true);
  exception when others then
    get stacked diagnostics v_err = message_text;
    return jsonb_build_object('refused', coalesce(substring(v_err from '^([a-z_]+)'), 'error'), 'detail', v_err);
  end;

  select * into v_w from public."Oeuvres" o where o."OeuvreID" = v_work;
  return jsonb_build_object(
    'ok', true, 'id', v_id, 'state', v_state, 'reason', v_reason, 'order', v_order, 'order_ref', v_ref,
    'work', jsonb_build_object(
      'statusId', v_w."statusId", 'ContactID', v_w."ContactID", 'LocalisationID', v_w."LocalisationID",
      'AcheteurID', v_w."AcheteurID", 'is_public', v_w.is_public, 'place_id', v_w.place_id));
end;
$$;
revoke all on function public.save_provenance_step(jsonb) from public, anon;
grant execute on function public.save_provenance_step(jsonb) to authenticated;

-- ── 9. delete a step entered by mistake ─────────────────────────────────────────────────────────────────────
create or replace function public.delete_provenance_step(p_step bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m       public.moment;
  v_work    int;
  v_chain   bigint[];
  v_ver     public.oeuvre_versions;
  v_last    bigint;
  v_s       jsonb;
  v_back    boolean := false;
  v_orders  uuid[];
  v_err     text;
begin
  if not public.is_admin() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  select * into v_m from public.moment m where m.id = p_step and m.kind like 'provenance\_%' for update;
  if not found then
    return jsonb_build_object('refused', 'not_found', 'detail', 'step');
  end if;
  if v_m.replaced_by is not null then
    return jsonb_build_object('refused', 'stale', 'detail', 'step');
  end if;
  select mw.oeuvre_id into v_work from public.moment_work mw where mw.moment_id = p_step and mw.role is null;
  -- The step and every earlier version of it (its corrections chain).
  with recursive c(id) as (
    select p_step
    union all
    select m.corrects_id from public.moment m join c on m.id = c.id where m.corrects_id is not null
  )
  select array_agg(id) into v_chain from c;

  -- Did this step (or a version of it) move the work? The newest such version row is the work before the move.
  select * into v_ver from public.oeuvre_versions v
   where v.oeuvre_id = v_work and v.provenance_moment_id = any(v_chain)
   order by v.changed_at desc, v.id desc limit 1;
  if found then
    select v.id into v_last from public.oeuvre_versions v where v.oeuvre_id = v_work order by v.changed_at desc, v.id desc limit 1;
    if v_last is distinct from v_ver.id then
      return jsonb_build_object('refused', 'work_changed_since');
    end if;
    v_back := true;
  end if;

  begin
    if v_back then
      v_s := v_ver.snapshot;
      update public."Oeuvres" set
        "statusId" = (v_s->>'statusId')::int,
        "ContactID" = (v_s->>'ContactID')::int,
        "LocalisationID" = (v_s->>'LocalisationID')::int,
        "AcheteurID" = (v_s->>'AcheteurID')::int,
        is_paid = coalesce((v_s->>'is_paid')::boolean, false),
        "Catalogué" = coalesce((v_s->>'Catalogué')::boolean, "Catalogué"),
        "NeedsPhotograph" = coalesce((v_s->>'NeedsPhotograph')::boolean, "NeedsPhotograph"),
        production_completed_on = (v_s->>'production_completed_on')::date,
        production_completed_precision = v_s->>'production_completed_precision',
        production_completed_circa = coalesce((v_s->>'production_completed_circa')::boolean, false),
        place_id = (v_s->>'place_id')::int,
        "PrixFinal" = case when v_s ? 'PrixFinal' then (v_s->>'PrixFinal')::real else "PrixFinal" end,
        "ReturnDate" = case when v_s ? 'ReturnDate' then (v_s->>'ReturnDate')::date else "ReturnDate" end
       where "OeuvreID" = v_work;
    end if;
    -- The order the step opened (its own loan / deposit) goes with it: cancelled, its line removed.
    select array_agg(m.work_order_id) into v_orders from public.moment m where m.id = any(v_chain) and m.work_order_id is not null;
    if v_orders is not null then
      update public.work_order_work set line_status = 'removed', closed_at = now()
       where order_id = any(v_orders) and line_status = 'active';
      update public.work_order set status = 'cancelled' where id = any(v_orders) and status not in ('closed', 'cancelled');
    end if;
    delete from public.moment where id = any(v_chain);
  exception when others then
    get stacked diagnostics v_err = message_text;
    return jsonb_build_object('refused', coalesce(substring(v_err from '^([a-z_]+)'), 'error'), 'detail', v_err);
  end;

  return jsonb_build_object('ok', true, 'work_back', v_back,
    'orders_cancelled', (select coalesce(jsonb_agg(o.ref), '[]'::jsonb) from public.work_order o where o.id = any(v_orders)),
    'work', (
    select jsonb_build_object('statusId', o."statusId", 'ContactID', o."ContactID", 'LocalisationID', o."LocalisationID",
                              'AcheteurID', o."AcheteurID", 'is_public', o.is_public, 'place_id', o.place_id)
      from public."Oeuvres" o where o."OeuvreID" = v_work));
end;
$$;
revoke all on function public.delete_provenance_step(bigint) from public, anon;
grant execute on function public.delete_provenance_step(bigint) to authenticated;

-- ── 10. loans / deposits with no term: one reminder a year ─────────────────────────────────────────────────
create or replace function public._no_term_loans_text()
returns text language sql stable security definer set search_path = '' as $$
  select 'Prêts et dépôts sans terme — demander où ils en sont : '
         || string_agg(o.ref || ' (' || public.oeuvre_contact_label(o.party_id)
                       || coalesce(', depuis ' || to_char(o.start_date, 'YYYY'), '') || ')', ', ' order by o.start_date nulls last, o.ref)
    from public.work_order o
   where o.kind in ('loan', 'consignment') and o.status = 'out' and o.end_date is null
  having count(*) > 0
$$;
revoke all on function public._no_term_loans_text() from public, anon, authenticated;

create or replace function public._no_term_loans_refresh()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_text text := public._no_term_loans_text();
  v_id   uuid;
begin
  perform pg_advisory_xact_lock(hashtext('no_term_loans_reminder'));
  select r.id into v_id from public.suivi_reminder r
   where not r.lu and r.message like 'Prêts et dépôts sans terme — %' order by r.remind_at limit 1;
  if v_text is null then
    update public.suivi_reminder set lu = true where not lu and message like 'Prêts et dépôts sans terme — %';
  elsif v_id is not null then
    update public.suivi_reminder set message = v_text where id = v_id and message is distinct from v_text;
  else
    insert into public.suivi_reminder (message, remind_at)
    values (v_text, ((now() at time zone 'Europe/Paris')::date + interval '1 year')::date);
  end if;
end $$;
revoke all on function public._no_term_loans_refresh() from public, anon, authenticated;

create or replace function public.work_order_no_term_reminder()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind in ('loan', 'consignment')
     and (tg_op = 'INSERT' or new.status is distinct from old.status or new.end_date is distinct from old.end_date
          or new.party_id is distinct from old.party_id or new.start_date is distinct from old.start_date) then
    perform public._no_term_loans_refresh();
  end if;
  return null;
end $$;
revoke all on function public.work_order_no_term_reminder() from public, anon, authenticated;
drop trigger if exists trg_work_order_no_term_reminder on public.work_order;
create trigger trg_work_order_no_term_reminder after insert or update on public.work_order
  for each row execute function public.work_order_no_term_reminder();

-- Read → the next one a year later, while a loan with no term is still out.
create or replace function public.suivi_reminder_no_term_next()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.lu and not old.lu and new.message like 'Prêts et dépôts sans terme — %' then
    perform public._no_term_loans_refresh();
  end if;
  return null;
end $$;
revoke all on function public.suivi_reminder_no_term_next() from public, anon, authenticated;
drop trigger if exists trg_suivi_reminder_no_term_next on public.suivi_reminder;
create trigger trg_suivi_reminder_no_term_next after update of lu on public.suivi_reminder
  for each row execute function public.suivi_reminder_no_term_next();

-- Loans / deposits already out with no term when this file is applied get their reminder now.
select public._no_term_loans_refresh();

commit;
