-- « c. » dates and decades — design docs/archive/design/2026-11-29/CircaAndProvenance.md §1–3 + §6 (Pem's answers win).
--
-- What it does (one transaction):
--   1. One « c. » flag (boolean, default false) beside every dated field: the date is a guess at the precision shown.
--      Oeuvres.annee_circa / production_started_circa / production_completed_circa / fate_circa,
--      work_creation_step.date_circa, Contact.born_circa / died_circa, moment.circa, journal_entry.event_circa
--      (+ journal_entry_day_change.from_circa / to_circa), condition_report.event_circa, stock_item.acquired_circa,
--      document.doc_date_circa.
--   2. A new precision « decade » (« années 1990 »), stored as the decade's first day (YYY0-01-01, CHECK like the year
--      one): every *_precision CHECK is rebuilt with it. Oeuvres."Année" gains annee_precision (null = year, or
--      'decade'); document gains doc_date_precision (null = day). A decade sorts with its first year by itself.
--   3. The doors pass the flag through, patched in place from their stored body (an anchor that does not match
--      exactly once stops the file — the live bodies drift; nothing is rebuilt from a stale copy):
--      save_contact (born_circa, died_circa), save_stock_item (acquired_circa), save_moment (circa + decade),
--      journal_move_entry (new p_circa, decade; the day-change line keeps both flags), journal_entry_guard (the flag
--      moves only with the day, like the precision), condition_report_fate_sync (fate_circa follows the report),
--      oeuvre_production_span (an « Année » filled from the end date takes its « c. » and its decade).
--   4. One read-only view date_guesses (security_invoker: each reader's own RLS) = every date marked « c. » or held
--      to a decade, with its home, record, work and a label. The Overview counts it (principle 7).
--
-- Not here: the 641 works with no year (the « Année » gap, apart — §6.6); the provenance box (§4, next batch).
-- Writers in the app that write these tables directly (saveWork, condition reports, creation steps, journal
-- entries, Vault) pass the flag themselves; the columns default to false, so an old writer stays correct.
--
-- Proved on the throwaway copy with circa_dates.test.sql. NOT applied to live: the lead applies it with Pem's OK,
-- then `npm run gen:types`.

begin;

-- ── helper: patch a function from its stored body, each anchor exactly once ──────────────────────────────────
create or replace function pg_temp.circa_patch(p_fn regprocedure, p_pairs text[])
returns void language plpgsql as $$
declare
  -- Line ends ignored on both sides: a body stored from a CRLF copy keeps CR LF, and this file may be run from a CRLF
  -- checkout while live bodies are LF. The patched body is stored with LF.
  v_src text := replace(pg_get_functiondef(p_fn), E'\r', '');
  v_a text;
  v_b text;
  v_n int;
  i int;
begin
  for i in 1 .. array_length(p_pairs, 1) by 2 loop
    v_a := replace(p_pairs[i], E'\r', '');
    v_b := replace(p_pairs[i + 1], E'\r', '');
    -- already patched (a re-run): skip this pair.
    continue when position(v_b in v_src) > 0;
    v_n := (length(v_src) - length(replace(v_src, v_a, ''))) / length(v_a);
    if v_n <> 1 then
      raise exception 'circa_patch %: anchor found % times: %', p_fn, v_n, v_a;
    end if;
    v_src := replace(v_src, v_a, v_b);
  end loop;
  execute v_src;
end $$;

-- ── 1. columns ────────────────────────────────────────────────────────────────────────────────────────────────
alter table public."Oeuvres"
  add column if not exists annee_precision text,
  add column if not exists annee_circa boolean not null default false,
  add column if not exists production_started_circa boolean not null default false,
  add column if not exists production_completed_circa boolean not null default false,
  add column if not exists fate_circa boolean not null default false;
alter table public.work_creation_step add column if not exists date_circa boolean not null default false;
alter table public."Contact"
  add column if not exists born_circa boolean not null default false,
  add column if not exists died_circa boolean not null default false;
alter table public.moment add column if not exists circa boolean not null default false;
alter table public.journal_entry add column if not exists event_circa boolean not null default false;
alter table public.journal_entry_day_change
  add column if not exists from_circa boolean not null default false,
  add column if not exists to_circa boolean not null default false;
alter table public.condition_report add column if not exists event_circa boolean not null default false;
alter table public.stock_item add column if not exists acquired_circa boolean not null default false;
alter table public.document
  add column if not exists doc_date_precision text,
  add column if not exists doc_date_circa boolean not null default false;

comment on column public."Oeuvres".annee_precision is 'null = year; ''decade'' = « années 1990 » (Année = YYY0-01-01)';
comment on column public."Oeuvres".annee_circa is '« c. »: the year (or decade) is a guess';
-- The public site reads Oeuvres through column grants (anon has 13 columns, « Année » among them): « c. 1999 » and
-- « années 1990 » show there as typed (§6.4), so the two year columns join them. No other new column goes to anon.
grant select (annee_precision, annee_circa) on public."Oeuvres" to anon;

comment on column public.document.doc_date_precision is 'null = day; month / year / decade (doc_date = first day)';

-- ── 2. CHECKs: « decade » everywhere, decade shape, « c. » only on a date ─────────────────────────────────────
-- Precision values
alter table public."Contact" drop constraint if exists contact_born_precision_chk,
  add constraint contact_born_precision_chk check (born_precision is null or born_precision in ('day', 'month', 'year', 'decade'));
alter table public."Contact" drop constraint if exists contact_died_precision_chk,
  add constraint contact_died_precision_chk check (died_precision is null or died_precision in ('day', 'month', 'year', 'decade'));
alter table public."Oeuvres" drop constraint if exists "Oeuvres_production_completed_precision_check",
  add constraint "Oeuvres_production_completed_precision_check" check (production_completed_precision in ('year', 'month', 'day', 'decade'));
alter table public."Oeuvres" drop constraint if exists "Oeuvres_production_started_precision_check",
  add constraint "Oeuvres_production_started_precision_check" check (production_started_precision in ('year', 'month', 'day', 'decade'));
alter table public."Oeuvres" drop constraint if exists oeuvres_fate_ck,
  add constraint oeuvres_fate_ck check ((fate is null or fate in ('destroyed', 'lost', 'stolen'))
    and (fate_precision is null or fate_precision in ('year', 'month', 'day', 'decade')));
alter table public.stock_item drop constraint if exists stock_item_acquired_precision_ck,
  add constraint stock_item_acquired_precision_ck check (acquired_precision is null or acquired_precision in ('day', 'month', 'year', 'decade'));
alter table public.condition_report drop constraint if exists condition_report_event_ck,
  add constraint condition_report_event_ck check (
    (event_precision is null or event_precision in ('year', 'month', 'day', 'decade'))
    and ((event_on is null) = (event_precision is null))
    and (kind <> 'examination' or (event_on is null and resolved_on is null))
    and (kind <> 'destroyed' or resolved_on is null));
alter table public.journal_entry drop constraint if exists journal_entry_precision_ck,
  add constraint journal_entry_precision_ck check (event_precision in ('day', 'month', 'year', 'decade'));
alter table public.work_creation_step drop constraint if exists work_creation_step_date_precision_check,
  add constraint work_creation_step_date_precision_check check (date_precision in ('year', 'month', 'day', 'decade'));
alter table public.moment drop constraint if exists moment_precision_check,
  add constraint moment_precision_check check (precision in ('day', 'month', 'year', 'decade'));
alter table public."Oeuvres" drop constraint if exists oeuvres_annee_precision_ck,
  add constraint oeuvres_annee_precision_ck check (annee_precision is null or annee_precision in ('year', 'decade'));
alter table public.document drop constraint if exists document_doc_date_precision_ck,
  add constraint document_doc_date_precision_ck check (doc_date_precision is null or doc_date_precision in ('day', 'month', 'year', 'decade'));

-- Shapes: the existing year / month shapes gain the decade (works); elsewhere a decade shape alone.
alter table public."Oeuvres" drop constraint if exists oeuvres_production_completed_precision_ck,
  add constraint oeuvres_production_completed_precision_ck check (production_completed_precision is null or production_completed_on is null
    or production_completed_precision = 'day'
    or (production_completed_precision = 'month' and extract(day from production_completed_on) = 1)
    or (production_completed_precision = 'year' and to_char(production_completed_on, 'MM-DD') = '01-01')
    or (production_completed_precision = 'decade' and to_char(production_completed_on, 'MM-DD') = '01-01' and extract(year from production_completed_on)::int % 10 = 0));
alter table public."Oeuvres" drop constraint if exists oeuvres_production_started_precision_ck,
  add constraint oeuvres_production_started_precision_ck check (production_started_precision is null or production_started_on is null
    or production_started_precision = 'day'
    or (production_started_precision = 'month' and extract(day from production_started_on) = 1)
    or (production_started_precision = 'year' and to_char(production_started_on, 'MM-DD') = '01-01')
    or (production_started_precision = 'decade' and to_char(production_started_on, 'MM-DD') = '01-01' and extract(year from production_started_on)::int % 10 = 0));
alter table public.work_creation_step drop constraint if exists work_creation_step_precision_ck,
  add constraint work_creation_step_precision_ck check (date_precision is null or date_precision = 'day'
    or (date_precision = 'month' and extract(day from on_date) = 1)
    or (date_precision = 'year' and to_char(on_date, 'MM-DD') = '01-01')
    or (date_precision = 'decade' and to_char(on_date, 'MM-DD') = '01-01' and extract(year from on_date)::int % 10 = 0));

-- decade shape: YYY0-01-01
alter table public."Oeuvres" drop constraint if exists oeuvres_annee_decade_ck,
  add constraint oeuvres_annee_decade_ck check (annee_precision is distinct from 'decade' or "Année" is null
    or (to_char("Année", 'MM-DD') = '01-01' and extract(year from "Année")::int % 10 = 0));
alter table public."Oeuvres" drop constraint if exists oeuvres_fate_decade_ck,
  add constraint oeuvres_fate_decade_ck check (fate_precision is distinct from 'decade' or fate_on is null
    or (to_char(fate_on, 'MM-DD') = '01-01' and extract(year from fate_on)::int % 10 = 0));
alter table public."Contact" drop constraint if exists contact_born_decade_ck,
  add constraint contact_born_decade_ck check (born_precision is distinct from 'decade' or born_on is null
    or (to_char(born_on, 'MM-DD') = '01-01' and extract(year from born_on)::int % 10 = 0));
alter table public."Contact" drop constraint if exists contact_died_decade_ck,
  add constraint contact_died_decade_ck check (died_precision is distinct from 'decade' or died_on is null
    or (to_char(died_on, 'MM-DD') = '01-01' and extract(year from died_on)::int % 10 = 0));
alter table public.moment drop constraint if exists moment_decade_ck,
  add constraint moment_decade_ck check (precision <> 'decade'
    or (to_char(happened_on, 'MM-DD') = '01-01' and extract(year from happened_on)::int % 10 = 0));
alter table public.journal_entry drop constraint if exists journal_entry_decade_ck,
  add constraint journal_entry_decade_ck check (event_precision <> 'decade'
    or (to_char(event_on, 'MM-DD') = '01-01' and extract(year from event_on)::int % 10 = 0));
alter table public.condition_report drop constraint if exists condition_report_decade_ck,
  add constraint condition_report_decade_ck check (event_precision is distinct from 'decade' or event_on is null
    or (to_char(event_on, 'MM-DD') = '01-01' and extract(year from event_on)::int % 10 = 0));
alter table public.stock_item drop constraint if exists stock_item_acquired_decade_ck,
  add constraint stock_item_acquired_decade_ck check (acquired_precision is distinct from 'decade' or acquired_on is null
    or (to_char(acquired_on, 'MM-DD') = '01-01' and extract(year from acquired_on)::int % 10 = 0));
alter table public.document drop constraint if exists document_doc_date_decade_ck,
  add constraint document_doc_date_decade_ck check (doc_date_precision is distinct from 'decade' or doc_date is null
    or (to_char(doc_date, 'MM-DD') = '01-01' and extract(year from doc_date)::int % 10 = 0));

-- « c. » sits on a date, never on nothing
alter table public."Oeuvres" drop constraint if exists oeuvres_circa_ck,
  add constraint oeuvres_circa_ck check ((not annee_circa or "Année" is not null)
    and (not production_started_circa or production_started_on is not null)
    and (not production_completed_circa or production_completed_on is not null)
    and (not fate_circa or fate_on is not null));
alter table public.work_creation_step drop constraint if exists work_creation_step_circa_ck,
  add constraint work_creation_step_circa_ck check (not date_circa or on_date is not null);
alter table public."Contact" drop constraint if exists contact_circa_ck,
  add constraint contact_circa_ck check ((not born_circa or born_on is not null) and (not died_circa or died_on is not null));
alter table public.condition_report drop constraint if exists condition_report_circa_ck,
  add constraint condition_report_circa_ck check (not event_circa or event_on is not null);
alter table public.stock_item drop constraint if exists stock_item_circa_ck,
  add constraint stock_item_circa_ck check (not acquired_circa or acquired_on is not null);
alter table public.document drop constraint if exists document_circa_ck,
  add constraint document_circa_ck check (not doc_date_circa or doc_date is not null);

-- ── 3. doors ──────────────────────────────────────────────────────────────────────────────────────────────────
select pg_temp.circa_patch('public.save_contact(jsonb)'::regprocedure, array[
  $a$'died_precision',$a$, $b$'died_precision', 'born_circa', 'died_circa',$b$]);

select pg_temp.circa_patch('public.save_stock_item(jsonb)'::regprocedure, array[
  $a$'acquired_precision',$a$, $b$'acquired_precision', 'acquired_circa',$b$]);

select pg_temp.circa_patch('public.save_moment(jsonb)'::regprocedure, array[
  $a$coalesce(p->>'precision', 'day') not in ('day', 'month', 'year')$a$,
  $b$coalesce(p->>'precision', 'day') not in ('day', 'month', 'year', 'decade')$b$,
  $a$if jsonb_typeof(v_people) <> 'array'$a$,
  $b$if p->>'precision' = 'decade' then
    v_day := make_date((extract(year from v_day)::int / 10) * 10, 1, 1);
  end if;
  if jsonb_typeof(v_people) <> 'array'$b$,
  $a$insert into public.moment (happened_on, precision, kind,$a$,
  $b$insert into public.moment (happened_on, precision, circa, kind,$b$,
  $a$values (v_day, coalesce(p->>'precision', 'day'), p->>'kind',$a$,
  $b$values (v_day, coalesce(p->>'precision', 'day'), coalesce((p->>'circa')::boolean, false), p->>'kind',$b$]);

select pg_temp.circa_patch('public.journal_entry_guard()'::regprocedure, array[
  $a$or new.event_precision is distinct from old.event_precision)$a$,
  $b$or new.event_precision is distinct from old.event_precision or new.event_circa is distinct from old.event_circa)$b$]);

-- journal_move_entry gains p_circa: the patched body is a new overload; the old one goes, the grant follows.
do $mv$ begin
if to_regprocedure('public.journal_move_entry(bigint, date, text)') is not null then
perform pg_temp.circa_patch('public.journal_move_entry(bigint, date, text)'::regprocedure, array[
  $a$p_precision text DEFAULT 'day'::text)$a$,
  $b$p_precision text DEFAULT 'day'::text, p_circa boolean DEFAULT false)$b$,
  $a$p_precision not in ('day', 'month', 'year')$a$,
  $b$p_precision not in ('day', 'month', 'year', 'decade')$b$,
  $a$v_day := case p_precision when 'year'$a$,
  $b$v_day := case p_precision when 'decade' then make_date((extract(year from p_day)::int / 10) * 10, 1, 1) when 'year'$b$,
  $a$p_precision = v_root.event_precision then$a$,
  $b$p_precision = v_root.event_precision and coalesce(p_circa, false) = v_root.event_circa then$b$,
  $a$(entry_id, from_day, from_precision, to_day, to_precision, changed_by)$a$,
  $b$(entry_id, from_day, from_precision, to_day, to_precision, changed_by, from_circa, to_circa)$b$,
  $a$v_day, p_precision, v_uid)$a$,
  $b$v_day, p_precision, v_uid, v_root.event_circa, coalesce(p_circa, false))$b$,
  $a$event_precision = p_precision$a$,
  $b$event_precision = p_precision, event_circa = coalesce(p_circa, false)$b$]);
drop function public.journal_move_entry(bigint, date, text);
end if;
end $mv$;
revoke all on function public.journal_move_entry(bigint, date, text, boolean) from public, anon;
grant execute on function public.journal_move_entry(bigint, date, text, boolean) to authenticated, service_role;

select pg_temp.circa_patch('public.condition_report_fate_sync()'::regprocedure, array[
  $a$v_prec text;$a$, $b$v_prec text;
  v_circa boolean;$b$,
  $a$else r.event_precision end$a$, $b$else r.event_precision end,
         (r.event_on is not null and r.event_circa)$b$,
  $a$into v_kind, v_on, v_prec$a$, $b$into v_kind, v_on, v_prec, v_circa$b$,
  $a$v_prec := null;$a$, $b$v_prec := null; v_circa := false;$b$,
  $a$fate_precision = v_prec,$a$, $b$fate_precision = v_prec, fate_circa = coalesce(v_circa, false),$b$,
  $a$(fate, fate_on, fate_precision, status_before_fate,$a$, $b$(fate, fate_on, fate_precision, fate_circa, status_before_fate,$b$,
  $a$(v_kind, v_on, v_prec, v_before, v_status)$a$, $b$(v_kind, v_on, v_prec, coalesce(v_circa, false), v_before, v_status)$b$]);

select pg_temp.circa_patch('public.oeuvre_production_span()'::regprocedure, array[
  -- Becomes Prêt (end = today, a day) / leaves Prêt (end cleared): the end's « c. » goes with it (oeuvres_circa_ck).
  $a$new.production_completed_on := today;$a$, $b$new.production_completed_on := today;
        new.production_completed_circa := false;$b$,
  $a$new.production_completed_on := null;$a$, $b$new.production_completed_on := null;
      new.production_completed_circa := false;$b$,
  $a$new."Année" := make_date(extract(year from new.production_completed_on)::int, 1, 1);$a$,
  $b$new."Année" := case when new.production_completed_precision = 'decade'
      then make_date((extract(year from new.production_completed_on)::int / 10) * 10, 1, 1)
      else make_date(extract(year from new.production_completed_on)::int, 1, 1) end;
    new.annee_precision := case when new.production_completed_precision = 'decade' then 'decade' end;
    new.annee_circa := coalesce(new.production_completed_circa, false);$b$,
  -- « Reprise en production (fin précédente : …) »: the previous end as it was known (§6.9), not always a day.
  $a$|| to_char(old.production_completed_on, 'YYYY/MM/DD') || ')'$a$,
  $b$|| case when old.production_completed_circa then 'c. ' else '' end
          || case coalesce(old.production_completed_precision, 'day')
               when 'decade' then 'années ' || to_char(old.production_completed_on, 'YYYY')
               when 'year' then to_char(old.production_completed_on, 'YYYY')
               when 'month' then to_char(old.production_completed_on, 'YYYY/MM')
               else to_char(old.production_completed_on, 'YYYY/MM/DD') end || ')'$b$]);

-- The Historique line the database writes (oeuvre_history, bodies in found_work_history_line.sql and
-- work_state_rules.sql; patched from the LIVE body, checked read-only 2026-11-30). §6.9: the line carries the true date
-- as known — a destroyed / lost / stolen work's date with its decade and « c. » (« [c. années 1990] Détruite »), and
-- the found work's year with its « c. » / decade (« Retrouvée — œuvre oubliée… (c. 1999) », « (années 1990) »). The
-- day it was noted stays where it already is (the line's own date for the found work, « — constat du … » for a fate).
select pg_temp.circa_patch('public.oeuvre_history()'::regprocedure, array[
  $a$case coalesce(new.fate_precision, 'day')$a$,
  $b$case when new.fate_circa and new.fate_on is not null then 'c. ' else '' end
            || case coalesce(new.fate_precision, 'day')
                     when 'decade' then 'années ' || to_char(coalesce(new.fate_on, v_exam), 'YYYY')$b$,
  $a$' (' || to_char(new."Année", 'YYYY') || ')'$a$,
  $b$' (' || case when new.annee_circa then 'c. ' else '' end
                               || case when new.annee_precision = 'decade' then 'années ' else '' end
                               || to_char(new."Année", 'YYYY') || ')'$b$]);

-- A work's year (Pem 2026-11-30; TS twin lib/dated.ts workYearSpan, lib/work-periods.ts workWhen):
--   · the period: a decade with no finish year inside it gives no year — no automatic period, it is chosen by hand
--     (the card asks, Inventory « Périodes à trancher », and date_guesses lists it as « période à choisir »);
--     a decade with a finish year inside reads that year;
--   · the search text: a work answers to every year of its span — « années 1990 (1990 … 1999) », a production start
--     before its year « 1992 (1990 1991 1992) » — and a « c. » year to 3 years more each side, « c. 1999 (1996 … 2002) »
--     (nearest years read closest by the embedding).
select pg_temp.circa_patch('public.oeuvre_search_text(integer)'::regprocedure, array[
  $a$sup."Support", y.yr::text)$a$,
  $b$sup."Support", y.yr_text)$b$,
  $a$      coalesce(
        extract(year from o."Année"),$a$,
  $b$      (case
        when o.annee_precision = 'decade' then
          case when o.production_completed_on is not null
                and coalesce(o.production_completed_precision, 'day') <> 'decade'
                and extract(year from o.production_completed_on)
                    between extract(year from o."Année") and extract(year from o."Année") + 9
               then extract(year from o.production_completed_on) end
        else coalesce(
        extract(year from o."Année"),$b$,
  -- a decade production start or a decade creation line gives no year either (no automatic period)
  $a$        extract(year from o.production_started_on),
        (select extract(year from max(st.on_date)) from public.work_creation_step st where st.oeuvre_id = o."OeuvreID")$a$,
  $b$        case when coalesce(o.production_started_precision, 'day') <> 'decade' then extract(year from o.production_started_on) end,
        (select case when coalesce(st.date_precision, 'day') <> 'decade' then extract(year from st.on_date) end
           from public.work_creation_step st where st.oeuvre_id = o."OeuvreID" and st.on_date is not null
          order by st.on_date desc, st.id desc limit 1)$b$,
  $a$      )::int as yr
  ) y$a$,
  $b$      ) end)::int as yr,
      case
        when o."Année" is null then
          coalesce(extract(year from o.production_started_on),
                   (select extract(year from max(st.on_date)) from public.work_creation_step st where st.oeuvre_id = o."OeuvreID"))::int::text
        else (
          select case when o.annee_circa then 'c. ' else '' end
              || case when o.annee_precision = 'decade' then 'années ' || sp.dec else sp.anchor::text end
              || case when o.annee_circa or sp.lo < sp.anchor
                      then ' (' || (select string_agg(g::text, ' ' order by g) from generate_series(sp.lo - sp.r, sp.anchor + sp.r) g) || ')'
                      else '' end
            from (
              select d.dec,
                     case when o.annee_precision = 'decade' then
                       case when o.production_completed_on is not null
                             and coalesce(o.production_completed_precision, 'day') <> 'decade'
                             and extract(year from o.production_completed_on)::int between d.dec and d.dec + 9
                            then extract(year from o.production_completed_on)::int else d.dec + 9 end
                     else extract(year from o."Année")::int end as anchor,
                     least(case when o.annee_precision = 'decade' then d.dec else extract(year from o."Année")::int end,
                           coalesce(extract(year from o.production_started_on)::int, 9999)) as lo,
                     case when o.annee_circa then 3 else 0 end as r
                from (select extract(year from o."Année")::int / 10 * 10 as dec) d
            ) sp)
      end as yr_text
  ) y$b$]);

-- The search text is re-read when the year's precision / « c. » or the production end changes too (the trigger in
-- oeuvre_search_text_wider.sql listed only "Année" and production_started_on). Existing works need no re-mark: on
-- 30/11 none has a production start before its year, and the precision / « c. » columns are new.
drop trigger if exists graph_oeuvre_embedding_dirty on public."Oeuvres";
create trigger graph_oeuvre_embedding_dirty
after update of "Titre", "Commentaires", "Technique", "Support", "Année", annee_precision, annee_circa,
  production_started_on, production_started_precision, production_completed_on, production_completed_precision
on public."Oeuvres"
for each row execute function graph_trg_oeuvre_embedding_dirty();

-- ── 4. the view the Overview counts ───────────────────────────────────────────────────────────────────────────
create or replace view public.date_guesses with (security_invoker = true) as
  select 'work'::text as home, o."OeuvreID"::text as record_id, o."OeuvreID" as work_id, 'annee'::text as field,
         o."Année" as on_date, coalesce(o.annee_precision, 'year') as precision, o.annee_circa as circa, o."Titre" as label
    from public."Oeuvres" o
   where o.deleted_at is null and o."Année" is not null and (o.annee_circa or o.annee_precision = 'decade')
  union all
  select 'work', o."OeuvreID"::text, o."OeuvreID", 'production_started', o.production_started_on,
         coalesce(o.production_started_precision, 'day'), o.production_started_circa, o."Titre"
    from public."Oeuvres" o
   where o.deleted_at is null and o.production_started_on is not null
     and (o.production_started_circa or o.production_started_precision = 'decade')
  union all
  select 'work', o."OeuvreID"::text, o."OeuvreID", 'production_completed', o.production_completed_on,
         coalesce(o.production_completed_precision, 'day'), o.production_completed_circa, o."Titre"
    from public."Oeuvres" o
   where o.deleted_at is null and o.production_completed_on is not null
     and (o.production_completed_circa or o.production_completed_precision = 'decade')
  union all
  select 'work', o."OeuvreID"::text, o."OeuvreID", 'fate_on', o.fate_on,
         coalesce(o.fate_precision, 'day'), o.fate_circa, o."Titre"
    from public."Oeuvres" o
   where o.deleted_at is null and o.fate_on is not null and (o.fate_circa or o.fate_precision = 'decade')
  union all
  -- « période à choisir »: a decade work with no day to place it and no period chosen by hand (oeuvre_search_text)
  select 'work', o."OeuvreID"::text, o."OeuvreID", 'period', o."Année", 'decade', o.annee_circa, o."Titre"
    from public."Oeuvres" o
   where o.deleted_at is null and o.annee_precision = 'decade' and o."Année" is not null
     and not exists (select 1 from public.work_period_override ov where ov.oeuvre_id = o."OeuvreID")
     and not (o.production_completed_on is not null and coalesce(o.production_completed_precision, 'day') <> 'decade'
              and extract(year from o.production_completed_on) between extract(year from o."Année") and extract(year from o."Année") + 9)
     and not (o.production_completed_on is not null and coalesce(o.production_completed_precision, 'day') in ('day', 'month'))
     and not (o.production_started_on is not null and coalesce(o.production_started_precision, 'day') in ('day', 'month'))
     and not exists (select 1 from public.work_creation_step st where st.oeuvre_id = o."OeuvreID" and st.date_precision = 'day')
  union all
  select 'creation_step', s.id::text, s.oeuvre_id, 'on_date', s.on_date, s.date_precision, s.date_circa, o."Titre"
    from public.work_creation_step s join public."Oeuvres" o on o."OeuvreID" = s.oeuvre_id and o.deleted_at is null
   where s.on_date is not null and (s.date_circa or s.date_precision = 'decade')
  union all
  select 'condition', r.id::text, r.oeuvre_id, 'event_on', r.event_on, r.event_precision, r.event_circa, o."Titre"
    from public.condition_report r join public."Oeuvres" o on o."OeuvreID" = r.oeuvre_id and o.deleted_at is null
   where r.event_on is not null and (r.event_circa or r.event_precision = 'decade')
  union all
  select 'person', c."ContactID"::text, null::int, 'born_on', c.born_on, coalesce(c.born_precision, 'day'), c.born_circa,
         coalesce(nullif(btrim(concat_ws(' ', c."Prénom", c."Nom")), ''), c."NomInstitution")
    from public."Contact" c
   -- As the app hides cards (search, link pickers): an archived card from everyone, a private one from non-admins.
   where c.born_on is not null and (c.born_circa or c.born_precision = 'decade')
     and c.archived_at is null and (c.is_private is not true or public.is_admin())
  union all
  select 'person', c."ContactID"::text, null::int, 'died_on', c.died_on, coalesce(c.died_precision, 'day'), c.died_circa,
         coalesce(nullif(btrim(concat_ws(' ', c."Prénom", c."Nom")), ''), c."NomInstitution")
    from public."Contact" c
   where c.died_on is not null and (c.died_circa or c.died_precision = 'decade')
     and c.archived_at is null and (c.is_private is not true or public.is_admin())
  union all
  select 'moment', m.id::text, null::int, 'happened_on', m.happened_on, m.precision, m.circa, left(m.summary, 120)
    from public.moment m
   where m.replaced_by is null and (m.circa or m.precision = 'decade')
  union all
  -- The text shown is the latest visible correction's, as on every Journal screen (lib/journal-corrections.ts).
  select 'journal', j.id::text, null::int, 'event_on', j.event_on, j.event_precision, j.event_circa,
         left(coalesce((select c.body from public.journal_entry c
                          where c.corrects_id = j.id and c.hidden_at is null
                          order by c.created_at desc, c.id desc limit 1), j.body), 120)
    from public.journal_entry j
   where j.corrects_id is null and j.hidden_at is null and (j.event_circa or j.event_precision = 'decade')
  union all
  select 'stock', s.id::text, null::int, 'acquired_on', s.acquired_on, coalesce(s.acquired_precision, 'day'), s.acquired_circa, s.name
    from public.stock_item s
   where s.acquired_on is not null and (s.acquired_circa or s.acquired_precision = 'decade')
  union all
  select 'paper', d.id::text, d.oeuvre_id, 'doc_date', d.doc_date,
         coalesce(d.doc_date_precision, 'day'), d.doc_date_circa, d.name
    from public.document d
   where d.doc_date is not null and (d.doc_date_circa or d.doc_date_precision = 'decade');

comment on view public.date_guesses is '« c. » dates and decades to firm up, every home (Overview « n dates c. à préciser »). Read-only; RLS of each table applies (security_invoker).';
-- Revoke first (a new view inherits default privileges, insert / update included), then read only.
revoke all on public.date_guesses from public, anon, authenticated;
grant select on public.date_guesses to authenticated, service_role;

commit;
