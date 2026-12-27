\set QUIET on
SET client_min_messages TO notice;

-- For you, likes and reviews (20270115120000): what someone likes comes first, nobody is named, and only the owner or an admin changes a review.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
 ('63630000-0000-4000-8000-000000000001', 'me63@x.com'), ('63630000-0000-4000-8000-000000000002', 'friend63@x.com'),
 ('63630000-0000-4000-8000-000000000003', 'stranger63@x.com'), ('63630000-0000-4000-8000-000000000004', 'admin63@x.com') ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) VALUES
 ('63630000-0000-4000-8000-000000000001', 'Me Myself'), ('63630000-0000-4000-8000-000000000002', 'Nelly Friend'),
 ('63630000-0000-4000-8000-000000000003', 'Sam Stranger'), ('63630000-0000-4000-8000-000000000004', 'Ada Admin')
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
UPDATE profiles SET role = 'admin' WHERE id = '63630000-0000-4000-8000-000000000004';
UPDATE profiles SET dietary_preferences = ARRAY['vegetarian'] WHERE id = '63630000-0000-4000-8000-000000000001';
INSERT INTO friendships (requester_id, addressee_id, status) VALUES ('63630000-0000-4000-8000-000000000002', '63630000-0000-4000-8000-000000000001', 'accepted');
INSERT INTO activity_sharing (user_id, sharing) VALUES ('63630000-0000-4000-8000-000000000002', true);
INSERT INTO venues (id, google_place_id, name, address, lat, lon, category, verification, verified_at)
SELECT ('63630000-0000-4000-8000-0000000000' || x.id)::uuid, 'place63-test-' || x.id, x.name, x.id || ' Test St, Newtown', 10.001, 20.0, x.category, 'google_verified', now()
  FROM (VALUES ('a1', 'Tenjo', 'food'), ('a2', 'Plain Food', 'food'), ('a3', 'Steak Place', 'food'), ('a4', 'Green Steak', 'food'), ('a5', 'Bar None', 'bar'),
               ('b1', 'My Sushi', 'food'), ('b2', 'My Udon', 'food'), ('b3', 'My Izakaya', 'food'), ('c1', 'Halal Spot', 'food'), ('c2', 'Hidden One', 'food')) x(id, name, category);
INSERT INTO saved_venues (name, address, type, user_id, venue_id, lat, lon, tags, activity_hidden)
SELECT v.name, v.address, CASE v.category WHEN 'bar' THEN 'bar' ELSE 'food' END, x.who, v.id, v.lat, v.lon, x.tags, x.hidden
  FROM (VALUES ('Tenjo', '63630000-0000-4000-8000-000000000002', ARRAY['cuisine:japanese', 'my ex works here'], false),
               ('Plain Food', '63630000-0000-4000-8000-000000000003', ARRAY[]::text[], false), ('Steak Place', '63630000-0000-4000-8000-000000000003', ARRAY['specialty:steak'], false),
               ('Green Steak', '63630000-0000-4000-8000-000000000003', ARRAY['specialty:steak', 'Vegetarian options'], false), ('Bar None', '63630000-0000-4000-8000-000000000003', '{}', false),
               ('Halal Spot', '63630000-0000-4000-8000-000000000003', ARRAY['Halal', 'not vegan'], false), ('Hidden One', '63630000-0000-4000-8000-000000000002', '{}', true),
               ('My Sushi', '63630000-0000-4000-8000-000000000001', ARRAY['cuisine:japanese'], false), ('My Udon', '63630000-0000-4000-8000-000000000001', ARRAY['cuisine:japanese'], false),
               ('My Izakaya', '63630000-0000-4000-8000-000000000001', ARRAY['cuisine:japanese'], false)) x(name, who, tags, hidden)
  JOIN venues v ON v.name = x.name AND v.google_place_id LIKE 'place63-%';
-- A friend's own unconfirmed place, which could be their home.
INSERT INTO saved_venues (name, address, type, user_id, lat, lon, tags) VALUES ('Nelly Home', '9 Test St, Newtown', 'food', '63630000-0000-4000-8000-000000000002', 10.001, 20, '{}');

SELECT set_config('test.save', (SELECT id::text FROM saved_venues WHERE name = 'My Sushi'), true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '63630000-0000-4000-8000-000000000001', true);

SELECT rep('Y1 not mine, not hidden, nothing unconfirmed, and no steak for a vegetarian unless it is marked for them',
  (SELECT array_agg(name ORDER BY name) FROM for_you_places(10, 20)) = ARRAY['Bar None', 'Green Steak', 'Halal Spot', 'Plain Food', 'Tenjo']);
SELECT rep('Y2 someone who saves Japanese gets Japanese first, and is told why',
  (SELECT name = 'Tenjo' AND because = 'cuisine:japanese' FROM for_you_places(10, 20) LIMIT 1));
SELECT rep('Y3 no names, no free-typed tags, and one saver is not counted out loud',
  (SELECT bool_and(d::text !~ '(Nelly|Sam|6363000[0-9]-0000-4000-8000-00000000000[1-4]|ex works|not vegan)' AND savers = 0) FROM for_you_places(10, 20, p_mine => true) d));
SELECT rep('Y4 halal finds what is marked halal; "not vegan" is not vegan',
  (SELECT array_agg(name) FROM for_you_places(10, 20, p_diets => ARRAY['halal'])) = ARRAY['Halal Spot'] AND (SELECT count(*) FROM for_you_places(10, 20, p_diets => ARRAY['vegan'])) = 0);
SELECT rep('Y5 looking for steak still finds steak', (SELECT count(*) FROM for_you_places(10, 20, p_tags => ARRAY['specialty:steak'], p_words => 'steak')) = 2);
SELECT rep('Y6 what was shown does not come again, and the total stays',
  (SELECT count(*) = 4 AND min(total) = 5 AND bool_and(name <> 'Tenjo') FROM for_you_places(10, 20, p_shown => ARRAY['63630000-0000-4000-8000-0000000000a1']::uuid[])));
INSERT INTO feed_tastes (avoid) VALUES (ARRAY['category:bar']);
SELECT rep('Y7 bars can be kept out, and are still there when asked for',
  (SELECT count(*) FROM for_you_places(10, 20) WHERE name = 'Bar None') = 0 AND (SELECT count(*) FROM for_you_places(10, 20, ARRAY['bar'])) = 1);
SELECT set_place_hidden('63630000-0000-4000-8000-0000000000a2', true);
SELECT rep('Y8 Not for me takes it out, unless looked for by name',
  (SELECT count(*) FROM for_you_places(10, 20) WHERE name = 'Plain Food') = 0 AND (SELECT count(*) FROM for_you_places(10, 20, p_words => 'plain')) = 1);
SELECT set_place_hidden('63630000-0000-4000-8000-0000000000a2', false);
SELECT rep('Y9 and Undo brings it back', (SELECT count(*) FROM for_you_places(10, 20) WHERE name = 'Plain Food') = 1);

SELECT set_place_liked('63630000-0000-4000-8000-0000000000a1', true), set_place_liked('63630000-0000-4000-8000-0000000000a1', true);
SELECT rep('Y10 one heart each', (SELECT likes = 1 AND liked FROM place_social('63630000-0000-4000-8000-0000000000a1')));
SELECT save_place_review(current_setting('test.save')::uuid, 5, ' So good ', ARRAY['63630000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg']);
SELECT rep('Y11 a review through my own save lands on the shared place, and I see my photo waiting',
  (SELECT is_own AND by_name = 'Me' AND body = 'So good' AND waiting = 1 AND cardinality(photos) = 1 FROM place_review_list('63630000-0000-4000-8000-0000000000b1')));
SELECT save_place_review('63630000-0000-4000-8000-0000000000b1', 4, 'Still good', ARRAY['63630000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg']);
SELECT rep('Y12 a second one takes its place', (SELECT count(*) = 1 AND min(stars) = 4 FROM place_review_list('63630000-0000-4000-8000-0000000000b1')));
DO $$ BEGIN PERFORM save_place_review('63630000-0000-4000-8000-0000000000b1', 4, '', ARRAY['63630000-0000-4000-8000-000000000002/00000000-0000-4000-8000-000000000001.jpg']);
  RAISE NOTICE 'FAIL  Y13 somebody else''s photo is refused'; EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'PASS  Y13 somebody else''s photo is refused'; END $$;
-- My own review is in there. Refused, or, after 01_write_policies has granted every table to try RLS on its own, not one row.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM place_reviews) OR EXISTS (SELECT 1 FROM place_likes) THEN RAISE NOTICE 'FAIL  Y14 the tables are closed'; ELSE RAISE NOTICE 'PASS  Y14 the tables are closed'; END IF;
EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS  Y14 the tables are closed'; END $$;
SELECT rep('Y15 only an admin has a list to check', (SELECT count(*) FROM reviews_to_check()) = 0);
DO $$ BEGIN PERFORM settle_review_report((SELECT id FROM place_review_list('63630000-0000-4000-8000-0000000000b1')), true);
  RAISE NOTICE 'FAIL  Y16 only an admin removes'; EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS  Y16 only an admin removes'; END $$;

SELECT set_config('request.jwt.claim.sub', '63630000-0000-4000-8000-000000000003', true);
SELECT rep('Y17 others see the words, the first name, and no photo yet',
  (SELECT NOT is_own AND by_name = 'Me' AND cardinality(photos) = 0 AND waiting = 0 FROM place_review_list('63630000-0000-4000-8000-0000000000b1')));
SELECT rep('Y18 nor the file', NOT can_see_review_photo('63630000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg'));
SELECT rep('Y19 nobody deletes another''s review', delete_place_review((SELECT id FROM place_review_list('63630000-0000-4000-8000-0000000000b1'))) IS NULL
  AND (SELECT count(*) FROM place_review_list('63630000-0000-4000-8000-0000000000b1')) = 1);
SELECT rep('Y20 my tastes are mine', (SELECT count(*) FROM feed_tastes) = 0);
SELECT set_config('test.review', (SELECT id::text FROM place_review_list('63630000-0000-4000-8000-0000000000b1')), true);
SELECT set_reviewer_blocked(current_setting('test.review')::uuid, true);
SELECT rep('Y21 someone blocked is gone', (SELECT count(*) FROM place_review_list('63630000-0000-4000-8000-0000000000b1')) = 0);
SELECT set_reviewer_blocked(current_setting('test.review')::uuid, false);
SELECT rep('Y22 and back with Undo', (SELECT count(*) FROM place_review_list('63630000-0000-4000-8000-0000000000b1')) = 1);
SELECT report_place_review(current_setting('test.review')::uuid);
SELECT rep('Y23 a reported one is gone for me', (SELECT count(*) FROM place_review_list('63630000-0000-4000-8000-0000000000b1')) = 0);

SELECT set_config('request.jwt.claim.sub', '63630000-0000-4000-8000-000000000004', true);
SELECT rep('Y24 the admin has it to check, with its photo',
  (SELECT reports = 1 AND cardinality(waiting) = 1 AND place = 'My Sushi' FROM reviews_to_check() WHERE id = current_setting('test.review')::uuid));
SELECT settle_review_photo(current_setting('test.review')::uuid, '63630000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg', true);
SELECT settle_review_report(current_setting('test.review')::uuid, false);
SELECT rep('Y25 then it is off the list', (SELECT count(*) FROM reviews_to_check() WHERE id = current_setting('test.review')::uuid) = 0);

RESET ROLE;
SELECT rep('Y25b one note in the admin''s bell, however many reviews', (SELECT count(*) FROM notifications WHERE type = 'review_photos' AND user_id = '63630000-0000-4000-8000-000000000004') = 1);
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
SELECT rep('Y26 a shared link shows the review and its passed photo signed out',
  (SELECT cardinality(photos) = 1 AND NOT is_own FROM place_review_list('63630000-0000-4000-8000-0000000000b1')) AND can_see_review_photo('63630000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg'));
DO $$ BEGIN PERFORM * FROM for_you_places(10, 20); RAISE NOTICE 'FAIL  Y27 For you needs an account'; EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS  Y27 For you needs an account'; END $$;
DO $$ BEGIN PERFORM set_place_liked('63630000-0000-4000-8000-0000000000a1', true); RAISE NOTICE 'FAIL  Y28 so does a heart'; EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS  Y28 so does a heart'; END $$;

-- A passed photo cannot be swapped for another under the same name.
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '63630000-0000-4000-8000-000000000001', true);
SELECT rep('Y29 a name on a review is taken', review_photo_taken('63630000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg'));
SELECT rep('Y30 deleting mine hands back its photos', cardinality(delete_place_review(current_setting('test.review')::uuid)) = 1);
ROLLBACK;
