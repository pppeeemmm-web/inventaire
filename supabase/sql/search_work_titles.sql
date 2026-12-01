-- search_work_titles — the `#` picker finds a WORK by typing, accents and case off (Pem 2026-12-01, « Yes, with Capture »;
-- Kaizen #81 gave ideas the same rule in lib/ideas/match.ts). Today link-targets.ts reads `.ilike('Titre', %term%)`:
-- one substring, accent-sensitive (« eglise » missed « Église »).
--
-- Same rule as lib/ideas/match.ts: accents and case off (œ → oe, æ → ae, curly quote = straight quote), every typed word
-- found anywhere in the title, titles that START with the first word first, then A → Z. Words split on spaces,
-- apostrophes and hyphens. Query cut at 60 characters; at most 20 rows (p_limit, default 5).
--
-- SECURITY INVOKER on purpose: the reader's own Oeuvres rules apply exactly as the ilike read had them (a team
-- member reads every work, anyone else only public ones; anon has no execute at all). No new reader is opened.
--
-- The live helpers public._name_fold / public._accent_fold are NOT executable by `authenticated` (journal_name_links.sql
-- revokes them), and an invoker function runs with the caller's rights — so the fold is written inline here rather than
-- widening the helpers' grants. Nothing of the helpers is redefined. The alphabet is the helper's (Latin-1) plus the
-- Latin Extended letters of Polish / Czech / Turkish names (ł, ř, š, ğ …) — a superset of match.ts's NFD strip.
--
-- Words are looked up with strpos(), not LIKE: a typed % or _ is a plain character, nothing to escape.
-- Idempotent; no table, no data change. Prove on the Docker copy (search_work_titles.test.sql), then Pem's OK for live.

create or replace function public.search_work_titles(p_q text, p_limit int default 5)
returns table ("OeuvreID" int, "Titre" text, "txtImageNameLink" text)
language sql stable security invoker set search_path to '' as $$
  with w as (
    select array_remove(
             regexp_split_to_array(
               replace(replace(lower(translate(left(btrim(coalesce(p_q, '')), 60),
                 'ÀÁÂÃÄÅĀĂĄàáâãäåāăąÇĆČçćčĎďÈÉÊËĒĚĘèéêëēěęĞğÌÍÎÏĪİìíîïīıŁłÑŃŇñńňÒÓÔÕÖØŌŐòóôõöøōőŘřŚŞŠśşšŢŤţťÙÚÛÜŪŮŰùúûüūůűÝýÿŹŻŽźżž’‘`´',
                 'AAAAAAAAAaaaaaaaaaCCCcccDdEEEEEEEeeeeeeeGgIIIIIIiiiiiiLlNNNnnnOOOOOOOOooooooooRrSSSsssTTttUUUUUUUuuuuuuuYyyZZZzzz'''''''''
               )), 'œ', 'oe'), 'æ', 'ae'),
               '[\s''-]+'),
             '') as words
  )
  select o."OeuvreID", o."Titre"::text, o."txtImageNameLink"
  from public."Oeuvres" o
  cross join w
  cross join lateral (
    select replace(replace(lower(translate(coalesce(o."Titre", ''),
             'ÀÁÂÃÄÅĀĂĄàáâãäåāăąÇĆČçćčĎďÈÉÊËĒĚĘèéêëēěęĞğÌÍÎÏĪİìíîïīıŁłÑŃŇñńňÒÓÔÕÖØŌŐòóôõöøōőŘřŚŞŠśşšŢŤţťÙÚÛÜŪŮŰùúûüūůűÝýÿŹŻŽźżž’‘`´',
             'AAAAAAAAAaaaaaaaaaCCCcccDdEEEEEEEeeeeeeeGgIIIIIIiiiiiiLlNNNnnnOOOOOOOOooooooooRrSSSsssTTttUUUUUUUuuuuuuuYyyZZZzzz'''''''''
           )), 'œ', 'oe'), 'æ', 'ae') as f
  ) t
  where o.deleted_at is null
    and cardinality(w.words) > 0
    and not exists (select 1 from unnest(w.words) x(word) where strpos(t.f, x.word) = 0)
  order by (case when left(t.f, length(w.words[1])) = w.words[1] then 0 else 1 end), t.f, o."OeuvreID"
  limit least(greatest(coalesce(p_limit, 5), 1), 20)
$$;

comment on function public.search_work_titles(text, int) is
  'The # picker: works whose title holds every typed word, accents and case off (same rule as lib/ideas/match.ts); first-word starts first, then A-Z. Security invoker: the reader''s own Oeuvres rules apply. Inline fold: the _name_fold helpers are not executable by authenticated.';

revoke all on function public.search_work_titles(text, int) from public, anon;
grant execute on function public.search_work_titles(text, int) to authenticated;
