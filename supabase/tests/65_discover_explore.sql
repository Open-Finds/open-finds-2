\set QUIET on
SET client_min_messages TO notice;

-- Discover is for exploring (20270117120000): new places first, something different, wrong places reported and taken out.
BEGIN;
INSERT INTO auth.users (id, email) SELECT ('65650000-0000-4000-8000-00000000000' || n)::uuid, 'u65' || n || '@x.com' FROM generate_series(1, 5) n;
INSERT INTO profiles (id, display_name) SELECT ('65650000-0000-4000-8000-00000000000' || n)::uuid, 'Person ' || n FROM generate_series(1, 5) n ON CONFLICT (id) DO NOTHING;
UPDATE profiles SET role = 'admin' WHERE id = '65650000-0000-4000-8000-000000000004';
-- 12 food, 6 outdoors, one bare, all at one spot; and food I saved already.
INSERT INTO venues (id, google_place_id, name, address, lat, lon, category, verification, verified_at)
SELECT ('65650000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid, 'place65-test-' || n, CASE WHEN n = 19 THEN 'Bare' WHEN n > 19 THEN 'Mine ' || n WHEN n > 12 THEN 'Walk ' || n ELSE 'Food ' || n END, n || ' Test St, Newtown', 20.001, 30,
       CASE WHEN n BETWEEN 13 AND 18 THEN 'outdoors' ELSE 'food' END, 'google_verified', now() FROM generate_series(1, 22) n;
INSERT INTO saved_venues (name, address, type, user_id, venue_id, lat, lon, tags, photo_url, photo_checked_at)
SELECT v.name, v.address, 'food', '65650000-0000-4000-8000-00000000000' || w.who, v.id, v.lat, v.lon, '{}', CASE WHEN v.name <> 'Bare' THEN 'https://lh3.googleusercontent.com/' || v.google_place_id END, now()
  FROM venues v JOIN (VALUES (1), (2), (3), (5)) w(who) ON CASE WHEN v.name LIKE 'Mine%' THEN w.who = 1 WHEN v.name IN ('Food 11', 'Food 12') OR v.name LIKE 'Walk%' OR v.name = 'Bare' THEN w.who = 2 ELSE w.who IN (2, 3, 5) END
 WHERE v.google_place_id LIKE 'place65-%';
INSERT INTO place_photos (place_id, url, by_name, by_link) VALUES ('65650000-0000-4000-8000-000000000101', 'https://lh3.googleusercontent.com/credited', 'Sam Lee', 'https://maps.google.com/maps/contrib/1');
CREATE TEMP TABLE feed65 AS SELECT row_number() OVER () AS nth, f.* FROM for_you_places(20, 30) f WITH NO DATA;
GRANT ALL ON feed65 TO authenticated;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '65650000-0000-4000-8000-000000000001', true);
INSERT INTO feed65 SELECT row_number() OVER (), f.* FROM for_you_places(20, 30, p_limit => 30) f;
SELECT rep('E1 every third place is a kind I do not usually save', (SELECT array_agg(nth ORDER BY nth) FROM feed65 WHERE category = 'outdoors') = ARRAY[3, 6, 9, 12, 15, 18]::bigint[]);
SELECT rep('E2 a place without a photo goes last', (SELECT name FROM feed65 ORDER BY nth DESC LIMIT 1) = 'Bare' AND (SELECT count(*) FROM feed65) = 19);
SELECT rep('E3 a place few people saved comes up among the popular ones', (SELECT min(nth) FROM feed65 WHERE name IN ('Food 11', 'Food 12')) <= 7);
SELECT rep('E4 the photographer comes with the photo', (SELECT photo_by = 'Sam Lee' AND photo_url LIKE '%/credited' AND photo_checked FROM feed65 WHERE name = 'Food 1') AND (SELECT bool_and(NOT photo_checked) FROM feed65 WHERE name <> 'Food 1'));
SELECT rep('E5 what I saw goes to the back, longest ago first',
  (SELECT array_agg(name) FROM (SELECT name FROM for_you_places(20, 30, p_limit => 30, p_seen => ARRAY(SELECT place_id FROM feed65 WHERE nth <= 3 ORDER BY nth DESC)) OFFSET 16) x) = (SELECT array_agg(name ORDER BY nth DESC) FROM feed65 WHERE nth <= 3)
  AND (SELECT count(*) FILTER (WHERE seen) FROM for_you_places(20, 30, p_limit => 30, p_seen => ARRAY(SELECT place_id FROM feed65 WHERE nth <= 3))) = 3);
SELECT rep('E6 page two goes on where page one ended',
  (SELECT array_agg(place_id) FROM for_you_places(20, 30, p_limit => 5, p_shown => ARRAY(SELECT place_id FROM feed65 WHERE nth <= 5))) = (SELECT array_agg(place_id ORDER BY nth) FROM feed65 WHERE nth BETWEEN 6 AND 10));
SELECT rep('E7 asking for a kind gives only that kind', (SELECT bool_and(category = 'food') AND count(*) = 13 FROM for_you_places(20, 30, ARRAY['food'], p_limit => 30)));

SELECT report_place('65650000-0000-4000-8000-000000000102', 'kind'), report_place('65650000-0000-4000-8000-000000000102', 'not_a_place');
SELECT rep('E8 what I report leaves my feed', (SELECT count(*) FROM for_you_places(20, 30, p_limit => 30) WHERE name = 'Food 2') = 0);
SELECT rep('E9 only an admin sees reports', (SELECT count(*) FROM places_to_check()) = 0);
DO $$ BEGIN PERFORM settle_place('65650000-0000-4000-8000-000000000102', false); PERFORM rep('E10 only an admin settles them', false); EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('E10 only an admin settles them', true); END $$;
DO $$ BEGIN PERFORM rep('E11 the tables are closed', (SELECT count(*) FROM place_reports) + (SELECT count(*) FROM place_photos) = 0); EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('E11 the tables are closed', true); END $$;
DO $$ BEGIN INSERT INTO place_photos (place_id) VALUES ('65650000-0000-4000-8000-000000000103'); PERFORM rep('E12 nobody writes a photo from the app', false); EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('E12 nobody writes a photo from the app', true); END $$;
SELECT set_config('request.jwt.claim.sub', '65650000-0000-4000-8000-000000000003', true);
SELECT rep('E13 one report does not hide it from others', (SELECT count(*) FROM for_you_places(20, 30, p_mine => true, p_limit => 30) WHERE name = 'Food 2') = 1);
SELECT set_config('request.jwt.claim.sub', '65650000-0000-4000-8000-000000000004', true);
SELECT rep('E14 the admin sees it once', (SELECT reports = 1 AND reasons = ARRAY['not_a_place'] AND savers = 3 FROM places_to_check()));
SELECT settle_place('65650000-0000-4000-8000-000000000102', false);
SELECT rep('E15 taken out, for everyone, also from "You might also like"', (SELECT count(*) FROM for_you_places(20, 30, p_words => 'food 2', p_mine => true) WHERE name = 'Food 2') = 0
  AND (SELECT count(*) FROM suggested_venues(20, 30, 'food') WHERE name = 'Food 2') = 0 AND (SELECT count(*) FROM places_to_check()) = 0);
SELECT settle_place('65650000-0000-4000-8000-000000000103', true, 'dessert');
RESET ROLE;
SELECT rep('E16 one note in the admin''s bell, not two', (SELECT count(*) FROM notifications WHERE user_id = '65650000-0000-4000-8000-000000000004' AND type = 'review_photos') = 1);
SELECT rep('E16b nobody lost a saved place', (SELECT count(*) FROM saved_venues WHERE venue_id = '65650000-0000-4000-8000-000000000102') = 3);
-- What Google says of its kind corrects an old one, never one an admin set.
SELECT save_verified_venue('65650000-0000-4000-8000-000000000005', jsonb_build_object('google_place_id', 'place65-test-' || n, 'name', 'Food ' || n, 'address', n || ' Test St, Newtown', 'lat', 20.001, 'lon', 30, 'category', 'bar', 'category_from', k), '{}')
  FROM (VALUES (3, 'google'), (4, 'google'), (5, 'person')) x(n, k);
SELECT rep('E17 kinds follow Google, but not over an admin or a guess', (SELECT array_agg(category ORDER BY id) FROM venues WHERE google_place_id IN ('place65-test-3', 'place65-test-4', 'place65-test-5')) = ARRAY['dessert', 'bar', 'food']);
SELECT save_verified_venue('65650000-0000-4000-8000-000000000005', '{"google_place_id":"place65-school","name":"School","address":"1 Oak St","lat":20.001,"lon":30,"category":"activity","not_for_discover":true}', '{}');
SELECT rep('E18 a school can be saved, and never comes up', (SELECT not_for_discover FROM venues WHERE google_place_id = 'place65-school') AND (SELECT count(*) FROM saved_venues WHERE name = 'School') = 1);

-- Friends' rankings and comments stay, however old.
INSERT INTO friendships (requester_id, addressee_id, status) VALUES ('65650000-0000-4000-8000-000000000002', '65650000-0000-4000-8000-000000000001', 'accepted');
INSERT INTO activity_sharing (user_id, sharing) VALUES ('65650000-0000-4000-8000-000000000002', true);
INSERT INTO friend_posts (id, user_id, title, name, address, type, body, shared, created_at) VALUES ('65650000-0000-4000-8000-000000000201', '65650000-0000-4000-8000-000000000002', 'Old album', 'Old album', 'x', 'food', '', true, now() - interval '90 days');
INSERT INTO friend_post_comments (post_id, user_id, body, created_at) VALUES ('65650000-0000-4000-8000-000000000201', '65650000-0000-4000-8000-000000000002', 'What a day', now() - interval '80 days');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '65650000-0000-4000-8000-000000000001', true);
SELECT rep('E19 a comment from 80 days ago is still there', (SELECT count(*) FROM mates_album_news() WHERE said = 'What a day') = 1);
RESET ROLE;
ROLLBACK;
