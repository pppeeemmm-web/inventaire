-- Test for journal_link_hubs.sql — on the THROWAWAY Docker copy only, NEVER live:
--   Get-Content supabase/sql/journal_link_hubs.sql      | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
--   Get-Content supabase/sql/journal_link_hubs.test.sql | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
-- One transaction, ROLLED BACK. Last line: « journal_link_hubs test: all passed ».
--
-- Fixture (made here; the copy has no embeddings): 3 works H (a hub), S, S2 and 3 ideas C1..C3 are unit vectors on their own
-- axis; 30 Journal lines are unit vectors whose cosine to each of them is chosen (the rest of the length sits on a private
-- axis, so lines are near-orthogonal to each other):
--   cos to H : L1 .70, L2-L15 .30, L16-L30 .80      (mean .563, spread .248  ->  z of L1 = 0.55, H fails z >= 1)
--   cos to S : L1-L4 .65, others .20                 (z of L1 = 2.5)
--   cos to S2: L3, L4 .61, L16-L30 .45, others .20   (z of L3 = 1.8: S2 passes z >= 1 but ranks BELOW S (2.5), so only the cap can put S2 first)
--   ideas    : C1 .75 on L5; C2 .62 on L6-L15; C3 .58 on L7 (< .60); .10 / 0 elsewhere
--   L28 is 20 days old and already carries an AI proposal of S (outside the 14-day window of L1-L4).
-- « Old » = the live body measured (md5 ef031a0a… of pg_get_functiondef, prosrc md5 b364cba6…) under a test-only name.

begin;
set local search_path to public, extensions;

select set_config('t.a', (select id::text from auth.users where email = 'pem.stress@example.test'), true);

-- ── the OLD function, verbatim, test-only name ──
create function public.zz_old_journal_propose_links(p_limit integer, p_k integer, p_min double precision, p_margin double precision)
returns integer language plpgsql security definer set search_path to 'public', 'extensions'
as $function$
declare
  r record;
  n_done int := 0;
begin
  for r in
    select je.id, n.embedding_status, n.embedding
    from public.journal_entry je
    join public.nodes n on n.node_type = 'journal_entry' and n.source_pk = je.id::text
    where je.ai_links_at is null
      and n.embedding_status in ('ok', 'skipped')
    order by je.id
    limit p_limit
  loop
    if r.embedding_status = 'ok' and r.embedding is not null then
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

-- ── helpers ──
create function pg_temp.vec(a float8[]) returns extensions.vector language sql immutable as
$$ select ('[' || array_to_string(a || array_fill(0::float8, array[768 - array_length(a, 1)]), ',') || ']')::extensions.vector $$;

-- Fixture ids live in a temp table.
create temp table fx (k text primary key, id bigint, pk text);

do $$
declare
  a uuid := current_setting('t.a')::uuid;
  ow int[]; co uuid[]; i int; lid bigint; ca float8; cb float8; cc float8; cd float8; ce float8; cf float8; rest float8; vc float8[];
begin
  -- disarm every existing line: only the fixture lines are looked at
  update public.journal_entry set ai_links_at = now() where ai_links_at is null;

  select array_agg("OeuvreID" order by "OeuvreID") into ow from (select "OeuvreID" from public."Oeuvres" where deleted_at is null order by "OeuvreID" limit 3) q;
  select array_agg(source_pk::uuid order by source_pk) into co from (select n.source_pk from public.nodes n join public.concept c on c.id::text = n.source_pk where n.node_type = 'concept' order by n.source_pk limit 3) q;
  assert array_length(ow, 1) = 3 and array_length(co, 1) = 3, 'copy has 3 works and 3 ideas';
  insert into fx values ('H', ow[1], ow[1]::text), ('S', ow[2], ow[2]::text), ('S2', ow[3], ow[3]::text),
                        ('C1', null, co[1]::text), ('C2', null, co[2]::text), ('C3', null, co[3]::text);

  -- work / idea nodes: unit vectors on axes 1..6
  update public.nodes set embedding = pg_temp.vec(array[1]), embedding_status = 'ok' where node_type = 'oeuvre' and source_pk = ow[1]::text;
  update public.nodes set embedding = pg_temp.vec(array[0,1]), embedding_status = 'ok' where node_type = 'oeuvre' and source_pk = ow[2]::text;
  update public.nodes set embedding = pg_temp.vec(array[0,0,1]), embedding_status = 'ok' where node_type = 'oeuvre' and source_pk = ow[3]::text;
  update public.nodes set embedding = pg_temp.vec(array[0,0,0,1]), embedding_status = 'ok' where node_type = 'concept' and source_pk = co[1]::text;
  update public.nodes set embedding = pg_temp.vec(array[0,0,0,0,1]), embedding_status = 'ok' where node_type = 'concept' and source_pk = co[2]::text;
  update public.nodes set embedding = pg_temp.vec(array[0,0,0,0,0,1]), embedding_status = 'ok' where node_type = 'concept' and source_pk = co[3]::text;
  assert (select count(*) from public.nodes where embedding is not null) = 6, 'only the 6 fixture targets carry an embedding';

  -- 30 lines
  for i in 1..30 loop
    insert into public.journal_entry (kind, body, author_id, created_at)
    values ('note', 'hub test line ' || i, a, case when i = 28 then now() - interval '20 days' else now() - ((31 - i) || ' hours')::interval end)
    returning journal_entry.id into lid;
    insert into fx values ('L' || i, lid, lid::text);
    ca := case when i = 1 then .70 when i <= 15 then .30 else .80 end;
    cb := case when i <= 4 then .65 else .20 end;
    cc := case when i in (3, 4) then .61 when i >= 16 then .45 else .20 end;
    cd := case when i = 5 then .75 else .10 end;
    ce := case when i between 6 and 15 then .62 else .10 end;
    cf := case when i = 7 then .58 else 0 end;
    rest := sqrt(1 - (ca*ca + cb*cb + cc*cc + cd*cd + ce*ce + cf*cf));
    vc := array[ca, cb, cc, cd, ce, cf] || array_fill(0::float8, array[3 + i - 1]) || array[rest];
    update public.nodes set embedding = pg_temp.vec(vc), embedding_status = 'ok' where node_type = 'journal_entry' and source_pk = lid::text;
    assert found, 'the line has its node (registered by trigger)';
  end loop;
  assert (select count(*) from public.nodes where node_type = 'journal_entry' and embedding is not null) = 30, '30 embedded lines';
end $$;

-- L28: 20 days old, already carries an AI proposal of S (outside the window)
insert into public.journal_entry_link (entry_id, oeuvre_id, relation, proposed_by) select (select id from fx where k = 'L28'), (select id from fx where k = 'S'), 'about', 'ai';

-- The links table is append-only (guard trigger); the test resets between cases, so the guard is off inside this rolled-back transaction.
alter table public.journal_entry_link disable trigger trg_journal_entry_link_guard;
-- arm only the given lines, clear the AI rows of the fixture lines (L28's old row stays)
create function pg_temp.arm(ks text[]) returns void language sql as $$
  delete from public.journal_entry_link where proposed_by = 'ai' and entry_id in (select id from fx where k like 'L%' and k <> 'L28');
  update public.journal_entry set ai_links_at = now() where id in (select id from fx where k like 'L%');
  update public.journal_entry set ai_links_at = null where id in (select id from fx where k = any (ks));
$$;
create function pg_temp.links(k text) returns text language sql as $$
  select coalesce(string_agg(coalesce((select f.k from fx f where f.id = l.oeuvre_id and f.k in ('H','S','S2')), (select f.k from fx f where f.pk = l.concept_id::text)), ',' order by l.id), '-')
  from public.journal_entry_link l where l.proposed_by = 'ai' and l.entry_id = (select id from fx where fx.k = $1)
$$;

-- ── 0. The comparison copy is the live body; grants / shape of the new function ──
do $$ begin
  assert md5(replace((select prosrc from pg_proc where proname = 'zz_old_journal_propose_links'), E'', '')) = 'b364cba6c3dd834c08d6e53a50d8b91d', 'comparison copy = live body (prosrc md5)';
  assert to_regprocedure('public.journal_propose_links(integer,integer,double precision,double precision)') is null, 'old 4-argument signature is gone';
  assert (select count(*) from pg_proc where proname = 'journal_propose_links' and pronamespace = 'public'::regnamespace) = 1, 'one signature only';
  assert (select prosecdef from pg_proc where proname = 'journal_propose_links'), 'security definer kept';
  assert (select proconfig::text from pg_proc where proname = 'journal_propose_links') like '%search_path=public, extensions%', 'search_path fixed';
  assert not has_function_privilege('anon', 'public.journal_propose_links(integer,integer,double precision,double precision,double precision,integer,integer)', 'execute'), 'visitor cannot execute';
  assert not has_function_privilege('authenticated', 'public.journal_propose_links(integer,integer,double precision,double precision,double precision,integer,integer)', 'execute'), 'a signed-in user cannot execute';
  assert has_function_privilege('service_role', 'public.journal_propose_links(integer,integer,double precision,double precision,double precision,integer,integer)', 'execute'), 'service role can execute';
  raise notice 'ok 0: comparison copy is the live body; one definer signature; execute = service_role only (anon / authenticated refused)';
end $$;

-- ── 1. Rule C picks: the hub loses to the specific work; the old rule picked the hub ──
select pg_temp.arm(array['L1']);
select public.zz_old_journal_propose_links(50, 1, 0.60, 0.05);
do $$ begin
  assert pg_temp.links('L1') = 'H', 'OLD rule: the raw-closest hub H is proposed for L1 (got ' || pg_temp.links('L1') || ')';
  raise notice 'ok 1a: old rule proposes the hub H for L1 (the repeat Pem sees)';
end $$;
select pg_temp.arm(array['L1']);
set local role service_role;
select public.journal_propose_links(p_k => 1, p_min => 0.6, p_margin => 0.05);   -- the worker's call today: only the old three named arguments
reset role;
do $$ begin
  assert pg_temp.links('L1') = 'S', 'NEW rule: L1 gets S, not the hub H (got ' || pg_temp.links('L1') || ')';
  assert (select count(*) from public.journal_entry where id = (select id from fx where k = 'L1') and ai_links_at is not null) = 1, 'ai_links_at set';
  raise notice 'ok 1b: new rule, called as service_role with the worker''s old arguments, proposes S (z 2.5) not H (z 0.55)';
end $$;
-- a second call proposes nothing (each line once)
do $$ declare n int; begin
  n := public.journal_propose_links(p_k => 1);
  assert n = 0, 'second call looks at no line';
  raise notice 'ok 1c: second call looks at 0 lines';
end $$;

-- ── 2. The cap: S gets 2 proposals in 14 days (L28's 20-day-old row does not count), then S2 ──
select pg_temp.arm(array['L1','L2','L3','L4']);
select public.journal_propose_links(p_k => 1, p_min => 0.6, p_margin => 0.05);
do $$ begin
  assert pg_temp.links('L1') = 'S' and pg_temp.links('L2') = 'S', 'L1, L2 get S (got ' || pg_temp.links('L1') || ' / ' || pg_temp.links('L2') || ')';
  assert pg_temp.links('L3') = 'S2', 'L3: S is capped, S2 is proposed (got ' || pg_temp.links('L3') || ')';
  assert pg_temp.links('L4') = 'S2', 'L4: S capped, S2 (1 so far) proposed (got ' || pg_temp.links('L4') || ')';
  assert (select count(*) from public.journal_entry_link where oeuvre_id = (select id from fx where k = 'S') and proposed_by = 'ai' and entry_id in (select id from fx where k in ('L1','L2','L3','L4'))) = 2, 'S: exactly 2 in the window';
  raise notice 'ok 2a: cap 2 — L1, L2 -> S; L3, L4 -> S2 (the 20-day-old S row on L28 does not count)';
end $$;
-- cap 3 lets S through for L3; cap 1 stops it at L2
select pg_temp.arm(array['L1','L2','L3']);
select public.journal_propose_links(p_k => 1, p_cap => 3);
do $$ begin
  assert pg_temp.links('L3') = 'S', 'cap 3: L3 gets S (got ' || pg_temp.links('L3') || ')';
  raise notice 'ok 2b: p_cap => 3 lets L3 take S';
end $$;
select pg_temp.arm(array['L1','L2']);
select public.journal_propose_links(p_k => 1, p_cap => 1);
do $$ begin
  assert pg_temp.links('L1') = 'S' and pg_temp.links('L2') = '-', 'cap 1: L2 gets nothing (S capped, S2 cos .2) (got ' || pg_temp.links('L2') || ')';
  raise notice 'ok 2c: p_cap => 1 stops S at L1; L2 has no other work close enough -> nothing';
end $$;
-- a wider window counts the old row: L28 is 20 days old, window 30 days -> S already has L28 + L1 -> L2 refused at cap 2
select pg_temp.arm(array['L1','L2']);
select public.journal_propose_links(p_k => 1, p_cap => 2, p_cap_days => 30);
do $$ begin
  assert pg_temp.links('L1') = 'S' and pg_temp.links('L2') = '-', 'window 30 days: L28''s row counts, L2 gets nothing (got ' || pg_temp.links('L2') || ')';
  raise notice 'ok 2d: p_cap_days => 30 counts L28''s row (window is measured on the line''s created_at)';
end $$;

-- 2e. A row written by the name pass (same shape: proposed_by 'ai', relation 'about') on an EARLIER line counts toward the cap (they cannot be told apart):
--     S has one such row on L1; with p_cap => 1 L2 gets nothing. (Only rows on lines up to this line's created_at count.)
select pg_temp.arm(array['L2']);
insert into public.journal_entry_link (entry_id, oeuvre_id, relation, proposed_by) select (select id from fx where k = 'L1'), (select id from fx where k = 'S'), 'about', 'ai';
select public.journal_propose_links(p_k => 1, p_cap => 1);
do $$ begin
  assert pg_temp.links('L2') = '-', 'a name-pass-shaped row of S on L1 caps S at 1: L2 gets nothing (got ' || pg_temp.links('L2') || ')';
  raise notice 'ok 2e: a name-pass-shaped row counts toward the cap; rows on later lines do not';
end $$;
-- 2e'. ... and a row on a LATER line does not: S has a row on L10 (newer than L2): L2 still gets S at p_cap => 1
select pg_temp.arm(array['L2']);
insert into public.journal_entry_link (entry_id, oeuvre_id, relation, proposed_by) select (select id from fx where k = 'L10'), (select id from fx where k = 'S'), 'about', 'ai';
select public.journal_propose_links(p_k => 1, p_cap => 1);
do $$ begin
  assert pg_temp.links('L2') = 'S', 'a row of S on a newer line does not count: L2 gets S (got ' || pg_temp.links('L2') || ')';
  raise notice 'ok 2e2: rows on newer lines do not count';
end $$;
delete from public.journal_entry_link where entry_id in (select id from fx where k in ('L10'));

-- 2f. A correction clears ai_links_at: the line is looked at again, the same pair is not duplicated (unique entry x target), the cap ignores the line's own row
select pg_temp.arm(array['L1']);
select public.journal_propose_links(p_k => 1);
update public.journal_entry set ai_links_at = null where id = (select id from fx where k = 'L1');
select public.journal_propose_links(p_k => 1);
do $$ begin
  assert pg_temp.links('L1') = 'S', 'after the re-run L1 still has exactly one S row (got ' || pg_temp.links('L1') || ')';
  raise notice 'ok 2f: re-proposal after a correction does not duplicate the row';
end $$;

-- ── 3. Ideas half unchanged: same rows as the old function on the same fixture ──
select pg_temp.arm(array['L5','L6','L7','L8','L12']);
select public.zz_old_journal_propose_links(50, 1, 0.60, 0.05);
create temp table old_ideas as select entry_id, concept_id from public.journal_entry_link where proposed_by = 'ai' and concept_id is not null and entry_id in (select id from fx);
select pg_temp.arm(array['L5','L6','L7','L8','L12']);
select public.journal_propose_links(p_k => 1, p_min => 0.6, p_margin => 0.05);
do $$ begin
  assert (select count(*) from old_ideas) >= 3, 'the fixture gives the old ideas half something to propose (' || (select count(*) from old_ideas) || ')';
  assert not exists ((select * from old_ideas except select entry_id, concept_id from public.journal_entry_link where proposed_by = 'ai' and concept_id is not null and entry_id in (select id from fx))
                     union all (select entry_id, concept_id from public.journal_entry_link where proposed_by = 'ai' and concept_id is not null and entry_id in (select id from fx) except select * from old_ideas)), 'ideas rows identical, old vs new';
  assert pg_temp.links('L5') like '%C1%' and pg_temp.links('L6') like '%C2%', 'L5 -> C1, L6 -> C2';
  assert pg_temp.links('L7') not like '%C3%', 'C3 (.58 < .60) is not proposed';
  raise notice 'ok 3: ideas half identical to the old function (% rows; L5 -> C1, L6 -> C2, C3 below .60 not proposed)', (select count(*) from old_ideas);
end $$;

-- ── 4. Fewer than 20 embedded lines: the former rule (raw top-K, p_margin) ──
update public.nodes set embedding = null where node_type = 'journal_entry' and source_pk in (select pk from fx where k in ('L19','L20','L21','L22','L23','L24','L25','L26','L27','L29','L30','L28'));
do $$ begin assert (select count(*) from public.nodes where node_type = 'journal_entry' and embedding is not null) = 18, '18 embedded lines'; end $$;
select pg_temp.arm(array['L1']);
select public.journal_propose_links(p_k => 1, p_min => 0.6, p_margin => 0.05);
do $$ begin
  assert pg_temp.links('L1') = 'H', 'under 20 lines: the former rule proposes H (got ' || pg_temp.links('L1') || ')';
  raise notice 'ok 4: 18 embedded lines -> former rule (H), not rule C (S)';
end $$;

select 'journal_link_hubs test: all passed' as result;
rollback;
