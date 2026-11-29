-- Tests for the 2026-11-29 data-safety SQL — throwaway Postgres only (the stress copy), NEVER live. One
-- transaction, rolled back at the end: nothing stays. Run from the main checkout (Git Bash):
--   for f in append_process_notes save_contacts_batch journal_correction_author_read cancel_work_order; do
--     cat supabase/sql/$f.sql; done > /tmp/x.sql   (then this file; merge_contacts_stock_stamp is proved
--   separately, its md5 guard is for the live body)
-- Users of the copy: 13 = admin (Pem), 14 = team member, 101 = signed in, not team.
\set ON_ERROR_STOP 1
begin;

create or replace function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
create or replace function pg_temp.ok(c boolean, what text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FAILED: %', what; end if; raise notice 'ok: %', what; end $$;

\i /tmp/ds/append_process_notes.sql
\i /tmp/ds/save_contacts_batch.sql
\i /tmp/ds/journal_correction_author_read.sql
\i /tmp/ds/cancel_work_order.sql

-- ids
select "auth_user_id" as pem from "Contact" where "ContactID" = 13 \gset
select "auth_user_id" as team from "Contact" where "ContactID" = 14 \gset
select "auth_user_id" as outsider from "Contact" where "ContactID" = 101 \gset
select id as proc from suivi_process limit 1 \gset

-- 1. append_process_notes: two appends both land; empty → unchanged; unknown → not_found; outsider → forbidden
update suivi_process set notes = 'base' where id = :'proc';
select pg_temp.as_user(:'team');
select pg_temp.ok(append_process_notes(:'proc', 'one') ? 'ok', 'process append 1');
select pg_temp.ok(append_process_notes(:'proc', 'two') ? 'ok', 'process append 2');
select pg_temp.ok((select notes from suivi_process where id = :'proc') = E'base\n\n---\n[Share]\none\n\n---\n[Share]\ntwo', 'both blocks kept, in order');
select pg_temp.ok(append_process_notes(:'proc', '  ') ? 'unchanged', 'empty block → unchanged');
select pg_temp.ok(append_process_notes(gen_random_uuid(), 'x') ->> 'refused' = 'not_found', 'unknown entry → not_found');
reset role;
select pg_temp.as_user(:'outsider');
select pg_temp.ok(append_process_notes(:'proc', 'x') ->> 'refused' = 'forbidden', 'not team → forbidden');
reset role;

-- 2. save_contacts_batch: one card refused (changed elsewhere since read: « stale ») → nothing written, the card named.
-- (A private card for a team member is refused by save_contact itself on live; the stress copy's save_contact
-- predates save_contact_private_check.sql, so the same all-or-none path is proved with a stale card.)
update "Contact" set "Notes" = 'priv' where "ContactID" = 103;
update "Contact" set "Notes" = 'n102' where "ContactID" = 102;
select pg_temp.as_user(:'team');
select save_contacts_batch(jsonb_build_array(
  jsonb_build_object('id', 102, 'fields', jsonb_build_object('Notes', 'n102 + batch')),
  jsonb_build_object('id', 103, 'fields', jsonb_build_object('Notes', 'priv + batch'), 'read', jsonb_build_object('Notes', 'what the screen had')))) as r \gset
select pg_temp.ok((:'r'::jsonb) ->> 'refused' = 'stale' and (:'r'::jsonb) ->> 'at' = '103', 'refused, names card 103');
reset role;
select pg_temp.ok((select "Notes" from "Contact" where "ContactID" = 102) = 'n102', 'card 102 NOT written (all or none)');
select pg_temp.as_user(:'team');
select pg_temp.ok(save_contacts_batch(jsonb_build_array(
  jsonb_build_object('id', 102, 'fields', jsonb_build_object('Notes', 'n102 + batch')),
  jsonb_build_object('id', 104, 'fields', jsonb_build_object('Actif', true)))) ->> 'saved' = '2', 'two visible cards → saved 2');
-- a stale read refuses the batch too
select pg_temp.ok(save_contacts_batch(jsonb_build_array(
  jsonb_build_object('id', 102, 'fields', jsonb_build_object('Notes', 'again'), 'read', jsonb_build_object('Notes', 'old')))) ->> 'refused' = 'stale', 'stale read → stale');
reset role;
select pg_temp.ok((select "Notes" from "Contact" where "ContactID" = 102) = 'n102 + batch', 'second batch written');
select pg_temp.ok(save_contacts_batch('[]'::jsonb) ->> 'refused' = 'bad_field', 'empty batch → bad_field');

-- 3. A team member's private entry corrected by Pem: the author reads the correction; another team member does not
insert into journal_entry (kind, body, provenance, verification, event_on, event_precision, visibility, author_id)
values ('note', 'my private words', 'typed', 'verified', current_date, 'day', 'private', :'team') returning id as root \gset
insert into journal_entry (kind, body, provenance, verification, event_on, event_precision, visibility, author_id, corrects_id, ai_links_at)
values ('note', 'corrected by Pem', 'typed', 'verified', current_date, 'day', 'private', :'pem', :root, now()) returning id as corr \gset
select pg_temp.as_user(:'team');
select pg_temp.ok((select count(*) from journal_entry where id = :corr) = 1, 'author reads the correction of their private entry');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pem', 'role', 'authenticated')::text, true);
update "Contact" set is_team_member = true where "ContactID" = 101;
select pg_temp.as_user(:'outsider');
select pg_temp.ok((select count(*) from journal_entry where id in (:root, :corr)) = 0, 'another team member reads neither');
reset role;
select set_config('request.jwt.claims', json_build_object('sub', :'pem', 'role', 'authenticated')::text, true);
update "Contact" set is_team_member = false where "ContactID" = 101;

-- 4. cancel_work_order: a signed sale with a reserved work
insert into work_order (kind, party_id, status) values ('sale', 104, 'draft') returning id as ord \gset
insert into work_order_work (order_id, oeuvre_id) values (:'ord', 32);
update work_order set status = 'signed' where id = :'ord';
update "Oeuvres" set "statusId" = 4, "AcheteurID" = 104 where "OeuvreID" = 32;
select pg_temp.as_user(:'team');
select pg_temp.ok(cancel_work_order(:'ord', 'draft') ->> 'refused' = 'step', 'status read differs → step, nothing written');
reset role;
select pg_temp.ok((select status from work_order where id = :'ord') = 'signed', 'still signed');
-- a refused work move rolls everything back
create function pg_temp.refuse_move() returns trigger language plpgsql as $$ begin raise exception 'test: move refused'; end $$;
create trigger zz_test_refuse before update on "Oeuvres" for each row when (old."OeuvreID" = 32) execute function pg_temp.refuse_move();
savepoint s1;
do $$ begin
  perform pg_temp.as_user((select auth_user_id from "Contact" where "ContactID" = 14));
  perform cancel_work_order((select id from work_order where party_id = 104 and kind = 'sale' order by created_at desc limit 1), 'signed');
  raise exception 'FAILED: refused move did not raise';
exception when others then
  if sqlerrm like 'FAILED%' then raise; end if;
  raise notice 'ok: refused move raised (%)', sqlerrm;
end $$;
rollback to savepoint s1;
reset role;
drop trigger zz_test_refuse on "Oeuvres";
select pg_temp.ok((select status from work_order where id = :'ord') = 'signed' and (select "statusId" from "Oeuvres" where "OeuvreID" = 32) = 4, 'after a refused move: order signed, work reserved');
select pg_temp.as_user(:'team');
select cancel_work_order(:'ord', 'signed') as c \gset
reset role;
select pg_temp.ok((:'c'::jsonb) ->> 'ok' = 'true' and (:'c'::jsonb) -> 'released' = '[32]'::jsonb, 'cancel ok, work 32 released');
select pg_temp.ok((select status from work_order where id = :'ord') = 'cancelled' and (select "statusId" from "Oeuvres" where "OeuvreID" = 32) = 2
  and (select "AcheteurID" from "Oeuvres" where "OeuvreID" = 32) is null, 'order cancelled, work Disponible, no buyer');
select pg_temp.as_user(:'outsider');
select pg_temp.ok(cancel_work_order(:'ord', 'cancelled') ->> 'refused' = 'forbidden', 'not team → forbidden');
reset role;

rollback;
