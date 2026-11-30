-- Test for bibliotheque.sql — the throwaway Docker copy only, NEVER live. Run it as one transaction that rolls back:
--   (strip bibliotheque.sql's begin / commit) then
--   ( "begin;"; <bibliotheque.sql body>; <this file without its begin / rollback>; "rollback;" ) | docker exec -i supabase_db_stress psql -U postgres -v ON_ERROR_STOP=1
-- Signs in as the copy's admin, then as a team member, then as a visitor. Everything rolls back.
-- The copy may have no spheres yet (live has 13): one, as the owner, before signing in.
insert into public.contact_sphere (key, label_fr, label_en, position) values ('collector', 'Collectionneur', 'Collector', 10)
  on conflict (key) do nothing;
select set_config('request.jwt.claims', json_build_object('sub', auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" where is_admin and auth_user_id is not null order by "ContactID" limit 1;
set local role authenticated;

do $$
declare
  r jsonb; v_doc uuid; v_doc2 uuid; v_entry bigint; v_author int; v_n int; ok boolean; v_link bigint;
begin
  assert public.is_admin(), 'signed in as admin';

  -- 1. A new book with a new author, linked to a Journal line
  insert into public.journal_entry (event_on, kind, body, author_id)
  values (current_date, 'note', 'Test bibliothèque — acheté le livre', auth.uid()) returning id into v_entry;
  r := public.save_reading(null, jsonb_build_object('name', 'Spirituelles Odyssées', 'kind', 'livre',
         'reading_status', 'a_lire', 'author_name', 'Auteur Test Copie', 'acquisition', 'neuf',
         'local_location', 'atelier'), v_entry);
  assert r ? 'ok', 'book saved: ' || r::text;
  v_doc := (r->'document'->>'id')::uuid;
  v_author := (r->'document'->>'contact_id')::int;
  assert v_author is not null, 'author card made';
  assert exists (select 1 from public.contact_tag t join public.contact_sphere s on s.id = t.sphere_id
                  where t.contact_id = v_author and s.key = 'author'), 'author tagged Auteur';
  assert (select folder from public.document where id = v_doc) = 'Bibliothèque', 'folder Bibliothèque';
  assert exists (select 1 from public.journal_entry_link where entry_id = v_entry and document_id = v_doc
                  and validated_at is not null and proposed_by = 'pem'), 'line linked, validated (admin)';

  -- 2. Refusals in words, nothing written
  r := public.save_reading(null, jsonb_build_object('name', '', 'reading_status', 'a_lire'), null);
  assert r->>'refused' = 'title_required', 'empty title refused';
  r := public.save_reading(null, jsonb_build_object('name', 'X'), null);
  assert r->>'refused' = 'status_required', 'no status refused';
  ok := false; begin perform public.save_reading(null, jsonb_build_object('name', 'X', 'reading_status', 'bof'), null);
    exception when check_violation then ok := true; end;
  assert ok, 'bad status refused';
  ok := false; begin perform public.save_reading(null, jsonb_build_object('name', 'X', 'kind', 'facture', 'reading_status', 'a_lire'), null);
    exception when check_violation then ok := true; end;
  assert ok, 'a reading of kind facture refused';
  select id into v_doc2 from public.document where reading_status is null limit 1;
  if v_doc2 is not null then
    r := public.save_reading(v_doc2, jsonb_build_object('name', 'X', 'reading_status', 'lu'), null);
    assert r->>'refused' = 'not_a_reading', 'an invoice is not turned into a book';
  end if;

  -- 3. All or nothing: a failing link leaves no paper
  select count(*) into v_n from public.document where reading_status is not null;
  ok := false; begin perform public.save_reading(null, jsonb_build_object('name', 'Orphan', 'reading_status', 'a_lire'), -999999);
    exception when no_data_found then ok := true; end;
  assert ok, 'unknown entry refused';
  assert (select count(*) from public.document where reading_status is not null) = v_n, 'no paper left behind';

  -- 4. Link rules: one target, no duplicate, append-only, paper kept while linked
  ok := false; begin insert into public.journal_entry_link (entry_id, document_id, contact_id) values (v_entry, v_doc, v_author);
    exception when check_violation then ok := true; end;
  assert ok, 'document + contact in one row refused';
  r := public.save_reading(v_doc, jsonb_build_object('name', 'Spirituelles Odyssées', 'reading_status', 'en_cours',
         'contact_id', v_author), v_entry);
  assert r ? 'ok', 'update + same link again is fine (no duplicate)';
  assert (select count(*) from public.journal_entry_link where entry_id = v_entry and document_id = v_doc) = 1, 'one link';
  select id into v_link from public.journal_entry_link where entry_id = v_entry and document_id = v_doc;
  ok := false; begin update public.journal_entry_link set document_id = null, contact_id = v_author where id = v_link;
    exception when others then ok := true; end;
  assert ok, 'link target immutable';
  ok := false; begin delete from public.document where id = v_doc; exception when foreign_key_violation then ok := true; end;
  assert ok, 'linked paper not deleted';

  -- 5. « c. » read date → dates to firm up
  r := public.save_reading(v_doc, jsonb_build_object('name', 'Spirituelles Odyssées', 'reading_status', 'lu',
         'contact_id', v_author, 'read_on', '2026-04-01', 'read_on_precision', 'month', 'read_on_circa', true), null);
  assert (select count(*) from public.date_guesses where record_id = v_doc::text and field = 'read_on') = 1, 'c. read date listed';


  -- 5b. An edit keeps what it does not send; the same values again = « unchanged »
  r := public.save_reading(v_doc, jsonb_build_object('notes', 'note test'), null);
  assert r ? 'ok', 'notes edit ok';
  assert (select acquisition = 'neuf' and local_location = 'atelier' and source = 'local' and reading_status = 'lu'
            from public.document where id = v_doc), 'unsent fields kept (acquisition, place, source, status)';
  r := public.save_reading(v_doc, jsonb_build_object('notes', 'note test'), null);
  assert r ? 'unchanged', 'same values → unchanged';
  ok := false; begin perform public.save_reading(v_doc, jsonb_build_object('read_on', '2026-04-05', 'read_on_precision', 'decade'), null);
    exception when check_violation then ok := true; end;
  assert ok, 'decade read date must be YYY0-01-01';

  -- 5c. Direct inserts: unknown paper, duplicate, guard code
  ok := false; begin insert into public.journal_entry_link (entry_id, document_id, created_by) values (v_entry, gen_random_uuid(), auth.uid());
    exception when foreign_key_violation or insufficient_privilege then ok := true; end;
  assert ok, 'unknown paper refused';
  ok := false; begin insert into public.journal_entry_link (entry_id, document_id, created_by) values (v_entry, v_doc, auth.uid());
    exception when unique_violation then ok := true; end;
  assert ok, 'duplicate document link refused (23505)';
  ok := false; begin update public.journal_entry_link set relation = 'cite' where id = v_link;
    exception when sqlstate '23514' then ok := true; end;
  assert ok, 'guard raises 23514 journal_append_only';

  -- 5d. Existing spheres kept when « Auteur » is added; a failure after the card leaves no card
  select "ContactID" into v_n from public."Contact" where not coalesce(is_private, false) and "ContactID" <> v_author
    and not exists (select 1 from public.contact_tag t where t.contact_id = "ContactID") order by "ContactID" limit 1;
  perform public.set_contact_spheres(v_n, array['collector']);
  r := public.save_reading(null, jsonb_build_object('name', 'Livre sphère', 'reading_status', 'a_lire', 'contact_id', v_n), null);
  assert r ? 'ok', 'book with an existing card';
  assert (select array_agg(s.key order by s.key) from public.contact_tag t join public.contact_sphere s on s.id = t.sphere_id
           where t.contact_id = v_n) = array['author', 'collector'], 'collector kept, author added';
  select count(*) into v_n from public."Contact";
  ok := false; begin perform public.save_reading(null, jsonb_build_object('name', 'Rollback', 'reading_status', 'a_lire',
                         'author_name', 'Auteur Rollback'), -999999);
    exception when no_data_found then ok := true; end;
  assert ok and (select count(*) from public."Contact") = v_n, 'failed save leaves no author card';

  -- for the team step: a private card and a private admin line with a book link
  select "ContactID" into v_n from public."Contact" where is_private limit 1;
  perform set_config('bib.private_contact', v_n::text, true);
  insert into public.journal_entry (event_on, kind, body, author_id, visibility)
  values (current_date, 'note', 'Test ligne privée', auth.uid(), 'private') returning id into v_entry;
  perform public.save_reading(v_doc, '{}'::jsonb, v_entry);
  perform set_config('bib.private_entry', v_entry::text, true);
  perform set_config('bib.doc', v_doc::text, true);
  perform set_config('bib.entry', v_entry::text, true);
end $$;

-- 6. A team member: their link waits for Pem
select set_config('request.jwt.claims', json_build_object('sub', c.auth_user_id, 'role', 'authenticated')::text, true)
  from public."Contact" c where coalesce(c.is_team_member, false) and not coalesce(c.is_admin, false) and c.auth_user_id is not null
  order by c."ContactID" limit 1;
do $$
declare r jsonb; v_e bigint; v_c int; v_p int; ok boolean;
begin
  if public.is_admin() or not public.is_team() then
    raise notice 'no team account on the copy — team step skipped';
    return;
  end if;
  insert into public.journal_entry (event_on, kind, body, author_id) values (current_date, 'note', 'Test team livre', auth.uid())
    returning id into v_e;
  r := public.save_reading(null, jsonb_build_object('name', 'Livre équipe', 'reading_status', 'a_trouver'), v_e);
  assert r ? 'ok', 'team saves a book';
  assert exists (select 1 from public.journal_entry_link l where l.entry_id = v_e and l.document_id = (r->'document'->>'id')::uuid
                  and l.proposed_by = 'team' and l.validated_at is null), 'team link waits for Pem';
  -- a private card cannot be tagged through the door
  select "ContactID" into v_c from public."Contact" where is_private limit 1;  -- RLS hides it: null for team
  v_p := current_setting('bib.private_contact', true)::int;
  if v_p is not null then
    ok := false; begin perform public.save_reading(null, jsonb_build_object('name', 'Privé', 'reading_status', 'a_lire', 'contact_id', v_p), null);
      exception when insufficient_privilege then ok := true; end;
    assert ok, 'team cannot tag a private card as author';
  end if;
  -- another person's private line: its link is not readable
  if current_setting('bib.private_entry', true) is not null then
    assert not exists (select 1 from public.journal_entry_link where entry_id = current_setting('bib.private_entry')::bigint),
      'team does not read the link of a private line';
  end if;
end $$;

-- 7. A visitor: nothing
reset role;
set local role anon;
do $$
declare ok boolean := false;
begin
  begin perform public.save_reading(null, '{"name":"X","reading_status":"a_lire"}'::jsonb, null);
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'anon cannot call the door';
  assert (select count(*) from public.document where reading_status is not null) = 0, 'anon reads no book';
end $$;
reset role;
select 'bibliotheque.test.sql: all checks passed' as result;
