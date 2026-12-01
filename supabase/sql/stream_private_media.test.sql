-- Test for stream_private_media.sql — on the THROWAWAY Docker copy only, NEVER live. Not a scratch-DB file: it uses the
-- copy's stress accounts and writes nothing that survives (one transaction, ROLLED BACK by the runner).
-- Runner (one transaction: slice 1 if the copy lacks it, slice 2, this test, rollback):
--   pwsh: & { 'begin;'; (gc supabase/sql/stream_private.sql) -notmatch '^(begin|commit);$';
--             (gc supabase/sql/stream_private_media.sql) -notmatch '^(begin|commit);$';
--             (gc supabase/sql/stream_private_media.test.sql); 'rollback;' } | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
-- Accounts: pem.stress = admin (A), team.stress = team (T), outsider.stress made a second team member (O).
-- Last line: « stream_private_media test: all passed ».

select set_config('t.a', (select id::text from auth.users where email = 'pem.stress@example.test'), true);
select set_config('t.t', (select id::text from auth.users where email = 'team.stress@example.test'), true);
select set_config('t.o', (select id::text from auth.users where email = 'outsider.stress@example.test'), true);
set local session_replication_role = replica;
update public."Contact" set is_team_member = true where auth_user_id = current_setting('t.o')::uuid;
insert into public."Contact" ("Nom", auth_user_id, is_team_member)
  select 'Second membre (test)', current_setting('t.o')::uuid, true
  where not exists (select 1 from public."Contact" where auth_user_id = current_setting('t.o')::uuid);

-- Items, written as the owner with triggers off:
--   v / tv   T's voice note and its line          p / tp   T's photo and its line (accepted)
--   d / td   T's scan and its line                vp / tvp Pem's voice note on a line of T's (not T's own)
--   c / tc   a certificate on T's line            d2       a scan carried by two lines of T's
--   dm / tdm a scan a moment holds                 jobs: waiting scan + colour guesses on d / v, a done reading of d
do $$
declare
  a uuid := current_setting('t.a')::uuid; t uuid := current_setting('t.t')::uuid;
  id bigint; u uuid;
begin
  insert into public.voice_note (id, user_id, transcript, subject) values (gen_random_uuid(), t, 'les mots privés de T', 'sujet T') returning voice_note.id into u; perform set_config('t.v', u::text, true);
  insert into public.journal_entry (kind, body, author_id, voice_note_id) values ('voice', 'T voix (media test)', t, u) returning journal_entry.id into id; perform set_config('t.tv', id::text, true);
  insert into public.inspiration_photo (id, author_id, image_key, caption, day) values (gen_random_uuid(), t, 'inspiration/media-test.avif', 'légende T', current_date) returning inspiration_photo.id into u; perform set_config('t.p', u::text, true);
  insert into public.journal_entry (kind, body, author_id, photo_id, provenance) values ('note', 'T photo (media test)', t, u, 'photo') returning journal_entry.id into id; perform set_config('t.tp', id::text, true);
  insert into public.document (id, kind, name, storage_path) values (gen_random_uuid(), 'scan', 'Scan privé T', 'scans/media-test/p01.avif') returning document.id into u; perform set_config('t.d', u::text, true);
  insert into public.journal_entry (kind, body, author_id, document_id) values ('note', 'T scan (media test)', t, u) returning journal_entry.id into id; perform set_config('t.td', id::text, true);
  insert into public.voice_note (id, user_id, transcript) values (gen_random_uuid(), a, 'voix de Pem') returning voice_note.id into u;
  insert into public.journal_entry (kind, body, author_id, voice_note_id) values ('voice', 'T porte la voix de Pem (media test)', t, u) returning journal_entry.id into id; perform set_config('t.tvp', id::text, true);
  insert into public.document (id, kind, name, storage_path, cert_id) values (gen_random_uuid(), 'scan', 'Certificat', 'scans/media-test-c/p01.avif', 'CERT-MEDIA-TEST') returning document.id into u;
  insert into public.journal_entry (kind, body, author_id, document_id) values ('note', 'T certificat (media test)', t, u) returning journal_entry.id into id; perform set_config('t.tc', id::text, true);
  insert into public.document (id, kind, name, storage_path) values (gen_random_uuid(), 'scan', 'Scan à deux lignes', 'scans/media-test-2/p01.avif') returning document.id into u;
  insert into public.journal_entry (kind, body, author_id, document_id) values ('note', 'T scan ligne 1 (media test)', t, u) returning journal_entry.id into id; perform set_config('t.td2', id::text, true);
  insert into public.journal_entry (kind, body, author_id, document_id) values ('note', 'T scan ligne 2 (media test)', t, u);
  insert into public.document (id, kind, name, storage_path) values (gen_random_uuid(), 'scan', 'Scan d''un moment', 'scans/media-test-m/p01.avif') returning document.id into u;
  insert into public.moment (happened_on, kind, summary, document_id) values (current_date, 'other', 'moment (media test)', u);
  insert into public.journal_entry (kind, body, author_id, document_id) values ('note', 'T scan du moment (media test)', t, u) returning journal_entry.id into id; perform set_config('t.tdm', id::text, true);
  insert into public.ai_job (kind, target_id, payload, requested_by, status) values ('scan', current_setting('t.d'), '{}'::jsonb, t, 'waiting');
  insert into public.ai_job (kind, target_id, status) values ('stream', 'document:' || current_setting('t.d'), 'waiting');
  insert into public.ai_job (kind, target_id, payload, requested_by, status, done_at, result)
    values ('scan', current_setting('t.d'), '{}'::jsonb, t, 'done', now(), jsonb_build_object('text', 'le texte lu du scan de T'))
    returning ai_job.id into id; perform set_config('t.jscan', id::text, true);
  insert into public.ai_job (kind, target_id, status, done_at, result)
    values ('stream', 'voice:' || current_setting('t.v'), 'done', now(), jsonb_build_object('why', 'parle de la toile de T'))
    returning ai_job.id into id; perform set_config('t.jguess', id::text, true);
  -- the file ledger: T's audio key; a scan Pem uploaded that T put a line on
  update public.voice_note set audio_r2_key = 'voice-note/' || current_setting('t.v') || '/recording.webm' where voice_note.id = current_setting('t.v')::uuid;
  insert into public.storage_object_ledger (bucket, object_key, uploaded_by) values ('media-test', 'voice-note/' || current_setting('t.v') || '/recording.webm', t);
  insert into public.document (id, kind, name, storage_path) values (gen_random_uuid(), 'scan', 'Scan de Pem', 'scans/media-test-pem/p01.avif') returning document.id into u;
  insert into public.storage_object_ledger (bucket, object_key, uploaded_by) values ('media-test', 'scans/media-test-pem/p01.avif', a);
  insert into public.journal_entry (kind, body, author_id, document_id) values ('note', 'T sur le scan de Pem (media test)', t, u) returning journal_entry.id into id; perform set_config('t.tdp', id::text, true);
  -- an idea that T's voice note and scan are filed on (Pem deletes it in §2)
  insert into public.concept (titre) values ('idée (media test)') returning concept.id into u; perform set_config('t.c', u::text, true);
  update public.voice_note set concept_id = u where voice_note.id = current_setting('t.v')::uuid;
  update public.document set concept_id = u where document.id = current_setting('t.d')::uuid;
end $$;
set local session_replication_role = origin;

-- ── 0. Grants and columns ──
do $$ begin
  assert not has_function_privilege('anon', 'public.locked_media(uuid[], uuid[], uuid[], integer, integer, uuid, text, text[])', 'execute'), 'visitor cannot ask locked_media';
  assert has_function_privilege('authenticated', 'public.locked_media(uuid[], uuid[], uuid[], integer, integer, uuid, text, text[])', 'execute'), 'signed-in reaches locked_media';
  assert not has_function_privilege('authenticated', 'public.media_private_guard()', 'execute'), 'guard not callable';
  assert not has_function_privilege('authenticated', 'public.stream_mark_private_guard()', 'execute'), 'mark guard not callable';
  assert not has_function_privilege('authenticated', 'public.moment_document_private_guard()', 'execute'), 'moment guard not callable';
  assert not has_function_privilege('anon', 'public._ai_job_open(text, text)', 'execute'), 'visitor cannot call the helper';
  assert not has_function_privilege('anon', 'public._ledger_key_open(text)', 'execute'), 'visitor cannot call the ledger helper';
  assert not has_function_privilege('anon', 'public.move_locked_media_key(text, uuid, text)', 'execute'), 'visitor moves no file';
  assert not has_function_privilege('authenticated', 'public.journal_entry_link_private_guard()', 'execute'), 'link guard not callable';
  assert not exists (select 1 from pg_policies where tablename = 'document' and policyname = 'document_team_all'), 'the one « all » rule is gone';
  assert (select count(*) from pg_policies where tablename = 'document') = 4, 'document: four rules';
end $$;

-- ── 1. T locks lines carrying a voice note, a photo, a scan; the refusals ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb;
begin
  assert public.is_team() and not public.is_admin(), 'acting as T';
  r := public.set_journal_visibility(current_setting('t.tvp')::bigint, true);
  assert r->>'refused' = 'media_not_yours', 'someone else''s voice note stays shared: ' || r;
  r := public.set_journal_visibility(current_setting('t.tc')::bigint, true);
  assert r->>'refused' = 'media_shared', 'a certificate stays shared: ' || r;
  r := public.set_journal_visibility(current_setting('t.td2')::bigint, true);
  assert r->>'refused' = 'media_shared', 'a scan on two lines stays shared: ' || r;
  r := public.set_journal_visibility(current_setting('t.tdm')::bigint, true);
  assert r->>'refused' = 'media_shared', 'a moment''s paper stays shared: ' || r;
  r := public.set_journal_visibility(current_setting('t.tdp')::bigint, true);
  assert r->>'refused' = 'media_not_yours', 'a scan Pem uploaded is not T''s to lock: ' || r;
  r := public.set_journal_visibility(current_setting('t.tv')::bigint, true);
  assert r->>'ok' = 'true', 'voice line locked: ' || r;
  r := public.set_journal_visibility(current_setting('t.tp')::bigint, true);
  assert r->>'ok' = 'true', 'photo line locked: ' || r;
  r := public.set_journal_visibility(current_setting('t.td')::bigint, true);
  assert r->>'ok' = 'true', 'scan line locked: ' || r;
  assert (select private_by from public.voice_note where id = current_setting('t.v')::uuid) = current_setting('t.t')::uuid, 'voice note locked by T';
  assert (select private_by from public.inspiration_photo where id = current_setting('t.p')::uuid) = current_setting('t.t')::uuid, 'photo locked by T';
  assert (select private_by from public.document where id = current_setting('t.d')::uuid) = current_setting('t.t')::uuid, 'scan locked by T, T still reads it';
  assert not exists (select 1 from public.locked_media(array[current_setting('t.v')::uuid], null, array[current_setting('t.d')::uuid])), 'nothing is locked for its own author';
  -- the marker moves only through the door
  begin
    update public.document set private_by = null where id = current_setting('t.d')::uuid;
    assert false, 'direct unlock must fail';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.document (kind, name, private_by) values ('scan', 'né privé', current_setting('t.t')::uuid);
    assert false, 'a paper is never born locked';
  exception when insufficient_privilege then null; end;
  -- T colours their own locked voice note
  r := public.set_stream_mark(null, current_setting('t.v')::uuid, null, array['creation']);
  assert r->>'ok' = 'true', 'T marks their own: ' || r;
  -- B1: the locked recording gets a fresh file name (the app copies, then deletes the old one)
  r := public.move_locked_media_key('voice', current_setting('t.v')::uuid, 'voice-note/' || current_setting('t.v') || '/' || md5('x') || '.webm');
  assert r->>'ok' = 'true' and r->>'old_key' like 'voice-note/%/recording.webm', 'voice key moved: ' || r;
  r := public.move_locked_media_key('voice', current_setting('t.v')::uuid, 'voice-note/other/' || md5('x') || '.webm');
  assert r->>'refused' = 'bad_key', 'a key outside its folder: ' || r;
  r := public.move_locked_media_key('photo', current_setting('t.p')::uuid, 'inspiration/P_' || replace(current_setting('t.p'), '-', '') || '_' || md5('y') || '.avif');  -- prefix rule: stream_private_media_2.sql
  assert r->>'ok' = 'true', 'photo key moved: ' || r::text;
  -- T's second line on the locked voice note follows it
  insert into public.journal_entry (kind, body, author_id, voice_note_id, engine)
    values ('voice', 'T second texte (media test)', current_setting('t.t')::uuid, current_setting('t.v')::uuid, 'media-test');
  assert (select visibility from public.journal_entry where voice_note_id = current_setting('t.v')::uuid and engine = 'media-test') = 'private', 'a new line on a locked media is private';
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from public.ai_job where kind = 'scan' and status = 'waiting' and target_id = current_setting('t.d')), 'waiting scan reading dropped';
  assert not exists (select 1 from public.ai_job where kind = 'stream' and status = 'waiting' and target_id in ('voice:' || current_setting('t.v'), 'document:' || current_setting('t.d'))), 'waiting colour guesses dropped';
  assert exists (select 1 from public.ai_job where id = current_setting('t.jscan')::bigint), 'the done reading stays (its author reads it)';
  -- the app records the new file in the ledger after the move (service key)
  insert into public.storage_object_ledger (bucket, object_key, uploaded_by)
    select 'media-test', audio_r2_key, current_setting('t.t')::uuid from public.voice_note where id = current_setting('t.v')::uuid;
end $$;

-- ── 2. Pem (admin) is locked out: no row, no reading, no change; only « 🔒 Privé · <name> » ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb; n int; x record;
begin
  assert public.is_admin(), 'acting as Pem';
  assert not exists (select 1 from public.voice_note where id = current_setting('t.v')::uuid), 'Pem does not read the voice note';
  assert not exists (select 1 from public.inspiration_photo where id = current_setting('t.p')::uuid), 'nor the photo';
  assert not exists (select 1 from public.document where id = current_setting('t.d')::uuid), 'nor the scan (Vault, papers, search)';
  assert not exists (select 1 from public.ai_job where id = current_setting('t.jscan')::bigint), 'nor the PC''s reading of it (Bureau IA)';
  assert not exists (select 1 from public.ai_job where id = current_setting('t.jguess')::bigint), 'nor the PC''s colour reason on it';
  assert not exists (select 1 from public.storage_object_ledger where object_key like 'voice-note/' || current_setting('t.v') || '/' || md5('x') || '%'), 'nor its new audio key in the file ledger';
  assert exists (select 1 from public.storage_object_ledger where object_key = 'scans/media-test-pem/p01.avif'), 'Pem reads the ledger otherwise';
  begin
    insert into public.document (kind, name, storage_path) values ('scan', 'pointe sur le fichier de T', 'scans/media-test/p01.avif');
    assert false, 'a second row on the same file must fail';
  exception when unique_violation then null; end;
  begin
    insert into public.journal_entry_link (entry_id, oeuvre_id, relation, created_by) values (current_setting('t.tv')::bigint, (select "OeuvreID" from public."Oeuvres" limit 1), 'about', current_setting('t.a')::uuid);
    assert false, 'Pem links nothing onto a private line';
  exception when insufficient_privilege then null; end;
  assert not public._stream_item_readable(null, current_setting('t.v')::uuid, null), 'colours of the voice note: not readable';
  assert not exists (select 1 from public.stream_mark where voice_note_id = current_setting('t.v')::uuid), 'T''s mark not read by Pem';
  update public.document set name = 'renommé' where id = current_setting('t.d')::uuid;
  get diagnostics n = row_count; assert n = 0, 'Pem renames nothing';
  delete from public.voice_note where id = current_setting('t.v')::uuid;
  get diagnostics n = row_count; assert n = 0, 'Pem deletes nothing';
  delete from public.inspiration_photo where id = current_setting('t.p')::uuid;
  get diagnostics n = row_count; assert n = 0, 'Pem deletes no photo';
  begin
    perform public.inspiration_photo_remove(current_setting('t.p')::uuid);
    assert false, 'inspiration_photo_remove must fail';
  exception when insufficient_privilege then null; end;
  begin
    perform public.inspiration_photo_set_text(current_setting('t.p')::uuid, 'Pem réécrit', '[]'::jsonb);
    assert false, 'inspiration_photo_set_text must fail';
  exception when insufficient_privilege then null; end;
  r := public.set_stream_mark(null, current_setting('t.v')::uuid, null, array['business']);
  assert r->>'refused' = 'not_found', 'Pem cannot colour it: ' || r;
  begin
    perform public.save_moment(jsonb_build_object('happened_on', current_date, 'kind', 'other', 'summary', 'x',
      'people', jsonb_build_array(jsonb_build_object('contact_id', (select "ContactID" from public."Contact" where auth_user_id = current_setting('t.a')::uuid limit 1))),
      'document_id', current_setting('t.d')));
    assert false, 'a moment never takes a locked paper';
  exception when no_data_found then null; end;
  begin
    insert into public.journal_entry (kind, body, author_id, voice_note_id, engine)
      values ('voice', 'Pem sur la voix de T', current_setting('t.a')::uuid, current_setting('t.v')::uuid, 'media-test-pem');
    assert false, 'Pem writes no line on a locked voice note';
  exception when insufficient_privilege then null; end;
  -- what Pem may know: it is there, it is T's
  select count(*) into n from public.locked_media(array[current_setting('t.v')::uuid], array[current_setting('t.p')::uuid], array[current_setting('t.d')::uuid]);
  assert n = 3, 'three locked items, got ' || n;
  for x in select * from public.locked_media(null, null, array[current_setting('t.d')::uuid]) loop
    assert x.kind = 'document' and x.author is not null and x.author <> '?', 'scan locked, with its author''s name: ' || x.author;
  end loop;
  assert not exists (select 1 from public.locked_media(array[gen_random_uuid()])), 'an unknown id: nothing';
  assert public.move_locked_media_key('voice', current_setting('t.v')::uuid, 'voice-note/' || current_setting('t.v') || '/' || md5('z') || '.webm')->>'refused' = 'not_found', 'Pem moves no locked file';
  assert (select count(*) from public.locked_media(p_kinds => array['document']) where id = current_setting('t.d')::uuid) = 1
     and not exists (select 1 from public.locked_media(p_kinds => array['document']) where kind <> 'document'), 'kinds filter (the Vault)';
  assert (select count(*) from public.locked_media() where id in (current_setting('t.v')::uuid, current_setting('t.p')::uuid, current_setting('t.d')::uuid)) = 3, 'no argument: every locked media (the Vault)';
end $$;
reset role;

-- Pem deletes the idea T's locked voice note and scan are filed on: the link clears, nothing fails (review B3).
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
delete from public.concept where id = current_setting('t.c')::uuid;
do $$ begin
  assert (select concept_id from public.voice_note where id = current_setting('t.v')::uuid) is null, 'voice note unfiled';
  assert (select concept_id from public.document where id = current_setting('t.d')::uuid) is null, 'scan unfiled';
  assert (select private_by from public.document where id = current_setting('t.d')::uuid) is not null, 'still locked';
  begin
    update public.document set name = 'Pem renomme' where id = current_setting('t.d')::uuid;  -- owner role, Pem's id
    assert false, 'content stays the author''s, even past the rules';
  exception when insufficient_privilege then null; end;
end $$;

-- ── 3. O (another team member) the same; the PC (service key) marks nothing locked ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.o'), 'role', 'authenticated')::text, true);
do $$ begin
  assert public.is_team() and not public.is_admin(), 'acting as O';
  assert not exists (select 1 from public.document where id = current_setting('t.d')::uuid), 'O does not read the scan';
  assert (select count(*) from public.locked_media(null, null, array[current_setting('t.d')::uuid])) = 1, 'O sees the lock on a paper (the team read papers)';
  assert not exists (select 1 from public.locked_media(array[current_setting('t.v')::uuid])), 'O never learns of T''s voice note (never read it)';
  assert not exists (select 1 from public.locked_media() where kind = 'voice'), 'not even with no argument';
  assert not exists (select 1 from public.storage_object_ledger), 'O reads no file ledger';
end $$;
reset role;
select set_config('request.jwt.claims', '', true);
do $$ begin
  begin
    insert into public.stream_mark (document_id, streams, state) values (current_setting('t.d')::uuid, array['creation'], 'guessed');
    assert false, 'the PC marks nothing locked';
  exception when insufficient_privilege then null; end;
  assert not public._stream_item_markable(null, null, current_setting('t.d')::uuid), 'the PC: not colourable';
end $$;
set local role anon;
do $$ begin
  assert not exists (select 1 from public.document where id = current_setting('t.d')::uuid), 'a visitor reads nothing';
end $$;
reset role;

-- ── 4. T unlocks: the media and every line that followed it are shared again ──
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.t'), 'role', 'authenticated')::text, true);
do $$
declare r jsonb;
begin
  r := public.set_journal_visibility(current_setting('t.tv')::bigint, false);
  assert r->>'ok' = 'true' and (r->>'lines')::int = 2, 'voice line and its follower unlocked: ' || r;
  assert (select private_by from public.voice_note where id = current_setting('t.v')::uuid) is null, 'voice note shared again';
  r := public.set_journal_visibility(current_setting('t.td')::bigint, false);
  assert r->>'ok' = 'true', 'scan unlocked: ' || r;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('t.a'), 'role', 'authenticated')::text, true);
do $$ begin
  assert exists (select 1 from public.voice_note where id = current_setting('t.v')::uuid), 'Pem reads the voice note again';
  assert exists (select 1 from public.document where id = current_setting('t.d')::uuid), 'and the scan';
  assert exists (select 1 from public.ai_job where id = current_setting('t.jscan')::bigint), 'and its reading';
  assert not exists (select 1 from public.inspiration_photo where id = current_setting('t.p')::uuid), 'the photo stays locked';
end $$;
reset role;

select 'stream_private_media test: all passed';
