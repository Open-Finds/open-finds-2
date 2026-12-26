\set QUIET on
SET client_min_messages TO notice;

-- "Is this address correct?" (20261202140000, 20261202150000): answers per place, who may answer,
-- and when it counts as confirmed (Yes leads No by 10).

BEGIN;
-- 01_write_policies grants every table to anon and authenticated; undo that here so this
-- table has the same grants as on Supabase (the migration's REVOKE ran before that grant).
REVOKE ALL ON public.address_checks FROM PUBLIC, anon, authenticated;
-- Owner (trusted code): people and venues. a1 saved the track; v01..v11 are other people; c1 joined an hour ago.
INSERT INTO auth.users (id, created_at)
  SELECT ('25000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, now() - interval '30 days'
  FROM generate_series(1, 11) n;
INSERT INTO auth.users (id, created_at) VALUES
  ('25000000-0000-4000-8000-0000000000a1', now() - interval '30 days'),
  ('25000000-0000-4000-8000-0000000000c1', now() - interval '1 hour');
INSERT INTO saved_venues (id, user_id, name, address, type) VALUES
  ('25000000-0000-4000-8000-00000000f001', '25000000-0000-4000-8000-0000000000a1', 'Wildflower track', 'Fitzroy Falls, New South Wales', 'outdoors'),
  ('25000000-0000-4000-8000-00000000f002', '25000000-0000-4000-8000-000000000011', 'WILDFLOWER  track ', 'fitzroy falls, new south wales', 'outdoors');
INSERT INTO saved_venues (id, user_id, name, address, type, lat, lon) VALUES
  ('25000000-0000-4000-8000-00000000f003', '25000000-0000-4000-8000-0000000000a1', 'Visitor Centre', '1301 Nowra Rd, Fitzroy Falls NSW 2577', 'outdoors', -34.64, 150.48);

CREATE FUNCTION pg_temp.answer_as(who text, venue text, yes boolean) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', who, true);
  SET LOCAL ROLE authenticated;
  PERFORM answer_address_check(venue::uuid, yes);
  RESET ROLE;
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN
  RESET ROLE;
  RETURN SQLERRM;
END $$;

DO $$
DECLARE
  track text := '25000000-0000-4000-8000-00000000f001';
  copy text := '25000000-0000-4000-8000-00000000f002';
  r record;
BEGIN
  PERFORM rep('A1 the saver can confirm their own',
    pg_temp.answer_as('25000000-0000-4000-8000-0000000000a1', track, true) = 'ok');
  PERFORM rep('A2 a day-old account cannot answer',
    pg_temp.answer_as('25000000-0000-4000-8000-0000000000c1', track, true) = 'account_too_new');
  PERFORM rep('A3 a Google-confirmed venue takes no answers',
    pg_temp.answer_as('25000000-0000-4000-8000-000000000001', '25000000-0000-4000-8000-00000000f003', true) = 'already_confirmed');

  -- The saver plus eight others, one answering twice, and one on another person's copy of the same place.
  FOR n IN 1..7 LOOP
    PERFORM pg_temp.answer_as('25000000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'), track, true);
  END LOOP;
  PERFORM pg_temp.answer_as('25000000-0000-4000-8000-000000000001', track, true);
  PERFORM pg_temp.answer_as('25000000-0000-4000-8000-000000000008', copy, true);
  SELECT * INTO r FROM get_address_check(track::uuid);
  PERFORM rep('A4 nine yes is not enough', NOT r.confirmed);

  PERFORM pg_temp.answer_as('25000000-0000-4000-8000-000000000009', track, true);
  SELECT * INTO r FROM get_address_check(copy::uuid);
  PERFORM rep('A5 ten yes confirms it, on every copy', r.confirmed);

  PERFORM pg_temp.answer_as('25000000-0000-4000-8000-000000000010', track, false);
  SELECT * INTO r FROM get_address_check(track::uuid);
  PERFORM rep('A6 a no brings the warning back', NOT r.confirmed);

  PERFORM pg_temp.answer_as('25000000-0000-4000-8000-000000000010', track, true);
  PERFORM set_config('request.jwt.claim.sub', '25000000-0000-4000-8000-000000000010', true);
  SELECT * INTO r FROM get_address_check(track::uuid);
  PERFORM rep('A7 changing an answer replaces it', r.confirmed AND r.my_answer);

  UPDATE saved_venues SET address = '1 New Rd, Fitzroy Falls NSW 2577' WHERE id = track::uuid;
  SELECT * INTO r FROM get_address_check(track::uuid);
  PERFORM rep('A8 a new address starts a new count', NOT r.confirmed AND r.my_answer IS NULL);
END $$;

-- Signed out: can read whether it is confirmed, cannot answer or read the table.
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
DO $$
DECLARE ok boolean;
BEGIN
  PERFORM rep('A9 anyone with the link can read it',
    (SELECT count(*) FROM get_address_check('25000000-0000-4000-8000-00000000f002')) = 1);
  BEGIN
    PERFORM answer_address_check('25000000-0000-4000-8000-00000000f002', true);
    ok := false;
  EXCEPTION WHEN insufficient_privilege THEN ok := true; END;
  PERFORM rep('A10 signed out cannot answer', ok);
  BEGIN
    PERFORM count(*) FROM address_checks;
    ok := false;
  EXCEPTION WHEN insufficient_privilege THEN ok := true; END;
  PERFORM rep('A11 signed out cannot read answers', ok);
END $$;

-- Signed in: still no direct access to who answered what.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '25000000-0000-4000-8000-000000000001', true);
DO $$
DECLARE ok boolean;
BEGIN
  BEGIN
    PERFORM count(*) FROM address_checks;
    ok := false;
  EXCEPTION WHEN insufficient_privilege THEN ok := true; END;
  PERFORM rep('A12 nobody reads answers directly', ok);
  BEGIN
    INSERT INTO address_checks (place_key, user_id, correct) VALUES ('x|y', '25000000-0000-4000-8000-000000000001', true);
    ok := false;
  EXCEPTION WHEN insufficient_privilege THEN ok := true; END;
  PERFORM rep('A13 nobody writes answers directly', ok);
  BEGIN
    PERFORM * FROM address_check_totals('x|y', '25000000-0000-4000-8000-0000000000a1');
    ok := false;
  EXCEPTION WHEN insufficient_privilege THEN ok := true; END;
  PERFORM rep('A14 totals helper is not callable', ok);
END $$;
ROLLBACK;
