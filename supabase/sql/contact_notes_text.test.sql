-- Proof on the throwaway copy (supabase_db_stress), nothing stays (rollback). Expect: before = 600 chars refused, after = ok, trigger back.
begin;
do $$
declare cid int; refused boolean := false;
begin
  select "ContactID" into cid from public."Contact" limit 1;
  begin
    update public."Contact" set "Notes" = repeat('x', 600) where "ContactID" = cid;
  exception when string_data_right_truncation then refused := true;
  end;
  if not refused then raise exception 'before: a 600-character note was accepted (already text?)'; end if;
end $$;
drop trigger graph_contact_embedding_dirty on public."Contact";
alter table public."Contact" alter column "Notes" type text;
create trigger graph_contact_embedding_dirty after update of "Nom", "Prénom", "Notes", "NomInstitution" on public."Contact" for each row execute function graph_trg_contact_embedding_dirty();
do $$
declare cid int; n int;
begin
  select "ContactID" into cid from public."Contact" limit 1;
  update public."Contact" set "Notes" = repeat('x', 600) where "ContactID" = cid;
  select length("Notes") into n from public."Contact" where "ContactID" = cid;
  if n <> 600 then raise exception 'after: note length % <> 600', n; end if;
  if not exists (select 1 from pg_trigger where tgname='graph_contact_embedding_dirty' and tgrelid='public."Contact"'::regclass) then raise exception 'trigger missing'; end if;
  raise notice 'OK: 600-character note saved after the change';
end $$;
rollback;
