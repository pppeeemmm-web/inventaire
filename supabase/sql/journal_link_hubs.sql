-- Journal ✦ work guess: stop proposing the same works (Kaizen #95, Pem « Yes, fix #95 », lead OK 2026-12-01).
-- Measurement + scope sheet: docs/archive/design/2026-12-01/WorkGuessHubs.scope.md (`node scripts/embed-worker/measure-hubs.mjs`).
--
-- WHAT CHANGES: the WORKS half of journal_propose_links. The ideas (concept) half is copied unchanged.
--   Before: take the raw-closest work, then test it: cos >= p_min and cos - (its mean closeness to all Journal lines) >= p_margin.
--           That margin never bit (a work's mean closeness only spans 0.47-0.55): a work close to every line kept winning.
--   Now (rule C, replay on Pem's decisions: 15/16 accepted kept, 26/27 refused kept, distinct works 31 -> 40, most repeated x4 -> x2):
--     1. pool = the 60 raw-closest live works to the line;
--     2. a work already proposed p_cap times (journal_entry_link, proposed_by 'ai', any decision, meaning pass and name pass
--        alike, every line) for lines created in the p_cap_days up to THIS line's created_at is skipped;
--     3. keep cos >= p_min and z = (cos - mean) / stddev_pop >= p_z, mean / stddev over ALL embedded Journal lines (the line
--        itself included) — « this line is unusually close to this work », scale-free per work;
--     4. best z first, at most p_k.
--   With fewer than 20 embedded Journal lines the spread is not trustworthy: the old rule (raw top-K, p_margin) applies.
--   Not built (measured: no effect or harmful): resting a work Pem refused.
--
-- DEPLOY ORDER: this SQL goes live BEFORE the PC's embed worker passes p_z / p_cap / p_cap_days (scripts/embed-worker/config.mjs,
-- index.mjs). Until then the old worker call (p_k, p_min, p_margin only) works on the new function through the defaults.
-- The old 4-argument signature is DROPPED here: left in place, the worker's 3-named-argument call would match both and fail.
--
-- GUARD: refuses to replace a function body other than the one measured (md5 of pg_get_functiondef). Re-running this file
-- after it is live is harmless (the old signature is gone, the guard is skipped).
-- SECURITY DEFINER kept (unchanged behaviour; service_role has INSERT / UPDATE / SELECT on journal_entry_link and the insert
-- triggers only test auth.uid(), so invoker would probably work too, but nothing is gained). search_path fixed.
-- Grants: execute for service_role (the worker) only; revoked from public, anon, authenticated.

do $guard$
declare old_oid regprocedure := to_regprocedure('public.journal_propose_links(integer,integer,double precision,double precision)');
begin
  if old_oid is not null and md5(pg_get_functiondef(old_oid)) <> 'ef031a0ac750f88f5686f221af599c6c' then
    raise exception 'journal_propose_links: live body is not the one measured (md5 %); read it, re-measure, then update this file', md5(pg_get_functiondef(old_oid));
  end if;
end
$guard$;

create or replace function public.journal_propose_links(
  p_limit integer default 50,
  p_k integer default 3,
  p_min double precision default 0.60,
  p_margin double precision default 0.03,
  p_z double precision default 1.0,
  p_cap integer default 2,
  p_cap_days integer default 14
)
returns integer
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  r record;
  n_done int := 0;
  n_lines int;
begin
  -- Embedded Journal lines: the population the per-work mean / spread is read from.
  select count(*) into n_lines from public.nodes where node_type = 'journal_entry' and embedding is not null;

  for r in
    select je.id, je.created_at, n.embedding_status, n.embedding
    from public.journal_entry je
    join public.nodes n on n.node_type = 'journal_entry' and n.source_pk = je.id::text
    where je.ai_links_at is null
      and n.embedding_status in ('ok', 'skipped')
    order by je.id
    limit p_limit
  loop
    if r.embedding_status = 'ok' and r.embedding is not null then
      if n_lines >= 20 then
        -- Rule C (see header).
        insert into public.journal_entry_link (entry_id, oeuvre_id, relation, proposed_by, created_by)
        select r.id, s.oid, 'about', 'ai', null
        from (
          select p.oid, p.score, (p.score - st.mu) / nullif(st.sd, 0) as z
          from (
            select w.source_pk::int as oid, w.embedding as emb, 1 - (w.embedding <=> r.embedding) as score
            from public.nodes w
            join public."Oeuvres" o on o."OeuvreID"::text = w.source_pk and o.deleted_at is null
            where w.node_type = 'oeuvre' and w.embedding is not null
            order by w.embedding <=> r.embedding
            limit 60
          ) p
          cross join lateral (
            select avg(1 - (p.emb <=> e.embedding)) as mu, stddev_pop(1 - (p.emb <=> e.embedding)) as sd
            from public.nodes e
            where e.node_type = 'journal_entry' and e.embedding is not null
          ) st
          where p.score >= p_min
            and (
              select count(*)
              from public.journal_entry_link l
              join public.journal_entry je2 on je2.id = l.entry_id
              where l.oeuvre_id = p.oid
                and l.proposed_by = 'ai'
                and l.entry_id <> r.id
                and je2.created_at >= r.created_at - make_interval(days => p_cap_days)
                and je2.created_at <= r.created_at
            ) < p_cap
        ) s
        where s.z >= p_z
        order by s.z desc
        limit p_k
        on conflict do nothing;
      else
        -- Too few lines for a spread: the former rule.
        insert into public.journal_entry_link (entry_id, oeuvre_id, relation, proposed_by, created_by)
        select r.id, s.oid, 'about', 'ai', null
        from (
          select w.source_pk::int as oid, w.embedding as emb, 1 - (w.embedding <=> r.embedding) as score
          from public.nodes w
          join public."Oeuvres" o on o."OeuvreID"::text = w.source_pk and o.deleted_at is null
          where w.node_type = 'oeuvre' and w.embedding is not null
          order by w.embedding <=> r.embedding
          limit p_k
        ) s
        where s.score >= p_min
          and s.score - (
            select avg(1 - (s.emb <=> e.embedding))
            from public.nodes e
            where e.node_type = 'journal_entry' and e.embedding is not null
          ) >= p_margin
        on conflict do nothing;
      end if;

      -- Ideas half: unchanged from the body measured (md5 ef031a0a…).
      insert into public.journal_entry_link (entry_id, concept_id, relation, proposed_by, created_by)
      select r.id, s.cid, 'about', 'ai', null
      from (
        select c.source_pk::uuid as cid, c.embedding as emb, 1 - (c.embedding <=> r.embedding) as score
        from public.nodes c
        where c.node_type = 'concept' and c.embedding is not null
        order by c.embedding <=> r.embedding
        limit p_k
      ) s
      where s.score >= p_min
        and s.score - (
          select avg(1 - (s.emb <=> e.embedding))
          from public.nodes e
          where e.node_type = 'journal_entry' and e.embedding is not null
        ) >= p_margin
      on conflict do nothing;
    end if;

    update public.journal_entry set ai_links_at = now() where id = r.id;
    n_done := n_done + 1;
  end loop;
  return n_done;
end;
$function$;

comment on function public.journal_propose_links(integer, integer, double precision, double precision, double precision, integer, integer) is
  'PC embed worker: ✦ proposals for new Journal lines. Works half = rule C (per-work z over the Journal lines, best of the 60 closest, cap p_cap per p_cap_days); ideas half = raw top-K with p_margin. docs/archive/design/2026-12-01/WorkGuessHubs.scope.md';

revoke execute on function public.journal_propose_links(integer, integer, double precision, double precision, double precision, integer, integer) from public, anon, authenticated;
grant execute on function public.journal_propose_links(integer, integer, double precision, double precision, double precision, integer, integer) to service_role;

-- The old 4-argument signature is replaced, not overloaded.
drop function if exists public.journal_propose_links(integer, integer, double precision, double precision);
