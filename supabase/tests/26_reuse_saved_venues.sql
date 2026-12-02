\set QUIET on
SET client_min_messages TO notice;

-- Same post, reuse of saved venues, and venue accounts (20261203120000, 20261203130000, 20261203140000).

BEGIN;
SELECT rep('R1 /reel/ and /p/ are one post',
  public.venue_link_key('https://www.instagram.com/reel/DVdHLxKEjAP/')
    = public.venue_link_key('https://instagram.com/p/DVdHLxKEjAP?igsh=abc'));
SELECT rep('R2 /reels/, /tv/ and /name/reel/ too',
  public.venue_link_key('https://www.instagram.com/reels/Ab1/') = 'instagram.com/p/Ab1'
  AND public.venue_link_key('https://www.instagram.com/tv/Ab1') = 'instagram.com/p/Ab1'
  AND public.venue_link_key('https://www.instagram.com/some.creator/reel/Ab1/') = 'instagram.com/p/Ab1');
SELECT rep('R3 the post code keeps its case',
  public.venue_link_key('https://www.instagram.com/p/Ab1/') <> public.venue_link_key('https://www.instagram.com/p/ab1/'));
SELECT rep('R4 other links are unchanged',
  public.venue_link_key('https://www.tiktok.com/@eats/video/222?x=1') = 'tiktok.com/@eats/video/222'
  AND public.venue_link_key('https://www.instagram.com/appizzabar/') = 'instagram.com/appizzabar');

-- Person a saves Appizza (Google-confirmed) from a reel; c has an older unlinked save of it.
DO $$
DECLARE
  a uuid := '26000000-0000-4000-8000-0000000000a1';
  c uuid := '26000000-0000-4000-8000-0000000000c1';
  place jsonb := '{"google_place_id":"ChIJ26appizza0001","name":"Appizza","address":"191-195 Oxford St, Darlinghurst NSW 2010","suburb":"Darlinghurst","lat":-33.879,"lon":151.218,"category":"food"}';
  first_save public.saved_venues;
BEGIN
  first_save := public.save_verified_venue(a, place, '{"link":"https://www.instagram.com/reel/DVdHLxKEjAP/"}');
  PERFORM set_config('test.venue', first_save.venue_id::text, true);
  PERFORM set_config('test.a_save', first_save.id::text, true);
  INSERT INTO saved_venues (user_id, name, address, type, personal_note)
    VALUES (a::text, 'Secret spot', '1 Hidden Lane, Sydney NSW 2000', 'food', 'a''s private note');
  INSERT INTO saved_venues (user_id, name, address, type)
    VALUES (c::text, 'appizza', '191-195 OXFORD ST, DARLINGHURST NSW 2010', 'food');
  -- An unconfirmed venue saved from another post is never offered.
  INSERT INTO saved_venues (user_id, name, address, type, link)
    VALUES (a::text, 'Pop-up', '2 Unknown Rd, Sydney NSW 2000', 'food', 'https://www.instagram.com/p/Unverified1/');
END $$;

-- Person b, signed in.
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '26000000-0000-4000-8000-0000000000b1', true);
DO $$
DECLARE
  found jsonb := public.known_venues_for_link('https://www.instagram.com/p/DVdHLxKEjAP/');
  venue uuid := current_setting('test.venue')::uuid;
  saved public.saved_venues;
  again public.saved_venues;
  ok boolean;
BEGIN
  PERFORM rep('R5 a post someone saved finds its venue',
    jsonb_array_length(found->'venues') = 1 AND (found->'venues'->0->>'id')::uuid = venue
    AND jsonb_array_length(found->'mine') = 0);
  PERFORM rep('R6 only public venue details come back',
    NOT (found::text ILIKE '%26000000-0000-4000-8000-0000000000a1%')
    AND NOT (found::text ILIKE '%private note%')
    AND (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(found->'venues'->0) k)
      = ARRAY['address','category','id','lat','lon','name','suburb']);
  PERFORM rep('R7 an unconfirmed venue is never offered',
    jsonb_array_length(public.known_venues_for_link('https://www.instagram.com/p/Unverified1/')->'venues') = 0);
  PERFORM rep('R8 a new post finds nothing',
    jsonb_array_length(public.known_venues_for_link('https://www.instagram.com/p/NeverSeen/')->'venues') = 0);

  saved := public.save_known_venue(venue, 'https://www.instagram.com/p/DVdHLxKEjAP/', NULL);
  PERFORM rep('R9 b gets their own save on the shared venue',
    saved.user_id = '26000000-0000-4000-8000-0000000000b1' AND saved.venue_id = venue
    AND saved.name = 'Appizza' AND saved.type = 'food' AND saved.lat IS NOT NULL);
  PERFORM rep('R10 b sees only their own saves',
    (SELECT count(*) FROM saved_venues) = 1);
  again := public.save_known_venue(venue, 'https://www.instagram.com/reel/Other2/', NULL);
  PERFORM rep('R11 saving it again adds the link, not a save',
    again.id = saved.id AND (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = saved.id) = 2);
  found := public.known_venues_for_link('https://www.instagram.com/reel/DVdHLxKEjAP');
  PERFORM rep('R12 b''s own save shows as theirs',
    jsonb_array_length(found->'mine') = 1 AND (found->'mine'->0->>'id')::uuid = saved.id);

  BEGIN
    PERFORM public.save_known_venue(gen_random_uuid(), 'https://www.instagram.com/p/X1/', NULL);
    ok := false;
  EXCEPTION WHEN OTHERS THEN ok := true; END;
  PERFORM rep('R13 an unknown venue cannot be saved this way', ok);

  -- Venue accounts.
  PERFORM rep('R14 a creator account is not remembered',
    public.remember_venue_handles(saved.id, ARRAY['@sydneyfoodie', 'appizz', '@AppizzaBar', 'the.appizza', 'bad handle!']) = 2);
  PERFORM rep('R15 a tagged venue account finds the venue',
    (public.venues_for_handles(ARRAY['@sydneyfoodie', '@appizzabar'])->0->>'id')::uuid = venue
    AND jsonb_array_length(public.venues_for_handles(ARRAY['@sydneyfoodie', '@appizzabar'])) = 1);
  PERFORM rep('R16 someone else''s save cannot add accounts',
    public.remember_venue_handles(current_setting('test.a_save')::uuid, ARRAY['appizzaofficial']) = 0);
  -- Refused, or (if another test granted the table) row security shows nothing.
  BEGIN
    ok := (SELECT count(*) FROM venue_handles) = 0;
  EXCEPTION WHEN insufficient_privilege THEN ok := true; END;
  PERFORM rep('R17 the account table is not readable directly', ok);
END $$;

-- A second "Appizza" place sharing the account (a chain): the account no longer picks one.
RESET ROLE;
DO $$
DECLARE
  second_save public.saved_venues := public.save_verified_venue('26000000-0000-4000-8000-0000000000d1',
    '{"google_place_id":"ChIJ26appizza0002","name":"Appizza","address":"1 King St, Newtown NSW 2042","suburb":"Newtown","lat":-33.89,"lon":151.18,"category":"food"}',
    '{"link":"https://www.instagram.com/p/Branch2/"}');
BEGIN
  PERFORM set_config('test.d_save', second_save.id::text, true);
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '26000000-0000-4000-8000-0000000000d1', true);
SELECT rep('R18 a chain account is remembered per branch',
  public.remember_venue_handles(current_setting('test.d_save')::uuid, ARRAY['appizzabar']) = 1);
SELECT rep('R19 an account shared by branches finds nothing',
  jsonb_array_length(public.venues_for_handles(ARRAY['appizzabar'])) = 0
  AND jsonb_array_length(public.venues_for_handles(ARRAY['the.appizza'])) = 1);

-- c already had an unlinked save with the same name and address: it is linked, not repeated.
SELECT set_config('request.jwt.claim.sub', '26000000-0000-4000-8000-0000000000c1', true);
-- Save first, check after: one statement cannot see its own function's changes.
SELECT set_config('test.c_name',
  (public.save_known_venue(current_setting('test.venue')::uuid, 'https://www.instagram.com/p/DVdHLxKEjAP/', NULL)).name, true);
SELECT rep('R20 an unlinked save of the venue is linked, not repeated',
  current_setting('test.c_name') = 'appizza'
  AND (SELECT count(*) FROM saved_venues) = 1
  AND (SELECT venue_id FROM saved_venues) = current_setting('test.venue')::uuid);

RESET ROLE;
SELECT rep('R21 signed-out visitors cannot look up or save',
  NOT has_function_privilege('anon', 'public.known_venues_for_link(text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.save_known_venue(uuid, text, text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.venues_for_handles(text[])', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'public.remember_venue_handles(uuid, text[])', 'EXECUTE'));
ROLLBACK;

-- Existing links are worked out again, and the same post twice in one save keeps the oldest.
BEGIN;
DO $$
DECLARE
  s uuid;
BEGIN
  INSERT INTO saved_venues (user_id, name, address, type, link)
    VALUES ('26000000-0000-4000-8000-0000000000e1', 'Metro Brew''In', 'Shop 4/76A Edinburgh Rd, Marrickville NSW 2204', 'food',
            'https://www.instagram.com/reel/DgcBJkDP4Ba/')
    RETURNING id INTO s;
  PERFORM set_config('test.e_save', s::text, true);
END $$;
-- Simulate rows written before the new rule: the old key, and the same post as /p/.
ALTER TABLE saved_venue_links DISABLE TRIGGER saved_venue_links_guard;
DROP INDEX saved_venue_links_one_per_post;
INSERT INTO saved_venue_links (saved_venue_id, user_id, link, created_at)
  VALUES (current_setting('test.e_save')::uuid, '26000000-0000-4000-8000-0000000000e1',
          'https://www.instagram.com/p/DgcBJkDP4Ba/', now() + interval '1 minute');
ALTER TABLE saved_venue_links ENABLE TRIGGER saved_venue_links_guard;
\i /tmp/mig/20261203120000_same_post_links.sql
CREATE UNIQUE INDEX saved_venue_links_one_per_post ON saved_venue_links (saved_venue_id, link_key);
SELECT rep('R22 the same post twice keeps the oldest link',
  (SELECT count(*) FROM saved_venue_links WHERE saved_venue_id = current_setting('test.e_save')::uuid) = 1
  AND (SELECT link FROM saved_venue_links WHERE saved_venue_id = current_setting('test.e_save')::uuid)
    = 'https://www.instagram.com/reel/DgcBJkDP4Ba/'
  AND (SELECT link_key FROM saved_venue_links WHERE saved_venue_id = current_setting('test.e_save')::uuid)
    = 'instagram.com/p/DgcBJkDP4Ba');
ROLLBACK;
