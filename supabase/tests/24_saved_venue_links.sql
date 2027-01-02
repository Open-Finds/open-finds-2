\set QUIET on
SET client_min_messages TO notice;

-- Saved venue links and same-address branches (20261129120000).

BEGIN;
DO $$
DECLARE
  a uuid := '24000000-0000-4000-8000-0000000000a1';
  b uuid := '24000000-0000-4000-8000-0000000000b1';
  place jsonb := '{"google_place_id":"ChIJ24bankstown01","name":"McDonald''s","address":"Shop 5, 1 North Terrace, Bankstown NSW 2200","suburb":"Bankstown","lat":-33.917,"lon":151.034,"category":"food"}';
  first_save public.saved_venues;
  again public.saved_venues;
  branch public.saved_venues;
  other public.saved_venues;
  ok boolean;
BEGIN
  first_save := public.save_verified_venue(a, place, '{"link":"https://www.instagram.com/reel/AbC1/"}');
  PERFORM rep('L1 a new save records its link',
    (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = first_save.id) = 1);

  again := public.save_verified_venue(a, place, '{"link":"https://www.tiktok.com/@eats/video/222"}');
  PERFORM rep('L2 a second reel adds a link to the same save',
    again.id = first_save.id AND (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = first_save.id) = 2
    AND (SELECT count(*) FROM saved_venues WHERE user_id = a::text) = 1);

  again := public.save_verified_venue(a, place, '{"link":"https://instagram.com/reel/AbC1?igsh=tracking"}');
  PERFORM rep('L3 the same reel with tracking text is stored once',
    (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = first_save.id) = 2);
  PERFORM rep('L4 Instagram codes keep their case',
    public.venue_link_key('https://www.instagram.com/reel/AbC1/') <> public.venue_link_key('https://www.instagram.com/reel/abc1/'));

  other := public.save_verified_venue(b, place, '{"link":"https://www.instagram.com/reel/Zzz9/"}');
  PERFORM rep('L5 another person keeps their own link on their own save',
    other.id <> first_save.id
    AND (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = other.id AND user_id = b::text) = 1
    AND (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = first_save.id) = 2);

  -- A second outlet with the same name and address text: another Google place, so another save.
  branch := public.save_verified_venue(a, place || '{"google_place_id":"ChIJ24bankstown02","lat":-33.918}',
    '{"link":"https://www.instagram.com/reel/Br2/"}');
  PERFORM rep('L6 two same-address branches are two saves',
    branch.id <> first_save.id AND branch.venue_id <> first_save.venue_id
    AND (SELECT count(*) FROM saved_venues WHERE user_id = a::text) = 2);
  PERFORM rep('L7 each branch keeps its own links',
    (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = branch.id) = 1
    AND (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = first_save.id) = 2);

  again := public.save_verified_venue(a, place, '{}');
  PERFORM rep('L8 saving the first branch again still finds the first branch', again.id = first_save.id);

  -- A save without a shared venue cannot repeat a linked save's name and address.
  BEGIN
    INSERT INTO saved_venues (user_id, name, address, type)
      VALUES (a::text, 'mcdonald''s', 'shop 5, 1 north terrace, bankstown nsw 2200', 'food');
    ok := false;
  EXCEPTION WHEN unique_violation THEN ok := true; END;
  PERFORM rep('L9 an unlinked copy of a linked save is refused', ok);

  -- At most 20 links per save; extra ones are skipped, not an error.
  FOR i IN 1..25 LOOP
    PERFORM public.record_saved_venue_link(other.id, 'https://example.com/post/' || i);
  END LOOP;
  PERFORM rep('L10 a save keeps at most 20 links',
    (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = other.id) = 20);

  PERFORM public.record_saved_venue_link(branch.id, 'javascript:alert(1)');
  PERFORM rep('L11 only web links are kept',
    (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = branch.id) = 1);

  PERFORM set_config('test.other_save', other.id::text, true);
  PERFORM set_config('test.first_save', first_save.id::text, true);
END $$;

-- The app, signed in as person a.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '24000000-0000-4000-8000-0000000000a1', true);
DO $$
DECLARE
  ok boolean;
  n int;
  manual_id uuid;
  shared public.saved_venues;
  first_id uuid := current_setting('test.first_save')::uuid;
BEGIN
  PERFORM rep('L12 a person sees only their own links',
    (SELECT count(*) FROM saved_venue_links) = 3
    AND NOT EXISTS (SELECT 1 FROM saved_venue_links WHERE user_id <> '24000000-0000-4000-8000-0000000000a1'));

  BEGIN
    INSERT INTO saved_venue_links (saved_venue_id, link)
      VALUES (current_setting('test.other_save')::uuid, 'https://www.instagram.com/reel/Hijack/');
    ok := false;
  EXCEPTION WHEN OTHERS THEN ok := true; END;
  PERFORM rep('L13 nobody can add a link to someone else''s save', ok);

  -- Outcome, not error: test 01 grants every table to the API roles, so check nothing changed.
  BEGIN
    UPDATE saved_venue_links SET link = 'https://evil.example/' WHERE saved_venue_id = first_id;
  EXCEPTION WHEN OTHERS THEN NULL; END;
  PERFORM rep('L14 links cannot be edited',
    NOT EXISTS (SELECT 1 FROM saved_venue_links WHERE link = 'https://evil.example/'));

  DELETE FROM saved_venue_links WHERE saved_venue_id = first_id AND link_key LIKE 'tiktok.com/%';
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM rep('L15 a person can remove their own link', n = 1);

  -- Manual saves record their link too, and still cannot repeat a name and address.
  INSERT INTO saved_venues (name, address, type, link)
    VALUES ('Kiddo Coffee', '7 Pitt St, Redfern NSW 2016', 'food', 'https://www.instagram.com/p/Kd1/')
    RETURNING id INTO manual_id;
  PERFORM rep('L16 a manual save records its link',
    (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = manual_id) = 1);
  BEGIN
    INSERT INTO saved_venues (name, address, type) VALUES (' kiddo coffee ', '7 PITT ST, REDFERN NSW 2016', 'food');
    ok := false;
  EXCEPTION WHEN unique_violation THEN ok := true; END;
  PERFORM rep('L17 manual duplicates are still refused', ok);

  -- An unconfirmed shared save of a venue already saved: the new link is added.
  shared := save_shared_venue('{"name":"Kiddo Coffee","address":"7 Pitt St, Redfern NSW 2016","type":"food","link":"https://www.tiktok.com/@kiddo/video/9"}');
  PERFORM rep('L18 an unconfirmed save of a saved venue adds its link',
    shared.id = manual_id AND (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = manual_id) = 2);

  -- It matches both same-address branches: no guess.
  SELECT count(*) INTO n FROM saved_venue_links;
  shared := save_shared_venue('{"name":"McDonald''s","address":"Shop 5, 1 North Terrace, Bankstown NSW 2200","type":"food","link":"https://www.instagram.com/reel/Which1/"}');
  PERFORM rep('L19 a link matching two branches is attached to neither',
    (SELECT count(*) FROM saved_venue_links) = n
    AND (SELECT count(*) FROM saved_venues WHERE name = 'McDonald''s') = 2);

  -- Changing a branch's address clears its shared venue; it then follows the name-and-address rule.
  BEGIN
    UPDATE saved_venues SET address = '7 Pitt St, Redfern NSW 2016', name = 'Kiddo Coffee' WHERE id = first_id;
    ok := false;
  EXCEPTION WHEN unique_violation THEN ok := true; END;
  PERFORM rep('L20 editing a branch into a manual duplicate is refused', ok);
END $$;

-- Signed out: nothing.
RESET ROLE;
SET LOCAL ROLE anon;
SELECT rep('L21 signed-out visitors see no links', NOT has_table_privilege('anon', 'saved_venue_links', 'SELECT'));
RESET ROLE;
SELECT rep('L22 signed-out visitors cannot add links',
  NOT has_function_privilege('anon', 'public.record_saved_venue_link(uuid, text)', 'EXECUTE'));
ROLLBACK;
