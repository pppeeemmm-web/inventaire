-- append_process_notes: the share sheet's « → Pipeline » adds its block to the entry's notes in ONE statement
-- (TODO §1 data safety, 2026-11-29). Replaces the app's read-then-write in share-triage/actions.ts
-- (two shares at once could lose one). Same pattern as append_contact_notes.sql.
-- Rules: team or admin only (suivi_process RLS is « team all »). Same block format as before
-- (appendBlock): « <notes>\n\n---\n[Share]\n<block> ».
-- Answers: {ok} · {unchanged} (empty block) · {refused: forbidden | not_found}.
-- Invoker (RLS applies as the caller); execute for authenticated only. Applied only on Pem's own OK;
-- test append_process_notes.test.sql on a throwaway copy first.

create or replace function public.append_process_notes(p_process uuid, p_block text)
returns jsonb
language plpgsql
security invoker
set search_path to ''
as $$
declare
  v_ws constant text := E' \n\r\t';
  v_id uuid;
begin
  if not (public.is_admin() or public.is_team()) then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  if nullif(btrim(coalesce(p_block, ''), v_ws), '') is null then
    if exists (select 1 from public.suivi_process s where s.id = p_process) then
      return jsonb_build_object('unchanged', true);
    end if;
    return jsonb_build_object('refused', 'not_found');
  end if;
  update public.suivi_process s
     set notes = case when nullif(btrim(coalesce(s.notes, ''), v_ws), '') is null then p_block
                      else btrim(s.notes, v_ws) || E'\n\n---\n[Share]\n' || p_block end,
         updated_at = now()
   where s.id = p_process
   returning s.id into v_id;
  if v_id is null then
    return jsonb_build_object('refused', 'not_found');
  end if;
  return jsonb_build_object('ok', true);
end
$$;

revoke all on function public.append_process_notes(uuid, text) from public, anon;
grant execute on function public.append_process_notes(uuid, text) to authenticated;
