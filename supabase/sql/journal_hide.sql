-- Journal hide: one door, all or nothing, un-hide restores only its own (TODO §1 « Bug batch leftovers »;
-- scope sheet docs/archive/design/2026-12-01/JournalHide.scope.md).
--
-- Before: `setJournalEntryHidden` wrote the entry, then its corrections, in two statements (a failure between them
-- left the entry hidden with its corrections shown, or the reverse), and un-hid every correction whose `hidden_by`
-- was set — which includes one hidden by a voice-note delete (`hidden_by` = the same admin).
--
-- Now: `set_journal_entry_hidden(p_entry, p_hidden)`, one function = one transaction.
--   • Hide: the entry and every correction not hidden yet get ONE stamp (`hidden_at = now()`, `hidden_by = auth.uid()`).
--     A correction already hidden (a discarded one, a PC proposal, a voice-note delete's) is left as it is.
--   • Un-hide: the entry, and only the corrections carrying the entry's own stamp (same `hidden_at`, same `hidden_by`).
--     A correction hidden by anything else has another stamp and stays hidden. A voice-note delete hides the line and its
--     corrections in ONE act with one stamp: un-hiding that line brings that same act's corrections back — decided, by
--     design (lead 2026-12-01).
--   • SECURITY INVOKER: who may hide is exactly what it was — `journal_entry_guard` (`journal_admin_only`) + the RLS
--     update / select policies. The door answers `admin_only` first for a signed-in non-admin; the guard stays the
--     backstop for any direct write. Service role / postgres (`auth.uid() is null`) works as before.
--   • Truthful: `not_found` (no such line for this caller — also another author's private line — or a correction id),
--     `unchanged` (already in the asked state: no write, no re-stamp), `ok` + `lines` otherwise.
--   • A locked photo line of another author makes `trg_journal_entry_photo_hidden_sync` raise: the whole call rolls back.
--
-- Replaces no live function and creates no helper. Run on the throwaway copy first
-- (supabase/sql/journal_hide.test.sql); live only on Pem's OK in the lead's conversation. Afterwards: `npm run gen:types`.

create or replace function public.set_journal_entry_hidden(p_entry bigint, p_hidden boolean)
returns jsonb
language plpgsql
security invoker
set search_path to 'public'
as $$
declare
  v_uid   uuid := auth.uid();
  v_now   timestamptz := now();
  v_row   public.journal_entry%rowtype;
  v_fixes int := 0;
begin
  -- Same test as journal_entry_guard: a signed-in non-admin never hides or un-hides.
  if v_uid is not null and not public.is_admin() then
    return jsonb_build_object('refused', 'admin_only');
  end if;

  -- The line, locked: two hides / un-hides of one line queue, and its stamp cannot move under this call.
  select * into v_row from public.journal_entry where id = p_entry for update;
  if not found or v_row.corrects_id is not null then
    return jsonb_build_object('refused', 'not_found');
  end if;

  if p_hidden then
    if v_row.hidden_at is not null then
      return jsonb_build_object('ok', true, 'unchanged', true, 'hidden', true);
    end if;
    update public.journal_entry set hidden_at = v_now, hidden_by = v_uid where id = p_entry;
    update public.journal_entry set hidden_at = v_now, hidden_by = v_uid where corrects_id = p_entry and hidden_at is null;
    get diagnostics v_fixes = row_count;
  else
    if v_row.hidden_at is null then
      return jsonb_build_object('ok', true, 'unchanged', true, 'hidden', false);
    end if;
    update public.journal_entry set hidden_at = null, hidden_by = null
      where corrects_id = p_entry and hidden_at = v_row.hidden_at and hidden_by is not distinct from v_row.hidden_by;
    get diagnostics v_fixes = row_count;
    update public.journal_entry set hidden_at = null, hidden_by = null where id = p_entry;
  end if;

  return jsonb_build_object('ok', true, 'hidden', p_hidden, 'lines', 1 + v_fixes);
end;
$$;

revoke all on function public.set_journal_entry_hidden(bigint, boolean) from public, anon;
grant execute on function public.set_journal_entry_hidden(bigint, boolean) to authenticated;
