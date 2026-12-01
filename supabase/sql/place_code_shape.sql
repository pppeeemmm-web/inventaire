-- LIVE 2026-11-28 (Pem « Yes, apply both », migration `place_code_shape`). QR labels for studio places (docs/archive/design/2026-11-28/QrLabels.md).
-- Proven on a throwaway Postgres with place_code_shape.test.sql before it went live.
--
-- What it does: a place code (printed large on the label, typed in the scanner's box) has one shape —
-- capital letters and digits in dash-separated parts, starting with a letter, at most 16 characters:
-- « M », « M-2 », « M-2-4 », « TOO-A-3 ». It never is digits alone, so « 1234 » typed in the scanner is
-- always a work number and « /atelier/p/1234 » always a place id. Unique among live places already
-- (place_code_live_uq, phase A). Live today: 47 places, 0 codes — nothing to fix before adding it.
-- Readers: none in the database (no function reads place.code); the app (equipment-actions studioTree,
-- the place page, the label sheet, the archive export) reads it as text.

alter table public.place
  add constraint place_code_shape
  check (code is null or (code ~ '^[A-Z][A-Z0-9]*(-[A-Z0-9]+)*$' and length(code) <= 16));

comment on constraint place_code_shape on public.place is
  'Label code: capitals and digits in dash-separated parts, starts with a letter, ≤ 16 chars (QrLabels.md).';
