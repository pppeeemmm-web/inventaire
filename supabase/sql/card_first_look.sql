-- card_first_look.sql — T-175, the PC's first look at a person card made from a typed name.
-- Scope sheet: docs/design/people/FirstLook.scope.md (reviewed 02/12, Pem's answers folded in).
--
-- a. ai_job.decisions (jsonb, key → { taken, value, by, at }): Pem's ✓ / ✕ on each finding of a card look
--    (ai_job kind 'web', payload mode 'card'). Written only by the door below; a direct write from the app is refused.
-- b. card_look_take(job, key, take): ✓ writes that one value into its home (Contact, contact_websites / _emails /
--    _phones), ✕ stamps it (the PC never proposes it again for this card). key '*' with take false = « Tout refuser ».
--    When every finding is answered the job is decided (accepted if one was taken, else rejected).
-- c. The four cards Pem named (989, 993, 996, 997) get their look queued.
-- Run as the owner (postgres), in one transaction; strip CR first (tr -d '\r'). Proof: card_first_look.test.sql.

begin;

-- 0. Guards: the live functions this file reads around are the text it was written against (02/12) -----------------
do $guard$
begin
  if (select md5(p.prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'queue_card_lookup') <> 'd8bd39878b87e1fbd3be821712425901' then
    raise exception 'card_first_look guard: queue_card_lookup changed since 02/12';
  end if;
  if (select md5(p.prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'decide_web_job') <> '816bc1f47f5d1490f084039bedab4dea' then
    raise exception 'card_first_look guard: decide_web_job changed since 02/12';
  end if;
end
$guard$;

-- 1. The column ----------------------------------------------------------------------------------------------------
alter table public.ai_job add column if not exists decisions jsonb not null default '{}'::jsonb;
comment on column public.ai_job.decisions is
  'Pem''s answer to each finding of a card look (T-175): key → { taken, value, by, at }. Written by card_look_take only.';

-- 2. Only the door writes it ---------------------------------------------------------------------------------------
create or replace function public._ai_job_decisions_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if (tg_op = 'INSERT' and new.decisions is distinct from '{}'::jsonb)
     or (tg_op = 'UPDATE' and new.decisions is distinct from old.decisions) then
    raise exception 'decisions_door_only' using errcode = '42501', detail = 'A finding is answered through its door.';
  end if;
  return new;
end;
$$;
revoke all on function public._ai_job_decisions_guard() from public, anon, authenticated;
drop trigger if exists zz_decisions_guard on public.ai_job;
create trigger zz_decisions_guard before insert or update on public.ai_job
  for each row execute function public._ai_job_decisions_guard();

-- 3. The door ------------------------------------------------------------------------------------------------------
-- Answers { ok, key, taken, contact: {…the card's columns now…}, decided } |
-- { refused: admin_only | not_found | gone | key | unchanged | institution | date | value }.
create or replace function public.card_look_take(p_job bigint, p_key text, p_take boolean)
returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare
  v_job record;
  v_cid int;
  v_c record;
  v_prop jsonb;
  v_val jsonb;
  v_prev jsonb;
  v_fam text;
  v_typed text;
  v_txt text;
  v_dec jsonb;
  v_open int;
  v_taken int;
  v_k text;
begin
  if not public.is_admin() then
    return jsonb_build_object('refused', 'admin_only');
  end if;
  select j.id, j.payload, j.result, j.decisions, j.status into v_job
    from public.ai_job j
   where j.id = p_job and j.kind = 'web' and j.payload->>'mode' = 'card' and j.status = 'done'
   for update;
  if not found then
    return jsonb_build_object('refused', 'not_found');
  end if;
  v_cid := nullif(v_job.payload->>'contact_id', '')::int;
  select c."ContactID", c."Prénom", c."Nom", c."NomInstitution", c."Notes", c.other_names, c.archived_at into v_c
    from public."Contact" c where c."ContactID" = v_cid for update;
  if not found or v_c.archived_at is not null then
    return jsonb_build_object('refused', 'gone');
  end if;
  v_dec := coalesce(v_job.decisions, '{}'::jsonb);

  -- « Tout refuser »: every finding not answered yet → ✕.
  if p_key = '*' then
    if p_take then
      return jsonb_build_object('refused', 'key');
    end if;
    for v_k, v_val in
      select x->>'key', x->'value' from jsonb_array_elements(coalesce(v_job.result->'proposals', '[]'::jsonb)) x
    loop
      if not (v_dec ? v_k) then
        v_dec := v_dec || jsonb_build_object(v_k, jsonb_build_object('taken', false, 'value', v_val, 'by', auth.uid(), 'at', now()));
      end if;
    end loop;
  else
    select x into v_prop from jsonb_array_elements(coalesce(v_job.result->'proposals', '[]'::jsonb)) x
     where x->>'key' = p_key limit 1;
    if v_prop is null then
      return jsonb_build_object('refused', 'key');
    end if;
    v_val := v_prop->'value';
    v_prev := v_dec->p_key;
    if v_prev is not null and (v_prev->>'taken')::boolean = p_take then
      return jsonb_build_object('refused', 'unchanged');
    end if;
    v_fam := split_part(p_key, ':', 1);

    -- ✓ writes the value; ✕ only stamps (a value taken earlier stays on the card: Pem removes it by hand).
    if p_take then
      begin
        if v_fam = 'name' then
          if nullif(btrim(coalesce(v_c."NomInstitution", '')), '') is not null then
            return jsonb_build_object('refused', 'institution');
          end if;
          if nullif(btrim(coalesce(v_val->>'nom', '')), '') is null then
            return jsonb_build_object('refused', 'value');
          end if;
          v_typed := nullif(btrim(concat_ws(' ', v_c."Prénom", v_c."Nom")), '');
          update public."Contact" c
             set "Prénom" = nullif(btrim(coalesce(v_val->>'prenom', '')), ''),
                 "Nom" = btrim(v_val->>'nom'),
                 -- The typed form stays findable (« JamesTurrell » → Autres noms), never twice.
                 other_names = case
                   when v_typed is null
                     or lower(v_typed) = lower(btrim(concat_ws(' ', nullif(btrim(coalesce(v_val->>'prenom', '')), ''), btrim(v_val->>'nom'))))
                     or exists (select 1 from unnest(coalesce(c.other_names, '{}')) o where lower(o) = lower(v_typed))
                   then c.other_names
                   else array_append(coalesce(c.other_names, '{}'), v_typed) end
           where c."ContactID" = v_cid;
        elsif v_fam in ('born', 'died') then
          -- A missing date (null never matches) or a circa that is not true / false is refused, never written as empty.
          if coalesce((v_val->>'date') !~ '^\d{4}-\d{2}-\d{2}$', true)
             or coalesce((v_val->>'precision') not in ('day', 'month', 'year', 'decade'), true)
             or coalesce(jsonb_typeof(v_val->'circa'), 'boolean') <> 'boolean' then
            return jsonb_build_object('refused', 'value');
          end if;
          if v_fam = 'born' then
            update public."Contact" set born_on = (v_val->>'date')::date, born_precision = v_val->>'precision',
                   born_circa = coalesce((v_val->>'circa')::boolean, false)
             where "ContactID" = v_cid;
          else
            update public."Contact" set died_on = (v_val->>'date')::date, died_precision = v_val->>'precision',
                   died_circa = coalesce((v_val->>'circa')::boolean, false)
             where "ContactID" = v_cid;
          end if;
        elsif v_fam = 'summary' then
          v_txt := left(btrim(coalesce(v_val #>> '{}', '')), 400);
          if v_txt = '' then
            return jsonb_build_object('refused', 'value');
          end if;
          -- Added under what is there (T-004), never twice, never replacing.
          update public."Contact" c
             set "Notes" = case
               when nullif(btrim(coalesce(c."Notes", '')), '') is null then v_txt
               when position(lower(v_txt) in lower(c."Notes")) > 0 then c."Notes"
               else c."Notes" || E'\n\n' || v_txt end
           where c."ContactID" = v_cid;
        elsif v_fam = 'website' then
          v_txt := btrim(coalesce(v_val #>> '{}', ''));
          if v_txt !~* '^https?://\S+$' then
            return jsonb_build_object('refused', 'value');
          end if;
          insert into public.contact_websites (contact_id, url, label)
          select v_cid, v_txt, 'Site'
           where not exists (select 1 from public.contact_websites w where w.contact_id = v_cid
                   and regexp_replace(lower(w.url), '^https?://(www\.)?|/+$', '', 'g') = regexp_replace(lower(v_txt), '^https?://(www\.)?|/+$', '', 'g'));
        elsif v_fam = 'email' then
          v_txt := lower(btrim(coalesce(v_val #>> '{}', '')));
          if v_txt !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
            return jsonb_build_object('refused', 'value');
          end if;
          insert into public.contact_emails (contact_id, email, label)
          select v_cid, v_txt, 'Travail'
           where not exists (select 1 from public.contact_emails e where e.contact_id = v_cid and lower(e.email) = v_txt);
        elsif v_fam = 'phone' then
          v_txt := btrim(coalesce(v_val #>> '{}', ''));
          if length(regexp_replace(v_txt, '\D', '', 'g')) < 6 then
            return jsonb_build_object('refused', 'value');
          end if;
          insert into public.contact_phones (contact_id, phone, label)
          select v_cid, left(v_txt, 60), 'Travail'
           where not exists (select 1 from public.contact_phones p where p.contact_id = v_cid
                   and right(regexp_replace(p.phone, '\D', '', 'g'), 9) = right(regexp_replace(v_txt, '\D', '', 'g'), 9));
        elsif v_fam = 'other_name' then
          v_txt := left(btrim(coalesce(v_val #>> '{}', '')), 120);
          if v_txt = '' then
            return jsonb_build_object('refused', 'value');
          end if;
          update public."Contact" c
             set other_names = array_append(coalesce(c.other_names, '{}'), v_txt)
           where c."ContactID" = v_cid
             and not exists (select 1 from unnest(coalesce(c.other_names, '{}')) o where lower(o) = lower(v_txt));
        else
          return jsonb_build_object('refused', 'key');
        end if;
      exception
        when check_violation then
          -- A date the card's own rules refuse (died before born, a decade not on a round year…): nothing written.
          -- The other_names rule is the only other check these writes can hit.
          return jsonb_build_object('refused', case when sqlerrm like '%other_names%' then 'value' else 'date' end);
        when datetime_field_overflow or invalid_datetime_format then
          -- An impossible day (2023-02-30): refused, nothing written.
          return jsonb_build_object('refused', 'date');
      end;
    end if;
    v_dec := v_dec || jsonb_build_object(p_key, jsonb_build_object('taken', p_take, 'value', v_val, 'by', auth.uid(), 'at', now()));
  end if;

  -- Every finding answered → the look is decided (Bureau IA stops listing it).
  select count(*) filter (where not (v_dec ? (x->>'key'))), count(*) filter (where (v_dec->(x->>'key')->>'taken')::boolean)
    into v_open, v_taken
    from jsonb_array_elements(coalesce(v_job.result->'proposals', '[]'::jsonb)) x;
  update public.ai_job
     set decisions = v_dec,
         decision = case when v_open = 0 then case when v_taken > 0 then 'accepted' else 'rejected' end else decision end,
         decided_by = case when v_open = 0 then auth.uid() else decided_by end,
         decided_at = case when v_open = 0 then now() else decided_at end
   where id = p_job;

  return jsonb_build_object(
    'ok', true, 'key', p_key, 'taken', p_take, 'decided', v_open = 0,
    'contact', (select jsonb_build_object('Prénom', c."Prénom", 'Nom', c."Nom", 'Notes', c."Notes", 'other_names', c.other_names,
                       'born_on', c.born_on, 'born_precision', c.born_precision, 'born_circa', c.born_circa,
                       'died_on', c.died_on, 'died_precision', c.died_precision, 'died_circa', c.died_circa)
                  from public."Contact" c where c."ContactID" = v_cid));
end;
$$;
revoke all on function public.card_look_take(bigint, text, boolean) from public, anon;
grant execute on function public.card_look_take(bigint, text, boolean) to authenticated;

-- 4. The four cards Pem named get their look (same payload as queue_card_lookup; requested by the one admin) ------
insert into public.ai_job (kind, target_id, payload, requested_by)
select 'web', 'card:' || c."ContactID",
       jsonb_build_object('mode', 'card', 'contact_id', c."ContactID",
                          'name', btrim(concat_ws(' ', c."Prénom", c."Nom")), 'context', ''),
       (select a.auth_user_id from public."Contact" a where a.is_admin and a.auth_user_id is not null limit 1)
  from public."Contact" c
 where c."ContactID" in (989, 993, 996, 997)
   and c.archived_at is null
   and not exists (select 1 from public.ai_job j where j.kind = 'web' and j.target_id = 'card:' || c."ContactID");

commit;
