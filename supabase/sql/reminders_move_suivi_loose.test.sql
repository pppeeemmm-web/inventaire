-- Test for reminders_move_suivi_loose.sql — THROWAWAY copy only. Run as ONE transaction, rolled back:
--   « begin; » + this file's SETUP + the move file without its begin / commit + this file's CHECKS (see the lead's run).
-- Fake rows (r1–r3 carry three of the live ids the file lists): r1 read, no line · r2 open, no line · r3 read, its
-- voice note's line exists · b1 / b2 project-less rows the system writes (loan, order date) · r4 with a project.
-- Last line: « reminders_move_suivi_loose test: all passed ».

-- ═════════ SETUP ═════════
set local session_replication_role = replica;
do $$
declare v uuid; e bigint; p uuid; a uuid;
begin
  select c.auth_user_id into a from public."Contact" c where c.is_admin and c.auth_user_id is not null order by c."ContactID" limit 1;
  insert into public.voice_note (id, user_id, subject, transcript) values (gen_random_uuid(), a, 'Voix déplacée (mv test)', 'mots') returning id into v;
  insert into public.journal_entry (kind, body, author_id, voice_note_id) values ('voice', 'Voix déplacée (mv test)', a, v) returning id into e;
  perform set_config('t.e3', e::text, true);
  insert into public.suivi_reminder (id, process_id, message, remind_at, lu) values
    ('93f01562-ff67-4990-a1e4-5169d873b7ff', null, 'Lu sans ligne (mv test)', date '2026-08-09', true),
    ('efe79e95-ed86-4c1f-8a91-ca07fb71a12b', null, 'Ouvert sans ligne (mv test)', date '2026-11-13', false),
    ('07d6da34-bf70-429d-b161-51fc91c9453c', null, 'Voix déplacée (mv test)', date '2026-08-10', true),
    -- written by the system with no project: must stay (review 02/12)
    ('00000000-0000-0000-0000-0000000000b1', null, 'Prêts et dépôts sans terme — 2 (mv test)', date '2027-01-01', false),
    ('00000000-0000-0000-0000-0000000000b2', null, 'CMD-TEST sortie (mv test)', date '2026-12-24', false);
  select id into p from public.suivi_process limit 1;
  if p is not null then
    insert into public.suivi_reminder (id, process_id, message, remind_at, lu) values ('00000000-0000-0000-0000-0000000000a4', p, 'Avec projet (mv test)', date '2026-12-20', false);
  end if;
end $$;
set local session_replication_role = origin;
select set_config('t.before', (select count(*)::text from public.suivi_reminder where process_id is null), true);

-- ═════════ CHECKS ═════════
do $$
declare t record;
begin
  -- the listed rows went (copied, then section B); the system's own project-less rows and the one with a project stay
  assert not exists (select 1 from public.suivi_reminder where id in ('93f01562-ff67-4990-a1e4-5169d873b7ff',
    'efe79e95-ed86-4c1f-8a91-ca07fb71a12b', '07d6da34-bf70-429d-b161-51fc91c9453c')), 'the listed rows left';
  assert (select count(*) from public.suivi_reminder where id in ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2')) = 2,
    'loan / order reminders with no project untouched';
  assert not exists (select 1 from public.studio_task where details in ('suivi_reminder:00000000-0000-0000-0000-0000000000b1', 'suivi_reminder:00000000-0000-0000-0000-0000000000b2')),
    'and not copied';
  assert not exists (select 1 from public.suivi_process limit 1)
         or exists (select 1 from public.suivi_reminder where id = '00000000-0000-0000-0000-0000000000a4'), 'a row with a project is untouched';
  -- r1 (read): an OPEN Rappel on a new shared line of its day (Pem: « lu » is not « done »)
  select s.*, e.event_on, e.visibility, e.body into t from public.studio_task s join public.journal_entry e on e.id = s.journal_entry_id
   where s.details = 'suivi_reminder:93f01562-ff67-4990-a1e4-5169d873b7ff';
  assert t.status = 'active' and t.completed_at is null and (t.due_at at time zone 'Europe/Paris')::date = date '2026-08-09'
         and t.event_on = date '2026-08-09' and t.visibility = 'team'
         and t.body = 'Lu sans ligne (mv test)', 'r1 open Rappel on its day: ' || row_to_json(t)::text;
  -- r2: an open Rappel due its day
  select s.*, e.event_on into t from public.studio_task s join public.journal_entry e on e.id = s.journal_entry_id
   where s.details = 'suivi_reminder:efe79e95-ed86-4c1f-8a91-ca07fb71a12b';
  assert t.status = 'active' and t.completed_at is null and (t.due_at at time zone 'Europe/Paris')::date = date '2026-11-13', 'r2 open Rappel: ' || row_to_json(t)::text;
  -- r3: on its voice note's line, no new line
  select s.* into t from public.studio_task s where s.details = 'suivi_reminder:07d6da34-bf70-429d-b161-51fc91c9453c';
  assert t.journal_entry_id = current_setting('t.e3')::bigint and t.status = 'active' and t.completed_at is null, 'r3 open, on its voice line: ' || row_to_json(t)::text;
  assert (select count(*) from public.journal_entry where body = 'Voix déplacée (mv test)') = 1, 'r3: no second line';
  assert (select count(*) from public.studio_task where details like 'suivi_reminder:%') >= 3, 'three moved';
end $$;

select 'reminders_move_suivi_loose test: all passed';
rollback;
