-- T-188 slice 4 (lead, 2026-12-03) — the address list `contact_place_lines` answers in < 50 ms instead of ~770 ms.
-- NOT APPLIED: throwaway copy first, then Pem's OK in the lead's conversation.
--
-- Why: « others » (how many other people share the building) was a correlated count run once per row, each run
-- scanning contact_place ⋈ place through the read rules (contact_details_readable(), place_hidden_for_me()):
-- 47 rows → 2 140 function calls, 773 ms as Pem on live (EXPLAIN ANALYZE, SlowScreens.scope.md §1).
-- Now: the links are read once (materialized), the count is grouped once per building, and the building is joined by its
-- key. Live, as Pem, read-only EXPLAIN of this query (03/12): 59 ms (was 773 ms).
--
-- Same columns, same order, same types, same security_invoker → every reader and the grants are unchanged
-- (create or replace keeps the grants). Same read rules: the count runs as the person reading, over the same tables.
-- others = (distinct people at the building visible to the reader) − 1, because the row's own person is one of them:
-- the row is visible, so its own live link to that building is in the same count. A person linked to two floors of
-- one building counts once, as before.

create or replace view public.contact_place_lines with (security_invoker = true) as
with links as materialized (
  -- each live link once, with its building: read once through the rules (contact_details_readable, place_hidden_for_me)
  select c.id, c.contact_id, c.place_id, coalesce(p.root_id, p.id) as building_id, c.role, c.label, c.is_primary,
         c.position, c.since, p.parent_id, p.kind, p.name
    from public.contact_place c
    join public.place p on p.id = c.place_id
   where c.until is null
), per_building as (
  select building_id, count(distinct contact_id)::int as people
    from links
   group by building_id
)
select l.id,
       l.contact_id,
       l.place_id,
       l.building_id,
       l.role,
       l.label,
       l.is_primary,
       l.position,
       l.since,
       b.address        as adresse,
       b.postcode       as code_postal,
       b.town           as ville,
       b.country        as pays,
       case when l.parent_id is not null then l.name end as complement,
       b.shipping_notes,
       b.latitude,
       b.longitude,
       l.parent_id,
       l.kind,
       l.name           as place_name,
       greatest(coalesce(pb.people, 1) - 1, 0)::int as others
  from links l
  join public.place b on b.id = l.building_id   -- by its key: one row each, not the whole table per link
  left join per_building pb on pb.building_id = l.building_id;

-- Proof (copy, then live after Pem's OK), read-only:
--   1. same rows, same `others`, before vs after, as admin and as a team member:
--      select id, others from contact_place_lines order by id;   -- diff the two outputs: must be identical
--   2. speed: explain analyze select * from contact_place_lines;  -- < 50 ms as admin and as team
--   3. a team member still sees no private card's address (same rows as before).
