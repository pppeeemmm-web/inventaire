-- Kaizen #43 slice 2, follow-up (lead's check of stream_private_media.sql, 2026-12-01). NOT applied live: Pem's OK
-- comes through a main session. Proved on the throwaway copy with stream_private_media_2.test.sql.
--
-- move_locked_media_key: the photo branch did not tie the new key to the photo, nor check that no other photo uses it.
-- A team member calling the door by hand could point their locked photo at someone else's file; a later
-- inspiration_photo_remove would then hand that key to the app to delete. Now: a key no other photo, voice note or paper
-- holds, under the photo's own prefix (`inspiration/P_<photo id without dashes>_…`). Only lines marked « #43s2b » change.

begin;

do $$
begin
  if md5(pg_get_functiondef('public.move_locked_media_key(text,uuid,text)'::regprocedure)) <> '1963a6c8a49e3ce20181b665e5960520' then
    raise exception 'live body changed since 2026-12-01: re-read before applying';
  end if;
end $$;

create or replace function public.move_locked_media_key(p_kind text, p_id uuid, p_key text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  v_uid uuid := auth.uid();
  v_old text;
begin
  if v_uid is null or not is_team() then
    return jsonb_build_object('refused', 'forbidden');
  end if;
  -- #43s2b: a key nobody else holds (no photo, voice note or paper points at it).
  if p_key is not null and (exists (select 1 from inspiration_photo where image_key = p_key and id <> p_id)
                            or exists (select 1 from voice_note where audio_r2_key = p_key and id <> p_id)
                            or exists (select 1 from document where storage_path = p_key)) then
    return jsonb_build_object('refused', 'bad_key');
  end if;
  if p_kind = 'voice' then
    select audio_r2_key into v_old from voice_note where id = p_id and private_by = v_uid for update;
    if not found or v_old is null then return jsonb_build_object('refused', 'not_found'); end if;
    if p_key is null or p_key !~ ('^voice-note/' || p_id::text || '/[0-9a-f]{32}\.(webm|m4a|ogg|mp4|mp3|wav)$') then
      return jsonb_build_object('refused', 'bad_key');
    end if;
    update voice_note set audio_r2_key = p_key where id = p_id;
  elsif p_kind = 'photo' then
    select image_key into v_old from inspiration_photo where id = p_id and private_by = v_uid for update;
    if not found then return jsonb_build_object('refused', 'not_found'); end if;
    -- #43s2b: under the photo's own prefix
    if p_key is null or p_key !~ ('^inspiration/P_' || replace(p_id::text, '-', '') || '_[0-9a-f]{32}\.avif$') then
      return jsonb_build_object('refused', 'bad_key');
    end if;
    update inspiration_photo set image_key = p_key where id = p_id;
  else
    return jsonb_build_object('refused', 'kind');
  end if;
  if p_key = v_old then
    return jsonb_build_object('unchanged', true);
  end if;
  return jsonb_build_object('ok', true, 'old_key', v_old);
end;
$$;
revoke all on function public.move_locked_media_key(text, uuid, text) from public, anon;
grant execute on function public.move_locked_media_key(text, uuid, text) to authenticated;

commit;
