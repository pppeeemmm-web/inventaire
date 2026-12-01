-- Pipeline reminders with no project → Rappels on a Journal line (Pem 02/12: « Yes, move them » — « they don't belong
-- in the pipeline because they're not attached to events or submissions »). Run AFTER private_reminders.sql.
-- Replaces reminders_todo_move_loose.sql (never applied: its one open row is still unread on 01/12). NOT applied live
-- from the side session: the lead applies it with Pem's OK.
--
-- Live 01/12: 11 rows with process_id null — 10 read (voice-note dates written by the 01/11 stop-gap, before « À faire »),
-- 1 open (« Test manuscrit … », due 13/11). Only « Light study figure sur cadre noir » still matches its voice note's line
-- (entry 25); the others get a new line, Pem's, on their reminder day (the only date they carry: their created_at is
-- the 01/11 backfill). Shared, as they were (nothing is relocked: Pem 01/12, Q4).
--   every row, read or not → an OPEN Rappel, due its day (Pem 02/12: « lu » is not « done »)
-- Each Rappel carries `details = 'suivi_reminder:<id>'`: a second run skips what it already moved.
-- Section B deletes the 11 old rows — a deletion: run it only with Pem's own OK for it.
-- ONLY the 11 ids read live on 01/12 (review 02/12): the system writes project-less rows of its own (loans with no
-- term `_no_term_loans_refresh`, order date reminders, cooling-off) that must stay in the Pipeline. Re-read them just
-- before Pem's OK; a listed id that is gone or changed is simply skipped.

begin;

create temporary table _move_ids on commit drop as
  select unnest(array[
    '93f01562-ff67-4990-a1e4-5169d873b7ff',
    '7b9476f7-0558-40ae-9bda-71f5b25c209e',
    '07d6da34-bf70-429d-b161-51fc91c9453c',
    'e5b46a44-ea1c-4e4b-959f-37117e009994',
    '29da0e2a-ffc2-41da-bb9e-f0c1b855bd17',
    '21aff635-43cf-47da-90e9-7be95de74467',
    'd44c2a99-b2f9-47d5-b244-266dde0d8636',
    '6e6221dd-c883-45c1-b2bd-84a2af76f886',
    'c178a9e9-2323-4f0a-900e-e7105e0188f6',
    '22fff4c8-0d65-41e3-809a-22726e48565a',
    'efe79e95-ed86-4c1f-8a91-ca07fb71a12b'
  ]::uuid[]) id;

-- ═════════ A. Copy ═════════
do $$
declare
  v_r      record;
  v_entry  bigint;
  v_author uuid;
  v_at     timestamptz;
  v_n      int := 0;
begin
  select c.auth_user_id into v_author from public."Contact" c where c.is_admin and c.auth_user_id is not null order by c."ContactID" limit 1;
  if v_author is null then raise exception 'no admin account'; end if;

  for v_r in
    select s.id, btrim(s.message) msg, s.remind_at, coalesce(s.lu, false) lu from public.suivi_reminder s
     where s.id in (select id from _move_ids)
       and s.process_id is null and s.etape_id is null and btrim(coalesce(s.message, '')) <> ''
       and not exists (select 1 from public.studio_task t where t.kind = 'rappel' and t.details = 'suivi_reminder:' || s.id)
     order by s.remind_at, s.id
  loop
    v_at := (v_r.remind_at::timestamp + time '12:00') at time zone 'Europe/Paris';
    -- its voice note's line, when one still says the same words (and has no open reminder: one per line)
    select e.id into v_entry
      from public.journal_entry e join public.voice_note v on v.id = e.voice_note_id
     where e.corrects_id is null and e.hidden_at is null and e.visibility = 'team' and e.review is null
       and lower(btrim(v.subject)) = lower(v_r.msg)
       and not exists (select 1 from public.studio_task t where t.kind = 'rappel' and t.journal_entry_id = e.id and t.completed_at is null)
     order by e.id limit 1;
    if v_entry is null then
      insert into public.journal_entry (kind, body, provenance, verification, visibility, author_id, event_on)
        values ('note', v_r.msg, 'import', 'verified', 'team', v_author, v_r.remind_at)
        returning id into v_entry;
    end if;
    insert into public.studio_task (kind, action, details, status, due_at, completed_at, author_id, journal_entry_id)
      values ('rappel', left(v_r.msg, 500), 'suivi_reminder:' || v_r.id,
              'active', v_at, null, v_author, v_entry);
    v_n := v_n + 1;
  end loop;
  raise notice 'moved: %', v_n;
end;
$$;

-- ═════════ B. Remove the old rows (Pem's OK for the deletion) ═════════
-- Only the listed rows, already copied in A (their Rappel exists).
delete from public.suivi_reminder s
 where s.id in (select id from _move_ids) and s.process_id is null and s.etape_id is null
   and exists (select 1 from public.studio_task t where t.kind = 'rappel' and t.details = 'suivi_reminder:' || s.id);

commit;
