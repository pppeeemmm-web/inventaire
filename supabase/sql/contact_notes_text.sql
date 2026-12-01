-- Kaizen #91 (Pem 2026-11-30): saving a contact whose notes hold the web reading (people in charge, with where each
-- was read) refused with « value too long for type character varying(255) ». The note is free text: no limit.
-- varchar(255) -> text is binary-coercible (no table rewrite). No view, index, policy or generated column reads
-- "Notes" (checked live 2026-12-01); ONE trigger names it (graph_contact_embedding_dirty, AFTER UPDATE OF ... "Notes"),
-- and Postgres refuses the type change under it: dropped and recreated exactly as live, in the same transaction.
-- Not applied live: the lead checks it and asks Pem.
begin;
drop trigger graph_contact_embedding_dirty on public."Contact";
alter table public."Contact" alter column "Notes" type text;
create trigger graph_contact_embedding_dirty
  after update of "Nom", "Prénom", "Notes", "NomInstitution" on public."Contact"
  for each row execute function graph_trg_contact_embedding_dirty();
commit;
