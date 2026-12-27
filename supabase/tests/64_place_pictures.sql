\set QUIET on
SET client_min_messages TO notice;

-- A place's picture from someone's review (20270116120000): only an admin picks it, only from photos whose owner was told, and it goes when the photo goes.
BEGIN;
INSERT INTO auth.users (id, email) VALUES ('64640000-0000-4000-8000-000000000001', 'me64@x.com'), ('64640000-0000-4000-8000-000000000002', 'saver64@x.com'), ('64640000-0000-4000-8000-000000000004', 'admin64@x.com') ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) VALUES ('64640000-0000-4000-8000-000000000001', 'Me Myself'), ('64640000-0000-4000-8000-000000000002', 'Sam Saver'), ('64640000-0000-4000-8000-000000000004', 'Ada Admin') ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
UPDATE profiles SET role = 'admin' WHERE id = '64640000-0000-4000-8000-000000000004';
INSERT INTO venues (id, google_place_id, name, address, lat, lon, category, verification, verified_at) VALUES
 ('64640000-0000-4000-8000-0000000000a1', 'place64-test-a1', 'Tenjo64', '1 Test St, Newtown', 12.001, 20.0, 'food', 'google_verified', now()),
 ('64640000-0000-4000-8000-0000000000a2', 'place64-test-a2', 'Other64', '2 Test St, Newtown', 12.001, 20.0, 'food', 'google_verified', now());
INSERT INTO saved_venues (name, address, type, user_id, venue_id, lat, lon, tags, photo_url, photo_checked_at) VALUES
 ('Tenjo64', '1 Test St, Newtown', 'food', '64640000-0000-4000-8000-000000000002', '64640000-0000-4000-8000-0000000000a1', 12.001, 20, '{}', 'https://lh3.googleusercontent.com/g64', now()),
 ('Other64', '2 Test St, Newtown', 'food', '64640000-0000-4000-8000-000000000002', '64640000-0000-4000-8000-0000000000a2', 12.001, 20, '{}', 'https://lh3.googleusercontent.com/g64', now());
INSERT INTO storage.objects (bucket_id, name) VALUES ('place-photos', '64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg'), ('place-photos', '64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c2.jpg'), ('place-photos', '64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c3.jpg');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '64640000-0000-4000-8000-000000000001', true);
SELECT save_place_review('64640000-0000-4000-8000-0000000000a1', 5, 'Mine', ARRAY['64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg']);
SELECT set_config('test.review', (SELECT id::text FROM place_review_list('64640000-0000-4000-8000-0000000000a1')), true);
DO $$ BEGIN PERFORM set_place_picture(current_setting('test.review')::uuid, '64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg', 'https://crpkzysdtnoomzimibhe.supabase.co/storage/v1/object/public/place-photos/64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg'); RAISE NOTICE 'FAIL  Z1 only an admin picks a picture'; EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS  Z1 only an admin picks a picture'; END $$;
SELECT rep('Z2 nor sees what there is to pick', (SELECT count(*) FROM place_pictures()) = 0);
DO $$ BEGIN INSERT INTO storage.objects (bucket_id, name) VALUES ('place-photos', '64640000-0000-4000-8000-0000000000a1/x.jpg'); RAISE NOTICE 'FAIL  Z3 nor sends a file'; EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS  Z3 nor sends a file'; END $$;

SELECT set_config('request.jwt.claim.sub', '64640000-0000-4000-8000-000000000004', true);
DO $$ BEGIN PERFORM set_place_picture(current_setting('test.review')::uuid, '64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg', 'https://crpkzysdtnoomzimibhe.supabase.co/storage/v1/object/public/place-photos/64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg'); RAISE NOTICE 'FAIL  Z4 a photo from an app that did not tell them cannot be picked'; EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'PASS  Z4 a photo from an app that did not tell them cannot be picked'; END $$;
SELECT set_config('request.jwt.claim.sub', '64640000-0000-4000-8000-000000000001', true);
SELECT save_place_review('64640000-0000-4000-8000-0000000000a1', 5, 'Mine', ARRAY['64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg', '64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.jpg'], true);
SELECT set_config('request.jwt.claim.sub', '64640000-0000-4000-8000-000000000004', true);
SELECT rep('Z5 told, it can: the admin sees which', (SELECT place_id = '64640000-0000-4000-8000-0000000000a1' AND cardinality(shared) = 2 AND cardinality(waiting) = 2 FROM reviews_to_check() WHERE id = current_setting('test.review')::uuid));
DO $$ BEGIN PERFORM set_place_picture(current_setting('test.review')::uuid, '64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg', 'https://crpkzysdtnoomzimibhe.supabase.co/storage/v1/object/public/place-photos/64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000ff.jpg'); RAISE NOTICE 'FAIL  Z6 not with a file that was never sent'; EXCEPTION WHEN invalid_parameter_value THEN RAISE NOTICE 'PASS  Z6 not with a file that was never sent'; END $$;
DO $$ BEGIN PERFORM set_place_picture(current_setting('test.review')::uuid, '64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg', 'https://evil.example/object/public/place-photos/64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg'); RAISE NOTICE 'FAIL  Z7 nor from somewhere else'; EXCEPTION WHEN check_violation THEN RAISE NOTICE 'PASS  Z7 nor from somewhere else'; END $$;
SELECT set_place_picture(current_setting('test.review')::uuid, '64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg', 'https://crpkzysdtnoomzimibhe.supabase.co/storage/v1/object/public/place-photos/64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg');
SELECT rep('Z8 picking passes that photo, and only that one', (SELECT waiting = ARRAY['64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.jpg'] FROM reviews_to_check() WHERE id = current_setting('test.review')::uuid)
  AND (SELECT count(*) = 1 AND bool_and(used) FROM place_pictures()));

RESET ROLE;
SELECT rep('Z9 every save of the place has it, and no other place', (SELECT photo_url = 'https://crpkzysdtnoomzimibhe.supabase.co/storage/v1/object/public/place-photos/64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg' AND photo_checked_at IS NOT NULL FROM saved_venues WHERE name = 'Tenjo64') AND (SELECT photo_url = 'https://lh3.googleusercontent.com/g64' FROM saved_venues WHERE name = 'Other64'));
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '64640000-0000-4000-8000-000000000001', true);
SELECT rep('Z10 For you shows it', (SELECT photo_url = 'https://crpkzysdtnoomzimibhe.supabase.co/storage/v1/object/public/place-photos/64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg' FROM for_you_places(12, 20) WHERE place_id = '64640000-0000-4000-8000-0000000000a1'));
SELECT rep('Z11 while it is used, its owner cannot delete the file', NOT can_delete_place_picture('64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg'));
RESET ROLE;
SELECT rep('Z12 so does a shared link', (SELECT v::text LIKE '%64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg%' FROM get_public_venue('64640000-0000-4000-8000-0000000000a1') v));
INSERT INTO saved_venues (name, address, type, user_id, venue_id, lat, lon, tags) VALUES ('Tenjo64', '1 Test St, Newtown', 'food', '64640000-0000-4000-8000-000000000004', '64640000-0000-4000-8000-0000000000a1', 12.001, 20, '{}');
SELECT rep('Z13 someone who saves it later has it at once', (SELECT photo_url = 'https://crpkzysdtnoomzimibhe.supabase.co/storage/v1/object/public/place-photos/64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg' FROM saved_venues WHERE user_id = '64640000-0000-4000-8000-000000000004' AND name = 'Tenjo64'));
SELECT rep('Z14 a post may show it, and nothing from elsewhere', valid_post_stops(jsonb_build_array(jsonb_build_object('name', 'Tenjo64', 'address', '1 Test St', 'type', 'food', 'tags', '[]'::jsonb, 'photo_url', 'https://crpkzysdtnoomzimibhe.supabase.co/storage/v1/object/public/place-photos/64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg')))
  AND NOT COALESCE(valid_post_stops(jsonb_build_array(jsonb_build_object('name', 'Tenjo64', 'address', '1 Test St', 'type', 'food', 'tags', '[]'::jsonb, 'photo_url', 'https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/place-photos/x.jpg'))), false));

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '64640000-0000-4000-8000-000000000004', true);
SELECT set_place_picture(current_setting('test.review')::uuid, '64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.jpg', 'https://crpkzysdtnoomzimibhe.supabase.co/storage/v1/object/public/place-photos/64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c2.jpg');
SELECT rep('Z15 another one takes its place, and the old file is left to delete', (SELECT array_agg(f) = ARRAY['64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg'] FROM place_pictures_to_delete() f) AND can_delete_place_picture('64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg') AND NOT can_delete_place_picture('64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c2.jpg'));
SELECT set_config('request.jwt.claim.sub', '64640000-0000-4000-8000-000000000002', true);
SELECT rep('Z16 nobody else may delete it', NOT can_delete_place_picture('64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c1.jpg') AND (SELECT count(*) FROM place_pictures_to_delete()) = 0);
SELECT set_config('request.jwt.claim.sub', '64640000-0000-4000-8000-000000000001', true);
SELECT save_place_review('64640000-0000-4000-8000-0000000000a1', 4, 'Changed in an older app', ARRAY['64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg', '64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.jpg']);
RESET ROLE;
SELECT rep('Z17 changing the words keeps the picture', (SELECT photo = '64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002.jpg' FROM place_covers WHERE place_id = '64640000-0000-4000-8000-0000000000a1') AND (SELECT cardinality(photos_shared) = 2 FROM place_reviews WHERE id = current_setting('test.review')::uuid));
SET LOCAL ROLE authenticated;
SELECT save_place_review('64640000-0000-4000-8000-0000000000a1', 4, 'Took it off', ARRAY['64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg'], true);
SELECT rep('Z18 taking the photo off takes the picture away, and its owner may delete the file', can_delete_place_picture('64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c2.jpg'));
RESET ROLE;
SELECT rep('Z19 and the saves ask Google again', (SELECT bool_and(photo_url IS NULL AND photo_checked_at IS NULL) AND count(*) = 2 FROM saved_venues WHERE venue_id = '64640000-0000-4000-8000-0000000000a1'));

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '64640000-0000-4000-8000-000000000004', true);
SELECT set_place_picture(current_setting('test.review')::uuid, '64640000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000001.jpg', 'https://crpkzysdtnoomzimibhe.supabase.co/storage/v1/object/public/place-photos/64640000-0000-4000-8000-0000000000a1/00000000-0000-4000-8000-0000000000c3.jpg');
SELECT set_config('request.jwt.claim.sub', '64640000-0000-4000-8000-000000000001', true);
DO $$ BEGIN PERFORM clear_place_picture('64640000-0000-4000-8000-0000000000a1'); RAISE NOTICE 'FAIL  Z20 only an admin takes it off'; EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS  Z20 only an admin takes it off'; END $$;
SELECT delete_place_review(current_setting('test.review')::uuid);
SELECT rep('Z21 deleting the review takes the picture too', (SELECT count(*) FROM place_pictures_to_delete()) = 3);
RESET ROLE;
SELECT rep('Z22 from the saves as well', (SELECT count(*) FROM place_covers WHERE place_id = '64640000-0000-4000-8000-0000000000a1') = 0 AND (SELECT bool_and(photo_url IS NULL) FROM saved_venues WHERE venue_id = '64640000-0000-4000-8000-0000000000a1'));
DELETE FROM storage.objects WHERE bucket_id = 'place-photos';
SET LOCAL ROLE authenticated;
SELECT rep('Z23 a deleted file is forgotten', (SELECT count(*) FROM place_pictures_to_delete()) = 0);
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
DO $$ BEGIN PERFORM place_pictures_to_delete(); RAISE NOTICE 'FAIL  Z24 none of it is for people signed out'; EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS  Z24 none of it is for people signed out'; END $$;
ROLLBACK;
