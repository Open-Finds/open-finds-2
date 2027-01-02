\set QUIET on
SET client_min_messages TO notice;

-- Discover's places (20270114120000): friends by name, everyone else only a number, nothing hidden or personal.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
 ('62620000-0000-4000-8000-000000000001', 'me62@x.com'), ('62620000-0000-4000-8000-000000000002', 'friend62@x.com'),
 ('62620000-0000-4000-8000-000000000003', 'private62@x.com'), ('62620000-0000-4000-8000-000000000004', 'stranger62@x.com')
ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) VALUES
 ('62620000-0000-4000-8000-000000000001', 'Me'), ('62620000-0000-4000-8000-000000000002', 'Nelly'),
 ('62620000-0000-4000-8000-000000000003', 'Private Pat'), ('62620000-0000-4000-8000-000000000004', 'Stranger Sam')
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES
 ('62620000-0000-4000-8000-000000000002', '62620000-0000-4000-8000-000000000001', 'accepted'),
 ('62620000-0000-4000-8000-000000000003', '62620000-0000-4000-8000-000000000001', 'accepted');
INSERT INTO activity_sharing (user_id, sharing) VALUES
 ('62620000-0000-4000-8000-000000000002', true), ('62620000-0000-4000-8000-000000000003', false);
INSERT INTO venues (id, google_place_id, name, address, lat, lon, category, verification, verified_at) VALUES
 ('62620000-0000-4000-8000-0000000000a1', 'place62-matcha-1', 'Green Room', '1 Test St, Newtown', 10.001, 20.0, 'cafe', 'google_verified', now()),
 ('62620000-0000-4000-8000-0000000000a2', 'place62-pho-0002', 'Phở Corner', '2 Test St, Newtown', 10.010, 20.0, 'food', 'google_verified', now()),
 ('62620000-0000-4000-8000-0000000000a3', 'place62-phoenix3', 'Phoenix Bar', '3 Test St, Newtown', 10.020, 20.0, 'bar', 'google_verified', now()),
 ('62620000-0000-4000-8000-0000000000a4', 'place62-hidden-4', 'Hidden Spot', '4 Test St, Newtown', 10.001, 20.0, 'cafe', 'google_verified', now()),
 ('62620000-0000-4000-8000-0000000000a5', 'place62-mine-005', 'Already Mine', '5 Test St, Newtown', 10.001, 20.0, 'cafe', 'google_verified', now()),
 ('62620000-0000-4000-8000-0000000000a6', 'place62-far-0006', 'Far Cafe', '6 Test St, Elsewhere', 10.5, 20.0, 'cafe', 'google_verified', now());
INSERT INTO saved_venues (name, address, type, user_id, venue_id, lat, lon, tags, visited, activity_hidden, personal_note, link) VALUES
 ('Green Room', '1 Test St, Newtown', 'food', '62620000-0000-4000-8000-000000000004', '62620000-0000-4000-8000-0000000000a1', 10.001, 20, ARRAY['specialty:matcha', 'my ex works here'], false, false, 'secret', 'https://x.com/1'),
 ('Green Room', '1 Test St, Newtown', 'food', '62620000-0000-4000-8000-000000000003', '62620000-0000-4000-8000-0000000000a1', 10.001, 20, '{}', false, false, NULL, NULL),
 ('Pho Corner', '2 Test St, Newtown', 'food', '62620000-0000-4000-8000-000000000002', '62620000-0000-4000-8000-0000000000a2', 10.010, 20, '{}', true, false, NULL, NULL),
 ('Pho Corner', '2 Test St, Newtown', 'food', '62620000-0000-4000-8000-000000000004', '62620000-0000-4000-8000-0000000000a2', 10.010, 20, '{}', false, false, NULL, NULL),
 ('Phoenix Bar', '3 Test St, Newtown', 'bar', '62620000-0000-4000-8000-000000000004', '62620000-0000-4000-8000-0000000000a3', 10.020, 20, '{}', false, false, NULL, NULL),
 ('Hidden Spot', '4 Test St, Newtown', 'food', '62620000-0000-4000-8000-000000000002', '62620000-0000-4000-8000-0000000000a4', 10.001, 20, '{}', false, true, NULL, NULL),
 ('Already Mine', '5 Test St, Newtown', 'food', '62620000-0000-4000-8000-000000000004', '62620000-0000-4000-8000-0000000000a5', 10.001, 20, '{}', false, false, NULL, NULL),
 ('Already Mine', '5 Test St, Newtown', 'food', '62620000-0000-4000-8000-000000000001', '62620000-0000-4000-8000-0000000000a5', 10.001, 20, '{}', false, false, NULL, NULL),
 ('Far Cafe', '6 Test St, Elsewhere', 'food', '62620000-0000-4000-8000-000000000004', '62620000-0000-4000-8000-0000000000a6', 10.5, 20, '{}', false, false, NULL, NULL),
 ('Nelly''s Find', '7 Test St, Newtown', 'food', '62620000-0000-4000-8000-000000000002', NULL, 10.002, 20, ARRAY['category:dessert'], false, false, NULL, NULL),
 ('Sam''s House', '8 Test St, Newtown', 'food', '62620000-0000-4000-8000-000000000004', NULL, 10.002, 20, '{}', false, false, NULL, NULL);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '62620000-0000-4000-8000-000000000001', true);

SELECT rep('D1 friends'' and members'' places, not mine, not hidden, not a stranger''s unconfirmed one',
  (SELECT array_agg(name ORDER BY name) FROM discover_places(10, 20)) = ARRAY['Far Cafe', 'Green Room', 'Nelly''s Find', 'Phoenix Bar', 'Phở Corner']);
SELECT rep('D2 a sharing friend is named, with where they went; everyone else is a number',
  (SELECT friends->0->>'name' = 'Nelly' AND (friends->0->>'visited')::boolean AND jsonb_array_length(friends) = 1 AND savers = 2 FROM discover_places(10, 20) WHERE name = 'Phở Corner'));
SELECT rep('D3 a friend who keeps saves private is never named',
  (SELECT friends = '[]'::jsonb AND savers = 2 FROM discover_places(10, 20) WHERE name = 'Green Room'));
SELECT rep('D4 free-typed tags, notes and links never come back',
  (SELECT count(*) FROM discover_places(10, 20, NULL, NULL, NULL, false, true) d WHERE d::text ~ '(ex works|secret|x\.com)') = 0);
SELECT rep('D5 matcha finds the tag', (SELECT array_agg(name) FROM discover_places(10, 20, NULL, ARRAY['specialty:matcha'], 'matcha')) = ARRAY['Green Room']);
SELECT rep('D6 pho finds Phở in a name with no tag, and not Phoenix', (SELECT array_agg(name) FROM discover_places(10, 20, NULL, ARRAY['specialty:pho'], 'pho')) = ARRAY['Phở Corner']);
SELECT rep('D7 words alone match the start of a word in the name', (SELECT array_agg(name ORDER BY name) FROM discover_places(10, 20, NULL, NULL, 'phoe')) = ARRAY['Phoenix Bar']);
SELECT rep('D8 a percent sign is only a character', (SELECT count(*) FROM discover_places(10, 20, NULL, NULL, 'gr%n')) = 0);
SELECT rep('D9 categories', (SELECT array_agg(name ORDER BY name) FROM discover_places(10, 20, ARRAY['bar', 'dessert'])) = ARRAY['Nelly''s Find', 'Phoenix Bar']);
SELECT rep('D10 only friends', (SELECT array_agg(name ORDER BY name) FROM discover_places(10, 20, NULL, NULL, NULL, true)) = ARRAY['Nelly''s Find', 'Phở Corner']);
SELECT rep('D11 distance', (SELECT count(*) FROM discover_places(10, 20, NULL, NULL, NULL, false, false, 5) WHERE name = 'Far Cafe') = 0);
SELECT rep('D12 mine too, when asked, and marked', (SELECT is_mine FROM discover_places(10, 20, NULL, NULL, NULL, false, true) WHERE name = 'Already Mine'));
SELECT rep('D13 pages do not overlap and the total stays',
  (SELECT count(DISTINCT key) = 5 AND min(total) = 5 AND max(total) = 5 FROM (SELECT * FROM discover_places(10, 20, p_skip => 0, p_limit => 3) UNION ALL SELECT * FROM discover_places(10, 20, p_skip => 3, p_limit => 3)) x));
SELECT rep('D14 an unconfirmed friend''s place has no shared id', (SELECT place_id IS NULL FROM discover_places(10, 20) WHERE name = 'Nelly''s Find'));

SELECT set_config('request.jwt.claim.sub', '62620000-0000-4000-8000-000000000004', true);
SELECT rep('D15 someone with no friends sees no names', (SELECT count(*) FROM discover_places(10, 20, NULL, NULL, NULL, false, true) WHERE friends <> '[]'::jsonb) = 0);

RESET ROLE;
SET LOCAL ROLE anon;
DO $$
BEGIN
  PERFORM * FROM discover_places(10, 20);
  RAISE NOTICE 'FAIL  D16 signed out, it cannot be called';
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS  D16 signed out, it cannot be called';
END $$;
ROLLBACK;
