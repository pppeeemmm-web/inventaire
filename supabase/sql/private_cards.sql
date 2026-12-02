-- « Privé » cards — the team keeps the NAME; the details are Pem's (Pem 02/12, scope docs/design/people/PrivateCards.scope.md).
-- NOT APPLIED until Pem's OK in the lead's conversation. Proven first on the throwaway copy (private_cards.test.sql).
--
-- What it does, in order:
--   0. One-off: the six cards that are already in the business (orders, works) or a team login stop being private
--      (15, 20, 27, 33, 848, 964) — BEFORE the rules below, so nothing of theirs is moved or hidden.
--   1. `Contact.private_stamped_at / _by`: Pem's hand stamp (set when an admin turns « Privé » on for an existing card).
--   2. `contact_details_readable(card)`: admin, the card's own login, or a card that is not private.
--   3. Read / write rules: contact_emails / phones / websites / socials / addresses, contact_place, place_address_map → that
--      helper; place → hidden when it is linked only to cards the caller may not read; system_log rows about a private card
--      and documents of a private card → admin / own only. anon loses its SELECT on the contact child tables.
--   4. Guard on `Contact`: outside the database's own doors (current_user = authenticated / anon) a non-admin cannot change
--      « Privé » or the stamp, cannot edit or delete a private card (except its own login's card).
--   5. Business: a business row (order, work owner / holder / buyer, invoice, shipment, pipeline, event, exhibition, expense,
--      supplier, printer, lab link, kit link, unplaced holder) naming a private card: refused for a non-admin; written by an
--      admin, the service role or the PC → the card stops being private, unless Pem stamped it.
--   6. Inline columns of a private card (e-mail, phones, street, postcode, town, country, notes, website, socials) are moved
--      to their homes (child rows, a place, a private Journal line for the notes) and emptied — whoever writes them.
--      When a card stops being private, the inline mirror is refilled from the child rows (readers of ordinary cards).
--
-- Idempotent. Run as the owner (Supabase SQL editor / psql as supabase_admin).

begin;

-- ── 0. One-off: already in the business, or a team login ──────────────────────────────────────────────────────────
update public."Contact" set is_private = false
 where "ContactID" in (15, 20, 27, 33, 848, 964) and coalesce(is_private, false);

-- ── 1. The stamp ─────────────────────────────────────────────────────────────────────────────────────────────────
alter table public."Contact" add column if not exists private_stamped_at timestamptz;
alter table public."Contact" add column if not exists private_stamped_by uuid;
comment on column public."Contact".private_stamped_at is
  'Pem turned « Privé » on by hand: a later business row does not clear it (private_cards.sql). Null = imported / unstamped.';

-- ── 2. Who may read a card's details ─────────────────────────────────────────────────────────────────────────────
create or replace function public.contact_details_readable(p_contact integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_contact is null
      or public.is_admin()
      or not exists (
           select 1 from public."Contact" c
            where c."ContactID" = p_contact
              and coalesce(c.is_private, false)
              and c.auth_user_id is distinct from (select auth.uid())
         );
$$;
revoke all on function public.contact_details_readable(integer) from public, anon;
grant execute on function public.contact_details_readable(integer) to authenticated, service_role;

-- A place is hidden from the caller when it is linked to at least one card and every card linked to it is one the caller
-- may not read (a studio or a place shared with an ordinary card stays visible).
create or replace function public.place_hidden_for_me(p_place bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not public.is_admin()
     and exists (select 1 from public.contact_place cp where cp.place_id = p_place)
     and not exists (
           select 1 from public.contact_place cp
            where cp.place_id = p_place and public.contact_details_readable(cp.contact_id)
         );
$$;
revoke all on function public.place_hidden_for_me(bigint) from public, anon;
grant execute on function public.place_hidden_for_me(bigint) to authenticated, service_role;

-- system_log rows: a row about a Contact is readable when that card's details are.
create or replace function public.contact_log_readable(p_table text, p_row text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_table is distinct from 'Contact' or p_row is null or p_row !~ '^[0-9]{1,9}$' then
    return true;
  end if;
  return public.contact_details_readable(p_row::integer);
end;
$$;
revoke all on function public.contact_log_readable(text, text) from public, anon;
grant execute on function public.contact_log_readable(text, text) to authenticated, service_role;

-- ── 3. Read / write rules ────────────────────────────────────────────────────────────────────────────────────────
do $rules$
declare
  tbl text;
  pol record;
begin
  foreach tbl in array array['contact_emails', 'contact_phones', 'contact_websites', 'contact_socials', 'contact_addresses', 'contact_place']
  loop
    for pol in select policyname from pg_policies where schemaname = 'public' and tablename = tbl loop
      execute format('drop policy if exists %I on public.%I', pol.policyname, tbl);
    end loop;
    execute format('alter table public.%I enable row level security', tbl);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using ((select public.is_team()) and public.contact_details_readable(contact_id))
         with check ((select public.is_team()) and public.contact_details_readable(contact_id))',
      tbl || ': team, card readable', tbl);
  end loop;
end;
$rules$;

-- The retired / history tables: no browser needs them anonymously.
revoke select on public.contact_emails, public.contact_phones, public.contact_websites, public.contact_socials,
  public.contact_addresses from anon;

-- place_address_map: history of old address ids → places; follows the old address row's card.
drop policy if exists place_address_map_team_read on public.place_address_map;
create policy place_address_map_team_read on public.place_address_map for select to authenticated
  using ((select public.is_team()) and exists (select 1 from public.contact_addresses a where a.id = address_id));

-- place: a home linked only to private cards is not the team's.
drop policy if exists place_team_all on public.place;
create policy place_team_all on public.place for all to authenticated
  using ((select public.is_team()) and not public.place_hidden_for_me(id))
  with check ((select public.is_team()) and not public.place_hidden_for_me(id));

-- system_log: a change log row about a private card is Pem's.
drop policy if exists system_log_team_read on public.system_log;
create policy system_log_team_read on public.system_log for select to authenticated
  using ((select public.is_team()) and public.contact_log_readable(table_name, row_id));

-- document: a paper / photo of a private card (a business-card photo) is Pem's.
drop policy if exists document_team_select on public.document;
create policy document_team_select on public.document for select to authenticated
  using ((select public.is_team()) and (private_by is null or private_by = (select auth.uid()))
         and public.contact_details_readable(contact_id));
drop policy if exists document_team_insert on public.document;
create policy document_team_insert on public.document for insert to authenticated
  with check ((select public.is_team()) and private_by is null and public.contact_details_readable(contact_id));
drop policy if exists document_team_update on public.document;
create policy document_team_update on public.document for update to authenticated
  using ((select public.is_team()) and (private_by is null or private_by = (select auth.uid()))
         and public.contact_details_readable(contact_id))
  with check ((select public.is_team()) and (private_by is null or private_by = (select auth.uid()))
         and public.contact_details_readable(contact_id));
drop policy if exists document_team_delete on public.document;
create policy document_team_delete on public.document for delete to authenticated
  using ((select public.is_team()) and (private_by is null or private_by = (select auth.uid()))
         and public.contact_details_readable(contact_id));

-- ── 4. Guard on Contact (the browser's direct writes) ────────────────────────────────────────────────────────────
-- current_user is « authenticated » / « anon » for a request from the browser; inside a SECURITY DEFINER door it is the
-- owner, and the door makes its own checks (save_contact refuses « Privé » to a non-admin).
create or replace function public.contact_private_guard()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  from_browser boolean := current_user in ('authenticated', 'anon');
  own boolean;
begin
  if tg_op = 'INSERT' then
    -- A team member never creates a card already « Privé » (the door refuses it too; this holds for direct writes).
    if from_browser and not public.is_admin()
       and (coalesce(new.is_private, false) or new.private_stamped_at is not null or new.private_stamped_by is not null) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    -- A card Pem creates « Privé » by hand is stamped; an import (header x-pem-private-import: 1, sent by
    -- importGoogleContacts only) and anything not made by the admin stay unstamped — their first business touch clears them.
    if coalesce(new.is_private, false) and public.is_admin()
       and coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-pem-private-import', '') <> '1' then
      new.private_stamped_at := now();
      new.private_stamped_by := (select auth.uid());
    else
      new.private_stamped_at := null;
      new.private_stamped_by := null;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    if from_browser and coalesce(old.is_private, false) and not public.is_admin() then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    return old;
  end if;

  own := old.auth_user_id is not null and old.auth_user_id = (select auth.uid());
  if from_browser and not public.is_admin() then
    if new.is_private is distinct from old.is_private
       or new.private_stamped_at is distinct from old.private_stamped_at
       or new.private_stamped_by is distinct from old.private_stamped_by then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if coalesce(old.is_private, false) and not own then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  end if;

  -- The stamp: an admin turns « Privé » on for an existing card; any turn-off clears it.
  if coalesce(new.is_private, false) and not coalesce(old.is_private, false) then
    if public.is_admin() then
      new.private_stamped_at := now();
      new.private_stamped_by := (select auth.uid());
    end if;
  elsif not coalesce(new.is_private, false) then
    new.private_stamped_at := null;
    new.private_stamped_by := null;
  end if;
  return new;
end;
$$;

drop trigger if exists contact_private_guard on public."Contact";
create trigger contact_private_guard
  before insert or update or delete on public."Contact"
  for each row execute function public.contact_private_guard();

-- ── 5. Business ends « Privé » ───────────────────────────────────────────────────────────────────────────────────
-- TG_ARGV[0] = the column holding the card id. Refuses a non-admin's business row on a private card; clears an unstamped
-- card when the row comes from an admin, the service role or the PC (auth.uid() is null).
create or replace function public.contact_business_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  col text := tg_argv[0];
  v_new text := to_jsonb(new) ->> col;
  v_old text;
  cid integer;
  priv boolean;
  stamped boolean;
begin
  if v_new is null or v_new !~ '^[0-9]{1,9}$' then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old) ->> col;
    if v_old is not distinct from v_new then
      return new;                       -- the card did not change on this row
    end if;
  end if;
  cid := v_new::integer;
  select coalesce(c.is_private, false), c.private_stamped_at is not null into priv, stamped
    from public."Contact" c where c."ContactID" = cid;
  if not coalesce(priv, false) then
    return new;
  end if;
  if (select auth.uid()) is not null and not public.is_admin() then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not stamped then
    update public."Contact" set is_private = false where "ContactID" = cid;
  end if;
  return new;
end;
$$;
revoke all on function public.contact_business_touch() from public, anon, authenticated;

do $biz$
declare
  r record;
begin
  for r in
    select * from (values
      ('work_order', 'party_id'), ('Oeuvres', 'ContactID'), ('Oeuvres', 'LocalisationID'), ('Oeuvres', 'AcheteurID'),
      ('invoice', 'party_id'), ('shipment', 'to_contact_id'), ('suivi_process', 'contact_id'),
      ('event_contact', 'contact_id'), ('expense', 'contact_id'),   -- exhibition is a view over the events
      ('supply_order', 'supplier_id'), ('stock_item', 'supplier_id'), ('edition_run', 'printer_id'),
      ('lab_link', 'to_contact_id'), ('private_link', 'contact_id')   -- oeuvre_place_unlinked is a view over Oeuvres
    ) as t(tbl, col)
  loop
    execute format('drop trigger if exists %I on public.%I', 'business_touch_' || lower(r.col), r.tbl);
    execute format(
      'create trigger %I before insert or update of %I on public.%I for each row
         execute function public.contact_business_touch(%L)',
      'business_touch_' || lower(r.col), r.col, r.tbl, r.col);
  end loop;
end;
$biz$;

-- ── 6. Inline columns of a private card go to their homes ────────────────────────────────────────────────────────
create or replace function public.contact_private_move()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cid integer := new."ContactID";
  v text;
  digits text;
  pid bigint;
  m bigint;
  rest text;
  ce record;
  cp record;
begin
  if pg_trigger_depth() > 2 then
    return null;
  end if;

  if not coalesce(new.is_private, false) then
    -- Turned ordinary: refill the inline mirror from the child rows where it is empty (readers of ordinary cards).
    if tg_op = 'UPDATE' and coalesce(old.is_private, false) then
      select e.email into v from public.contact_emails e where e.contact_id = cid order by e.is_primary desc, e.id limit 1;
      select p.country_code, p.phone into ce from public.contact_phones p where p.contact_id = cid order by p.is_primary desc, p.id limit 1;
      select pl.address, pl.postcode, pl.town, pl.country into cp
        from public.contact_place k join public.place pl on pl.id = k.place_id
       where k.contact_id = cid order by k.is_primary desc, k.position nulls last, k.id limit 1;
      update public."Contact" c set
        "Email"          = coalesce(nullif(c."Email", ''), v),
        "IndicatifPays1" = coalesce(nullif(c."IndicatifPays1", ''), ce.country_code),
        "Téléphone1"     = coalesce(nullif(c."Téléphone1", ''), ce.phone),
        "Adresse"        = coalesce(nullif(c."Adresse", ''), cp.address),
        "CodePostal"     = coalesce(nullif(c."CodePostal", ''), cp.postcode),
        "Ville"          = coalesce(nullif(c."Ville", ''), cp.town),
        "Pays"           = coalesce(nullif(c."Pays", ''), cp.country)
       where c."ContactID" = cid;
    end if;
    return null;
  end if;

  -- E-mail
  v := nullif(trim(new."Email"), '');
  if v is not null and not exists (select 1 from public.contact_emails e where e.contact_id = cid and lower(trim(e.email)) = lower(v)) then
    insert into public.contact_emails (contact_id, email, is_primary)
    values (cid, v, not exists (select 1 from public.contact_emails e where e.contact_id = cid));
  end if;

  -- Phones (same digits = same phone)
  for v, rest in select x.ph, x.cc from (values (new."Téléphone1", new."IndicatifPays1"), (new."Téléphone2", new."IndicatifPays2")) as x(ph, cc) loop
    v := nullif(trim(v), '');
    if v is not null then
      digits := regexp_replace(coalesce(rest, '') || v, '[^0-9]', '', 'g');
      if not exists (
        select 1 from public.contact_phones p
         where p.contact_id = cid
           and (regexp_replace(coalesce(p.country_code, '') || p.phone, '[^0-9]', '', 'g') = digits
                or regexp_replace(p.phone, '[^0-9]', '', 'g') = regexp_replace(v, '[^0-9]', '', 'g'))
      ) then
        insert into public.contact_phones (contact_id, country_code, phone, is_primary)
        values (cid, nullif(trim(rest), ''), v, not exists (select 1 from public.contact_phones p where p.contact_id = cid));
      end if;
    end if;
  end loop;

  -- Website and socials
  v := nullif(trim(new."Website"), '');
  if v is not null and not exists (select 1 from public.contact_websites w where w.contact_id = cid and lower(w.url) = lower(v)) then
    insert into public.contact_websites (contact_id, url) values (cid, v);
  end if;
  for v, rest in select x.h, x.p from (values (new."Instagram", 'Instagram'), (new."Facebook", 'Facebook'),
                                             (new."LinkedIn", 'LinkedIn'), (new."Twitter", 'X')) as x(h, p) loop
    v := nullif(trim(v), '');
    if v is not null and not exists (
      select 1 from public.contact_socials s where s.contact_id = cid and s.platform = rest and lower(s.handle) = lower(v)
    ) then
      insert into public.contact_socials (contact_id, platform, handle) values (cid, rest, v);
    end if;
  end loop;

  -- Address: kept as a place when the card has none yet (an existing link is the card's address).
  if coalesce(nullif(trim(new."Adresse"), ''), nullif(trim(new."CodePostal"), ''), nullif(trim(new."Ville"), ''), nullif(trim(new."Pays"), '')) is not null
     and not exists (select 1 from public.contact_place k where k.contact_id = cid) then
    insert into public.place (name, kind, address, postcode, town, country)
    values (coalesce(nullif(trim(new."Ville"), ''), nullif(trim(new."Adresse"), ''), nullif(trim(new."Pays"), ''), 'Adresse'),
            'address', nullif(trim(new."Adresse"), ''), nullif(trim(new."CodePostal"), ''),
            nullif(trim(new."Ville"), ''), nullif(trim(new."Pays"), ''))
    returning id into pid;
    insert into public.contact_place (contact_id, place_id, role, is_primary) values (cid, pid, 'home', true);
  end if;

  -- Notes: a private Journal line about the person (4 000 characters per line).
  rest := nullif(trim(new."Notes"), '');
  while rest is not null and length(rest) > 0 loop
    insert into public.moment (happened_on, precision, kind, summary, is_private, source)
    values (current_date, 'day', 'other', left(rest, 4000), true, 'contact_notes')
    returning id into m;
    insert into public.moment_person (moment_id, contact_id, role) values (m, cid, null);
    rest := nullif(substr(rest, 4001), '');
  end loop;

  -- Born / died: the team sees name and role only — the dates go to Pem's private line (as text; not put back inline
  -- if the card turns ordinary).
  if new.born_on is not null or new.died_on is not null then
    insert into public.moment (happened_on, precision, kind, summary, is_private, source)
    values (current_date, 'day', 'other',
            concat_ws(' · ',
              case when new.born_on is not null then 'Naissance : ' || case when new.born_circa then 'vers ' else '' end
                   || new.born_on::text || coalesce(' (' || new.born_precision || ')', '') end,
              case when new.died_on is not null then 'Décès : ' || case when new.died_circa then 'vers ' else '' end
                   || new.died_on::text || coalesce(' (' || new.died_precision || ')', '') end),
            true, 'contact_dates')
    returning id into m;
    insert into public.moment_person (moment_id, contact_id, role) values (m, cid, null);
  end if;

  -- Empty the inline mirror; the meaning search forgets the old text until it re-reads the card.
  if coalesce(new."Email", new."IndicatifPays1", new."Téléphone1", new."IndicatifPays2", new."Téléphone2", new."Adresse",
              new."CodePostal", new."Ville", new."Pays", new."Notes", new."Website", new."Instagram", new."Facebook",
              new."LinkedIn", new."Twitter", new.born_on::text, new.died_on::text) is not null then
    update public."Contact" set
      "Email" = null, "IndicatifPays1" = null, "Téléphone1" = null, "IndicatifPays2" = null, "Téléphone2" = null,
      "Adresse" = null, "CodePostal" = null, "Ville" = null, "Pays" = null, "Notes" = null,
      "Website" = null, "Instagram" = null, "Facebook" = null, "LinkedIn" = null, "Twitter" = null,
      born_on = null, born_precision = null, born_circa = false, died_on = null, died_precision = null, died_circa = false
     where "ContactID" = cid;
    update public.nodes set embedding = null, embedding_status = 'pending', embedding_dirty_at = now()
     where node_type = 'contact' and source_pk = cid::text;
  end if;
  return null;
end;
$$;
revoke all on function public.contact_private_move() from public, anon, authenticated;

drop trigger if exists contact_private_move on public."Contact";
create trigger contact_private_move
  after insert or update on public."Contact"
  for each row execute function public.contact_private_move();

-- ── 7. The cards that are private today: move their inline values now ────────────────────────────────────────────
-- (an update of a column to itself fires the move; the guard lets the owner through)
update public."Contact" set "Nom" = "Nom" where coalesce(is_private, false);

commit;

-- ── Check (read only) ────────────────────────────────────────────────────────────────────────────────────────────
-- select count(*) filter (where is_private) as private, count(*) filter (where is_private and coalesce("Email","Téléphone1","Téléphone2","Adresse","CodePostal","Ville","Pays","Notes") is not null) as private_with_inline from public."Contact";
-- select tablename, policyname, qual from pg_policies where schemaname = 'public' and tablename in ('contact_emails','contact_phones','contact_place','place','system_log','document') order by 1, 2;
