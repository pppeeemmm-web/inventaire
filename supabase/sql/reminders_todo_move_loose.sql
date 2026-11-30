-- Companion of reminders_todo.sql (run that first). Needs Pem's own OK (2026-11-30).
-- ═════════ B. Move the one open reminder with no process (own OK) ═════════
-- « Test manuscrit … » (suivi_reminder 2026-11-13, no process) → a rappel on a Journal line of 13/11, then marked read.
-- Skipped when it is already read or already moved. Nothing deleted.
do $$
declare
  v_r     record;
  v_entry bigint;
  v_author uuid;
begin
  select id, btrim(message) msg, remind_at into v_r from public.suivi_reminder
   where process_id is null and not coalesce(lu, false) and message ilike 'Test manuscrit%' limit 1;
  if v_r.id is null then return; end if;
  select c.auth_user_id into v_author from public."Contact" c where c.is_admin and c.auth_user_id is not null order by c."ContactID" limit 1;
  if v_author is null then raise exception 'no admin account'; end if;
  insert into public.journal_entry (kind, body, provenance, verification, visibility, author_id, event_on)
    values ('note', v_r.msg, 'import', 'verified', 'team', v_author, v_r.remind_at) returning id into v_entry;
  insert into public.studio_task (kind, action, status, due_at, author_id, journal_entry_id)
    values ('rappel', left(v_r.msg, 500), 'active', (v_r.remind_at::timestamp + time '12:00') at time zone 'Europe/Paris', v_author, v_entry);
  update public.suivi_reminder set lu = true where id = v_r.id;
end;
$$;
