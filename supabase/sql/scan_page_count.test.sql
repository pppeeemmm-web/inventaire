-- Test for scan_page_count.sql — the throwaway Docker copy only (it holds the live schema), NEVER live.
-- Run from the repository root, in one transaction that rolls back (the copy keeps its state):
--   (echo 'begin;'; cat supabase/sql/scan_page_count.sql supabase/sql/scan_page_count.test.sql; echo 'rollback;') \
--     | docker exec -i supabase_db_stress psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qtA
-- Prints « scan_page_count: all pass » or stops at the first failed check.

do $$
declare
  k constant text := 'scans/2026-11-30_Lettre_a_Traquandi_866b5ee1/p01.avif';
  doc_id uuid;
  failed boolean;
begin
  -- 1. A page-scan with its count is accepted.
  insert into public.document (name, kind, storage_path, mime_type, page_count)
    values ('t page-scan', 'scan', k, 'image/avif', 3) returning document.id into doc_id;

  -- 2. A page-scan key without a count is refused.
  failed := false;
  begin
    insert into public.document (name, kind, storage_path, mime_type) values ('t no count', 'scan', replace(k, '866b5ee1', 'aaaaaaaa'), 'image/avif');
  exception when check_violation then failed := true;
  end;
  if not failed then raise exception 'FAIL 2: a page-scan key without page_count was accepted'; end if;

  -- 3. A count on any other paper is refused (old PDF scan, shared file of kind scan, root key).
  failed := false;
  begin
    insert into public.document (name, kind, storage_path, mime_type, page_count)
      values ('t pdf', 'scan', '2026-11-30_scan_Lettre_866b5ee1.pdf', 'application/pdf', 1);
  exception when check_violation then failed := true;
  end;
  if not failed then raise exception 'FAIL 3a: page_count on an old PDF scan was accepted'; end if;
  failed := false;
  begin
    insert into public.document (name, kind, storage_path, page_count) values ('t share', 'scan', '2026-11-30_scan_share_12_x_p01.avif', 1);
  exception when check_violation then failed := true;
  end;
  if not failed then raise exception 'FAIL 3b: page_count on a shared file was accepted'; end if;
  failed := false;
  begin
    insert into public.document (name, kind, storage_path, page_count) values ('t page 2', 'scan', replace(k, 'p01', 'p02'), 1);
  exception when check_violation then failed := true;
  end;
  if not failed then raise exception 'FAIL 3c: a page-2 key as storage_path was accepted'; end if;

  -- 4. The count stays within 1–24.
  failed := false;
  begin
    update public.document set page_count = 25 where document.id = doc_id;
  exception when check_violation then failed := true;
  end;
  if not failed then raise exception 'FAIL 4a: page_count 25 was accepted'; end if;
  failed := false;
  begin
    update public.document set page_count = 0 where document.id = doc_id;
  exception when check_violation then failed := true;
  end;
  if not failed then raise exception 'FAIL 4b: page_count 0 was accepted'; end if;

  -- 5. Every other paper is untouched: null count, any key, null storage_path (a link, a local copy).
  insert into public.document (name, kind, storage_path, mime_type) values ('t old pdf', 'scan', '2026-11-30_scan_Old_11111111.pdf', 'application/pdf');
  insert into public.document (name, kind, source, external_url) values ('t link', 'other', 'link', 'https://example.org');

  -- 6. The Vault « Modifier » (kind / notes / name / folder) keeps a page-scan valid.
  update public.document set kind = 'lettre', notes = 'edited', name = 'renamed', folder = 'Applications/Past' where document.id = doc_id;

  -- 7. Moving a page-scan's storage_path away from its key without clearing the count is refused.
  failed := false;
  begin
    update public.document set storage_path = 'elsewhere.avif' where document.id = doc_id;
  exception when check_violation then failed := true;
  end;
  if not failed then raise exception 'FAIL 7: a counted row left its page-scan key'; end if;

  -- 8. Every live row still passes (the constraint was added without NOT VALID, so this is already proven; counted here).
  if exists (select 1 from public.document where page_count is not null and storage_path !~ '^scans/') then
    raise exception 'FAIL 8: a counted row outside scans/';
  end if;

  raise notice 'scan_page_count: all pass';
end $$;
