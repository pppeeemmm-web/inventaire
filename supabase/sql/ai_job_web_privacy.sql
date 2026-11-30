-- `@name` lookups — fixes from the lead's flow review (2026-11-30, « @name fixes after the lead's flow review »).
-- NOT applied live: Pem's OK comes through the lead. Proved on a throwaway DB (ai_job_web_privacy.test.sql) and the
-- Docker copy. Builds on ai_job_web.sql (live 2026-11-30, migration ai_job_web).
--
-- 1. Privacy. `ai_job_team_web_select` (ai_job_web.sql) was a ROW policy: `authenticated` holds SELECT on every column
--    of ai_job, so a team member could read the whole row of a lookup they queued through PostgREST — `result` with
--    the scraped e-mails, phones, addresses, people and the agent's log. It is dropped. The Journal day read gets only
--    what the dotted chip needs (entry, name, state) through one definer read, below. Nothing else used the policy
--    (readers of kind 'web': Bureau IA, admin; the badge, admin; getCardSuggestion, admin).
-- 2. Caps. `queue_name_lookup` rebuilt from its LIVE body (read 2026-11-30, md5 of pg_get_functiondef
--    a53eb9f0ea8728e7ee671978968603c2): at most 10 open lookups (waiting / running) per entry and 50 waiting per
--    person; above, refused 'too_many' (the text and its links are saved; the screen says the lookup was not asked).

drop policy if exists ai_job_team_web_select on public.ai_job;

-- The dotted « recherche en attente » chips of the Journal day read (lib/journal/day-read.ts): for the entries the
-- reader already has, the name lookups not yet decided — an admin sees every one, a team member only those they
-- queued. Only entry, name and state leave: never the result.
create or replace function public.name_lookups_for_entries(p_entries bigint[])
  returns table (entry_id bigint, name text, status text)
  language sql stable security definer set search_path to 'public' as $$
  select (j.payload->>'entry_id')::bigint, j.payload->>'name', j.status
    from public.ai_job j
   where (public.is_team() or public.is_admin())
     and j.kind = 'web'
     and j.payload->>'mode' = 'name'
     and j.status in ('waiting', 'running', 'done')
     and j.decision is null
     and j.payload->>'entry_id' = any (select x::text from unnest(coalesce(p_entries, '{}'::bigint[])) x)
     and (public.is_admin() or j.requested_by = (select auth.uid()))
   order by j.id
   limit 500
$$;

revoke execute on function public.name_lookups_for_entries(bigint[]) from public, anon;
grant execute on function public.name_lookups_for_entries(bigint[]) to authenticated;

-- queue_name_lookup: the live body + the two caps (marked « cap »).
create or replace function public.queue_name_lookup(p_entry bigint, p_name text, p_context text)
  returns jsonb
  language plpgsql security definer set search_path to 'public' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_target text;
  v_id bigint;
begin
  if not public.is_team() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 80 or v_name ~ '[#@[:space:]]' then
    return jsonb_build_object('refused', 'bad_name');
  end if;
  if not exists (
    select 1 from public.journal_entry e
     where e.id = p_entry and (e.author_id = (select auth.uid()) or public.is_admin())
  ) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  if not exists (
    select 1 from public.journal_entry e
      left join public.voice_note v on v.id = e.voice_note_id
     where (e.id = p_entry or e.corrects_id = p_entry)
       and (position(lower('@' || v_name) in lower(coalesce(e.body, ''))) > 0
            or position(lower('@' || v_name) in lower(coalesce(v.subject, ''))) > 0)
  ) then
    return jsonb_build_object('refused', 'not_in_text');
  end if;
  v_target := 'name:' || p_entry || ':' || lower(v_name);
  select id into v_id from public.ai_job
   where kind = 'web' and target_id = v_target and status <> 'failed'
   order by id desc limit 1;
  if v_id is not null then
    return jsonb_build_object('ok', true, 'job_id', v_id, 'already', true);
  end if;
  -- cap: 10 open lookups per entry, 50 waiting per person (a pasted list of @names never floods the PC).
  if (select count(*) from public.ai_job
       where kind = 'web' and status in ('waiting', 'running') and target_id like 'name:' || p_entry || ':%') >= 10
     or (select count(*) from public.ai_job
          where kind = 'web' and status = 'waiting' and requested_by = (select auth.uid())) >= 50 then
    return jsonb_build_object('refused', 'too_many');
  end if;
  insert into public.ai_job (kind, target_id, payload, requested_by)
  values ('web', v_target,
          jsonb_build_object('mode', 'name', 'name', v_name, 'context', left(btrim(coalesce(p_context, '')), 300), 'entry_id', p_entry),
          (select auth.uid()))
  on conflict (kind, coalesce(target_id, '')) where status in ('waiting', 'running') do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.ai_job where kind = 'web' and target_id = v_target and status in ('waiting', 'running') limit 1;
    return jsonb_build_object('ok', true, 'job_id', v_id, 'already', true);
  end if;
  return jsonb_build_object('ok', true, 'job_id', v_id, 'already', false);
end;
$$;

revoke execute on function public.queue_name_lookup(bigint, text, text) from public, anon;
grant execute on function public.queue_name_lookup(bigint, text, text) to authenticated;
