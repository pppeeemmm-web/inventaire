-- Test for stream_private_media_2.sql — THROWAWAY Docker copy only, NEVER live; one transaction, rolled back by the
-- runner (see stream_private_media.test.sql; add stream_private_media_2.sql after stream_private_media.sql).
-- Last line: « stream_private_media_2 test: all passed ».

select set_config('t.t', (select id::text from auth.users where email = 'team.stress@example.test'), true);
set local session_replication_role = replica;
do $$
declare t uuid := current_setting('t.t')::uuid; u uuid; id bigint;
begin
  insert into public.inspiration_photo (id, author_id, image_key, day) values (gen_random_uuid(), t, 'inspiration/media2-mine.avif', current_date) returning inspiration_photo.id into u; perform set_config('t.p', u::text, true);
  insert into public.journal_entry (kind, body, author_id, photo_id, provenance) values ('note', 'T photo (media2 test)', t, u, 'photo') returning journal_entry.id into id; perform set_config('t.tp', id::text, true);
  insert into public.inspiration_photo (id, author_id, image_key, day) values (gen_random_uuid(), t, 'inspiration/P_' || replace(u::text, '-', '') || '_' || md5('taken') || '.avif', current_date);
end $$;
set local session_replication_role = origin;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb; p uuid := current_setting('t.p')::uuid; pre text := 'inspiration/P_' || replace(current_setting('t.p'), '-', '') || '_';
begin
  r := public.set_journal_visibility(current_setting('t.tp')::bigint, true);
  assert r->>'ok' = 'true', 'locked: ' || r;
  r := public.move_locked_media_key('photo', p, 'inspiration/someone_elses_photo_' || md5('a') || '.avif');
  assert r->>'refused' = 'bad_key', 'a key outside the photo''s own prefix: ' || r;
  r := public.move_locked_media_key('photo', p, pre || md5('taken') || '.avif');
  assert r->>'refused' = 'bad_key', 'a key another photo holds: ' || r;
  r := public.move_locked_media_key('photo', p, pre || md5('fresh') || '.avif');
  assert r->>'ok' = 'true' and r->>'old_key' = 'inspiration/media2-mine.avif', 'fresh key under its prefix: ' || r;
end $$;
reset role;
select 'stream_private_media_2 test: all passed';
