-- fuzzy_search — a misspelled name still finds the work (T-180: « tracandi » found no work, the title says « Traquandi »).
-- Adds ONE door, public.search_works_fuzzy(p_q, p_limit): exact matches first (every typed word found in the title, accents
-- and case off — the rule of search_work_titles), then SIMILAR titles (trigram word similarity above a threshold), best
-- first. search_work_titles itself is left as it is.
--
-- Reads: SECURITY INVOKER like search_work_titles — the reader's own Oeuvres rules apply (team reads every work, anyone else
-- only public ones; anon has no execute). Nothing more is readable than before; no table, no data change.
-- Extension: pg_trgm in the `extensions` schema (Supabase's place for extensions). The fold helper below is immutable (index
-- needs that) and granted to authenticated — it only folds a string.
-- Index: GIN trigram on the folded title, for the « similar » branch (Oeuvres has ~1k rows today, a scan is instant either way; the
-- exact branch's strpos test cannot use it — the planner's choice, not proven here).
-- Idempotent. Prove on the Docker copy (fuzzy_search.test.sql), then Pem's OK for live.

create extension if not exists pg_trgm with schema extensions;

-- Accents / case / œ æ / curly quotes off — the same alphabet as search_work_titles.
create or replace function public.work_title_fold(p text)
returns text language sql immutable parallel safe set search_path to '' as $$
  select replace(replace(lower(translate(coalesce(p, ''),
    'ÀÁÂÃÄÅĀĂĄàáâãäåāăąÇĆČçćčĎďÈÉÊËĒĚĘèéêëēěęĞğÌÍÎÏĪİìíîïīıŁłÑŃŇñńňÒÓÔÕÖØŌŐòóôõöøōőŘřŚŞŠśşšŢŤţťÙÚÛÜŪŮŰùúûüūůűÝýÿŹŻŽźżž’‘`´',
    'AAAAAAAAAaaaaaaaaaCCCcccDdEEEEEEEeeeeeeeGgIIIIIIiiiiiiLlNNNnnnOOOOOOOOooooooooRrSSSsssTTttUUUUUUUuuuuuuuYyyZZZzzz'''''''''
  )), 'œ', 'oe'), 'æ', 'ae')
$$;

revoke all on function public.work_title_fold(text) from public, anon;
grant execute on function public.work_title_fold(text) to authenticated, service_role;

create index if not exists oeuvres_titre_fold_trgm
  on public."Oeuvres" using gin (public.work_title_fold("Titre") extensions.gin_trgm_ops);

create or replace function public.search_works_fuzzy(p_q text, p_limit int default 8)
returns table ("OeuvreID" int, "Titre" text, "txtImageNameLink" text, exact boolean, sim real)
language sql stable security invoker
set search_path to ''
set pg_trgm.word_similarity_threshold to '0.45'
as $$
  with q as (
    select public.work_title_fold(left(btrim(coalesce(p_q, '')), 60)) as f
  ), w as (
    select q.f, array_remove(regexp_split_to_array(q.f, '[\s''-]+'), '') as words from q
  ), cand as (
    select o."OeuvreID", o."Titre"::text as titre, o."txtImageNameLink", t.f as tf, w.f as qf, w.words,
           (cardinality(w.words) > 0
            and not exists (select 1 from unnest(w.words) x(word) where strpos(t.f, x.word) = 0)) as is_exact
    from public."Oeuvres" o
    cross join w
    cross join lateral (select public.work_title_fold(o."Titre") as f) t
    where o.deleted_at is null
      and length(w.f) >= 3
      -- « similar » (<%) can use the trigram index; the exact (strpos) branch cannot, so the planner may scan: fine at ~1k works
      and (w.f operator(extensions.<%) t.f
           or (cardinality(w.words) > 0
               and not exists (select 1 from unnest(w.words) x(word) where strpos(t.f, x.word) = 0)))
  )
  select c."OeuvreID", c.titre, c."txtImageNameLink", c.is_exact,
         extensions.word_similarity(c.qf, c.tf) as sim
  from cand c
  order by c.is_exact desc,
           (case when c.is_exact and left(c.tf, length(c.words[1])) = c.words[1] then 0 else 1 end),
           extensions.word_similarity(c.qf, c.tf) desc, c.tf, c."OeuvreID"
  limit least(greatest(coalesce(p_limit, 8), 1), 20)
$$;

comment on function public.search_works_fuzzy(text, int) is
  'Work search that forgives a misspelling: exact (every word in the title, accents/case off) first, then similar titles (pg_trgm word similarity >= 0.45), best first. Security invoker: the reader''s own Oeuvres rules apply.';

revoke all on function public.search_works_fuzzy(text, int) from public, anon;
grant execute on function public.search_works_fuzzy(text, int) to authenticated, service_role;
