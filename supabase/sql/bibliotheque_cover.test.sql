-- Test for bibliotheque_cover.sql — the throwaway Docker copy only, NEVER live. One transaction that rolls back; it applies the
-- slice 1 file (ai_job_cover.sql) first, then slice 2, then this file:
--   $f = 'supabase/sql'
--   ( "begin;"; Get-Content $f/ai_job_cover.sql; Get-Content $f/bibliotheque_cover.sql; Get-Content $f/bibliotheque_cover.test.sql; "rollback;" ) |
--     docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
-- The older tests still pass on the new body: bibliotheque.test.sql is run the same way after bibliotheque_cover.sql
-- (see the report). Fake accounts of the copy: 13 admin (also team), 14 team (not admin), 15 outsider (made a second team
-- member inside the transaction, by the admin, to prove a cover is never taken from another person's job).
-- The copy may have no « author » sphere yet: one, as the owner, before signing in.
insert into public.contact_sphere (key, label_fr, label_en, position) values ('author', 'Auteur', 'Author', 11) on conflict (key) do nothing;

select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where "ContactID" = 13;
set local role authenticated;
update public."Contact" set is_team_member = true where "ContactID" = 15;
reset role;

-- The table side: column, CHECK, unique index.
do $$
declare ok boolean;
begin
  assert exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'document' and column_name = 'cover_key'), 'cover_key column';
  ok := false; begin insert into public.document (name, kind, source, cover_key) values ('x', 'livre', 'file', 'cards/K_1_deadbeef.avif');
    exception when check_violation then ok := true; end;
  assert ok, 'CHECK: a cards/ key refused in cover_key';
  ok := false; begin insert into public.document (name, kind, source, cover_key) values ('x', 'livre', 'file', 'covers/../../x.avif');
    exception when check_violation then ok := true; end;
  assert ok, 'CHECK: a path with dots refused in cover_key';
  ok := false; begin insert into public.document (name, kind, source, cover_key) values ('x', 'livre', 'file', 'covers/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png');
    exception when check_violation then ok := true; end;
  assert ok, 'CHECK: a non-avif key refused in cover_key';
end $$;

-- Cover jobs: A (team 14) has a DONE one and a WAITING one; the admin has a done one; B (15) has a done one.
-- Rows are made as the owner (they stand for what the PC robot wrote).
insert into public.ai_job (kind, target_id, payload, status, result, requested_by, done_at) values
  ('cover', '11111111-1111-1111-1111-111111111111', '{"key":"covers/11111111-1111-1111-1111-111111111111.avif"}', 'done', '{"title":"Le Grand Livre des Pierres"}',
     (select auth_user_id from public."Contact" where "ContactID" = 14), now()),
  ('cover', '22222222-2222-2222-2222-222222222222', '{"key":"covers/22222222-2222-2222-2222-222222222222.avif"}', 'waiting', null,
     (select auth_user_id from public."Contact" where "ContactID" = 14), null),
  ('cover', '33333333-3333-3333-3333-333333333333', '{"key":"covers/33333333-3333-3333-3333-333333333333.avif"}', 'done', '{"title":"Admin book"}',
     (select auth_user_id from public."Contact" where "ContactID" = 13), now()),
  ('cover', '44444444-4444-4444-4444-444444444444', '{"key":"covers/44444444-4444-4444-4444-444444444444.avif"}', 'done', '{"title":"B book"}',
     (select auth_user_id from public."Contact" where "ContactID" = 15), now()),
  ('cover', '55555555-5555-5555-5555-555555555555', '{"key":"covers/55555555-5555-5555-5555-555555555555.avif"}', 'done', '{"title":"A second"}',
     (select auth_user_id from public."Contact" where "ContactID" = 14), now()),
  ('card', '9', '{"key":"cards/K_9_abcdef12.avif"}', 'done', '{"nom":"x"}', (select auth_user_id from public."Contact" where "ContactID" = 14), now());

-- As team member 14 (A).
select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where "ContactID" = 14;
set local role authenticated;
do $$
declare
  r jsonb; v_doc uuid; v_doc2 uuid; v_authors int; ok boolean; v_n int;
begin
  assert public.is_team() and not public.is_admin(), 'signed in as team member A';

  -- 1. A new book with a cover job of mine, status done: saved, cover_key set.
  r := public.save_reading(null, jsonb_build_object('name', 'Le Grand Livre des Pierres', 'kind', 'livre', 'reading_status', 'a_lire',
         'cover_key', 'covers/11111111-1111-1111-1111-111111111111.avif'), null);
  assert r ? 'ok', 'book with cover saved: ' || r::text;
  v_doc := (r->'document'->>'id')::uuid;
  assert r->'document'->>'cover_key' = 'covers/11111111-1111-1111-1111-111111111111.avif', 'cover_key stored';
  assert r->>'replaced_cover' is null, 'nothing replaced on a new book';

  -- 2. W1: a book with an external URL (source link: storage_path must stay null) and a cover saves.
  r := public.save_reading(null, jsonb_build_object('name', 'Livre en ligne', 'kind', 'livre', 'reading_status', 'a_lire',
         'external_url', 'https://example.com/livre', 'cover_key', 'covers/55555555-5555-5555-5555-555555555555.avif'), null);
  assert r ? 'ok', 'link book with cover saved (W1): ' || r::text;
  v_doc2 := (r->'document'->>'id')::uuid;
  assert (select source = 'link' and storage_path is null and cover_key is not null from public.document where id = v_doc2), 'link book keeps storage_path null, has a cover';
  perform public.save_reading(v_doc2, jsonb_build_object('cover_key', null), null);  -- clear it (key 55 free again)
  assert (select cover_key is null from public.document where id = v_doc2), 'cover cleared with null';

  -- 3. Refusals, nothing written (and NO author card made for a refused cover).
  select count(*) into v_authors from public."Contact";
  r := public.save_reading(null, jsonb_build_object('name', 'Autre', 'reading_status', 'a_lire', 'author_name', 'Auteur Fantôme',
         'cover_key', 'covers/22222222-2222-2222-2222-222222222222.avif'), null);
  assert r->>'refused' = 'cover_not_yours', 'a WAITING job''s key refused: ' || r::text;
  assert (select count(*) from public."Contact") = v_authors, 'no author card left by a refused cover';
  r := public.save_reading(null, jsonb_build_object('name', 'Autre', 'reading_status', 'a_lire', 'cover_key', 'covers/33333333-3333-3333-3333-333333333333.avif'), null);
  assert r->>'refused' = 'cover_not_yours', 'the ADMIN''s done job refused for A (admin-style read does not leak in): ' || r::text;
  r := public.save_reading(null, jsonb_build_object('name', 'Autre', 'reading_status', 'a_lire', 'cover_key', 'covers/44444444-4444-4444-4444-444444444444.avif'), null);
  assert r->>'refused' = 'cover_not_yours', 'another team member''s done job refused: ' || r::text;
  r := public.save_reading(null, jsonb_build_object('name', 'Autre', 'reading_status', 'a_lire', 'cover_key', 'cards/K_9_abcdef12.avif'), null);
  assert r->>'refused' = 'cover_not_yours', 'a cards/ key refused: ' || r::text;
  r := public.save_reading(null, jsonb_build_object('name', 'Autre', 'reading_status', 'a_lire', 'cover_key', 'covers/zz.avif'), null);
  assert r->>'refused' = 'cover_not_yours', 'a malformed key refused: ' || r::text;
  r := public.save_reading(null, jsonb_build_object('name', 'Autre', 'reading_status', 'a_lire', 'cover_key', 'covers/66666666-6666-6666-6666-666666666666.avif'), null);
  assert r->>'refused' = 'cover_not_yours', 'a key with no job refused: ' || r::text;
  -- A cover already on another book.
  r := public.save_reading(null, jsonb_build_object('name', 'Copie', 'reading_status', 'a_lire', 'cover_key', 'covers/11111111-1111-1111-1111-111111111111.avif'), null);
  assert r->>'refused' = 'cover_used', 'the same cover on a second book refused: ' || r::text;

  -- 4. Replace: a new cover on an existing book returns the old key; unchanged cover is « unchanged ».
  r := public.save_reading(v_doc, jsonb_build_object('cover_key', 'covers/55555555-5555-5555-5555-555555555555.avif'), null);
  assert r ? 'ok' and r->'document'->>'cover_key' = 'covers/55555555-5555-5555-5555-555555555555.avif', 'cover replaced: ' || r::text;
  assert r->>'replaced_cover' = 'covers/11111111-1111-1111-1111-111111111111.avif', 'old key returned for the bin: ' || r::text;
  r := public.save_reading(v_doc, jsonb_build_object('cover_key', 'covers/55555555-5555-5555-5555-555555555555.avif'), null);
  assert r ? 'unchanged', 'the same cover again changes nothing: ' || r::text;
  -- An edit with no cover_key in p keeps the stored cover.
  r := public.save_reading(v_doc, jsonb_build_object('notes', 'une note'), null);
  assert r ? 'ok' and r->'document'->>'cover_key' = 'covers/55555555-5555-5555-5555-555555555555.avif', 'a key left out keeps the cover';
  assert r->>'replaced_cover' is null, 'nothing replaced when the cover did not move';

  -- 5. The previous key is free again: a done job of mine can be attached to another book now.
  r := public.save_reading(v_doc2, jsonb_build_object('cover_key', 'covers/11111111-1111-1111-1111-111111111111.avif'), null);
  assert r ? 'ok', 'a released key can be used again: ' || r::text;
end $$;
reset role;

-- As team member 15 (B): sees only its own done job.
select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where "ContactID" = 15;
set local role authenticated;
do $$
declare r jsonb;
begin
  r := public.save_reading(null, jsonb_build_object('name', 'Livre de B', 'reading_status', 'a_lire', 'cover_key', 'covers/11111111-1111-1111-1111-111111111111.avif'), null);
  assert r->>'refused' = 'cover_not_yours', 'B cannot attach A''s cover: ' || r::text;
  r := public.save_reading(null, jsonb_build_object('name', 'Livre de B', 'reading_status', 'a_lire', 'cover_key', 'covers/44444444-4444-4444-4444-444444444444.avif'), null);
  assert r ? 'ok', 'B attaches its own done cover: ' || r::text;
end $$;
reset role;

-- As the admin: an admin reads every job, yet only attaches a cover of a job it asked for.
select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where "ContactID" = 13;
set local role authenticated;
do $$
declare r jsonb;
begin
  assert public.is_admin(), 'signed in as admin';
  r := public.save_reading(null, jsonb_build_object('name', 'Admin vole', 'reading_status', 'a_lire', 'cover_key', 'covers/55555555-5555-5555-5555-555555555555.avif'), null);
  assert r->>'refused' = 'cover_not_yours', 'admin cannot attach another person''s cover: ' || r::text;
  r := public.save_reading(null, jsonb_build_object('name', 'Admin book', 'reading_status', 'a_lire', 'cover_key', 'covers/33333333-3333-3333-3333-333333333333.avif'), null);
  assert r ? 'ok', 'admin attaches its own: ' || r::text;
end $$;
reset role;

-- A visitor and an outsider cannot call the door (grant unchanged).
set local role anon;
do $$
declare ok boolean := false;
begin
  begin perform public.save_reading(null, '{"name":"x","reading_status":"a_lire"}'::jsonb, null); exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon cannot call save_reading';
end $$;
reset role;

select 'bibliotheque_cover.test.sql: all asserts passed' as result;
