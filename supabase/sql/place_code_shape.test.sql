-- Test for place_code_shape.sql — throwaway Postgres only, NEVER live:
--   createdb qr_test; psql -d qr_test -v ON_ERROR_STOP=1 -f place_code_shape.test.sql   (from supabase/sql/)
drop table if exists public.place cascade;
create table public.place (id bigint generated always as identity primary key, kind text not null, name text not null,
  parent_id bigint references public.place(id), code text, archived_at timestamptz);
create unique index place_code_live_uq on public.place (lower(code)) where code is not null and archived_at is null;
insert into public.place (kind, name) values ('studio', 'Marseille'), ('studio', 'Tooreeney'), ('address', 'Rue X');

\i place_code_shape.sql

do $$
declare bad text;
begin
  -- Accepted shapes.
  update public.place set code = 'M' where id = 1;
  insert into public.place (kind, name, parent_id, code) values ('zone', 'Coin broyage', 1, 'M-1');
  insert into public.place (kind, name, parent_id, code) values ('furniture', 'Étagère A', 4, 'M-1-3');
  update public.place set code = 'TOO' where id = 2;
  insert into public.place (kind, name, parent_id, code) values ('container', 'Boîte', 2, 'TOO-A-12');
  update public.place set code = null where id = 3;   -- no code stays allowed (addresses, motifs)

  -- Refused shapes: digits alone, lower case, spaces, empty, leading / trailing / double dash, too long.
  foreach bad in array array['1234', '12-3', 'm-1', 'M 1', '', '-M', 'M-', 'M--1', 'M_1', 'ABCDEFGHIJKLMNOPQ'] loop
    begin
      update public.place set code = bad where id = 3;
      raise exception 'accepted bad code %', quote_literal(bad);
    exception when check_violation then null;
    end;
  end loop;

  -- Unique among live places still holds (case-insensitive index from phase A).
  begin
    insert into public.place (kind, name, parent_id, code) values ('furniture', 'Doublon', 4, 'M-1-3');
    raise exception 'accepted duplicate live code';
  exception when unique_violation then null;
  end;
  -- An archived place frees its code.
  update public.place set archived_at = now() where code = 'M-1-3';
  insert into public.place (kind, name, parent_id, code) values ('furniture', 'Étagère A bis', 4, 'M-1-3');

  raise notice 'place_code_shape.test.sql: all checks passed';
end $$;
