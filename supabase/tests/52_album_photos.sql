\set QUIET on
SET client_min_messages TO notice;

-- The shared albums page (20270103120000).
-- 1 maker, 2 in it, 3 a friend of the maker who is not in it, 4 a stranger.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('52520000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.file(n int, k int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT pg_temp.u(n) || '/cccccccc-0000-4000-8000-0000000000' || lpad(k::text, 2, '0') || '.jpg' $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '52@x.com' FROM generate_series(1, 4) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'P' || n FROM generate_series(1, 4) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted'), (pg_temp.u(3), pg_temp.u(1), 'accepted');
INSERT INTO plans (id, user_id, owner_id, title, date, host_name, type, status) VALUES
  ('52520000-0000-4000-8000-0000000000a1', 'd', pg_temp.u(1), 'Dinner', (current_date - 1)::text::date, 'P1', 'event', 'active'),
  ('52520000-0000-4000-8000-0000000000a2', 'd', pg_temp.u(1), 'Old one', (current_date - 30)::text::date, 'P1', 'event', 'active'),
  ('52520000-0000-4000-8000-0000000000a3', 'd', pg_temp.u(1), 'Coming up', (current_date + 3)::text::date, 'P1', 'event', 'active');
INSERT INTO stops (plan_id, user_id, name, address, time, sort_order) VALUES ('52520000-0000-4000-8000-0000000000a1', 'd', 'Noodle Bar', '1 A St', '19:00', 0);
INSERT INTO saved_venues (user_id, name, address, type, tags) VALUES (pg_temp.u(1)::text, 'Noodle Bar', '1 A St', 'food', ARRAY['category:noodles', 'my secret']);
INSERT INTO rsvps (plan_id, name, status, user_id, auth_uid) VALUES
  ('52520000-0000-4000-8000-0000000000a1', 'P2', 'in', 'd2', pg_temp.u(2)), ('52520000-0000-4000-8000-0000000000a1', 'P4', 'in', 'd4', pg_temp.u(4)),
  ('52520000-0000-4000-8000-0000000000a1', 'P3', 'declined', 'd3', pg_temp.u(3));
CREATE TEMP TABLE t (id uuid, other uuid, ph uuid, place uuid, wrong uuid); GRANT ALL ON t TO authenticated;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
SELECT rep('A1 yesterday''s plan is ready for an album, with its place and only the friends who came',
  (SELECT count(*) = 1 AND bool_and(title = 'Dinner' AND places->0->>'name' = 'Noodle Bar' AND places->0->'mine'->>'visited' = 'false' AND places->0->>'type' = 'food' AND people = jsonb_build_array(pg_temp.u(2))) FROM plans_without_album(current_date)));
SELECT pg_temp.be(4);
SELECT rep('A2 a guest who said yes sees it too, without people who are not their friends', (SELECT count(*) = 1 AND bool_and(people = '[]' AND places->0->'mine' = 'null' AND places->0->>'type' = 'food' AND places->0->'tags' = '["category:noodles"]') FROM plans_without_album(current_date)));
SELECT pg_temp.be(3);
SELECT rep('A3 one who said no does not', NOT EXISTS (SELECT 1 FROM plans_without_album(current_date)));
SELECT rep('A4 a far-off "today" shows no plan that is still to come', NOT EXISTS (SELECT 1 FROM plans_without_album(current_date + 400)));

SELECT pg_temp.be(1);
INSERT INTO t (id) SELECT create_memory('Night out', '', false, ARRAY[pg_temp.file(1, 1)],
  '[{"name":"Noodle Bar","address":"1 A St","type":"food","tags":[]}]', ARRAY[pg_temp.u(2)]);
UPDATE t SET other = create_memory('Other', '', false, ARRAY[pg_temp.file(1, 2)], '[{"name":"Elsewhere","address":"2 B St","type":"food","tags":[]}]', NULL);
UPDATE t SET ph = (SELECT id FROM album_photos((SELECT t.id FROM t))), place = (SELECT (stops->0->>'id')::uuid FROM my_memories() WHERE title = 'Night out'),
  wrong = (SELECT (stops->0->>'id')::uuid FROM my_memories() WHERE title = 'Other');
SELECT set_album_plan((SELECT id FROM t), '52520000-0000-4000-8000-0000000000a1');
SELECT rep('A5 with an album it is no longer waiting', NOT EXISTS (SELECT 1 FROM plans_without_album(current_date)));
SELECT describe_album_photos(ARRAY[pg_temp.file(1, 1)], ARRAY['2026-12-20 09:12+00'::timestamptz], (SELECT place FROM t));
SELECT rep('A6 a photo keeps when and where', (SELECT taken_at = '2026-12-20 09:12+00' AND place_name = 'Noodle Bar' AND by_name = 'P1' AND is_own AND can_remove FROM album_photos((SELECT id FROM t))));
SELECT rep('A7 the album''s day comes from its photos, and it knows its plan', (SELECT day = '2026-12-20 09:12+00' AND plan_id = '52520000-0000-4000-8000-0000000000a1' FROM album_facts() WHERE post_id = (SELECT id FROM t)));
SELECT rep('A8 not a place of another album', pg_temp.try(format('SELECT move_album_photo(%L, %L)', (SELECT ph FROM t), (SELECT wrong FROM t))) = 'P0002');
SELECT rep('A9 mine: only photos I added, newest first', (SELECT array_agg(title) = ARRAY['Other', 'Night out'] FROM album_photos()));

SELECT pg_temp.be(2);
SELECT add_memory_photos((SELECT id FROM t), ARRAY[pg_temp.file(2, 3)]);
SELECT describe_album_photos(ARRAY[pg_temp.file(2, 3), pg_temp.file(1, 1)], ARRAY['1970-01-01'::timestamptz, '2000-01-01'::timestamptz], (SELECT wrong FROM t));
SELECT rep('A10 a nonsense date and a wrong place are left empty, and I cannot describe someone else''s',
  (SELECT count(*) = 2 AND bool_and(CASE WHEN is_own THEN place_id IS NULL AND taken_at IS NULL AND added_at IS NOT NULL ELSE taken_at = '2026-12-20 09:12+00' AND place_id IS NOT NULL END) FROM album_photos((SELECT id FROM t))));
SELECT set_photo_liked((SELECT ph FROM t), true); SELECT set_photo_liked((SELECT ph FROM t), true);
INSERT INTO friend_post_comments (post_id, photo_id, body) SELECT id, ph, 'Great photo' FROM t;
SELECT rep('A11 someone in it hearts it once and comments', (SELECT likes = 1 AND liked AND comments = 1 AND said = 'Great photo' AND said_by = 'You' FROM album_photos((SELECT id FROM t)) WHERE id = (SELECT ph FROM t)));
SELECT rep('A12 but cannot move the maker''s photo, or say which plan it is from',
  pg_temp.try(format('SELECT move_album_photo(%L, NULL)', (SELECT ph FROM t))) = 'P0002'
  AND pg_temp.try(format('SELECT set_album_plan(%L, NULL)', (SELECT id FROM t))) = 'ok' AND (SELECT plan_id IS NOT NULL FROM album_facts() WHERE post_id = (SELECT id FROM t)));

SELECT pg_temp.be(3);
SELECT rep('A13 a friend who is not in a private album sees none of it and cannot heart it', NOT EXISTS (SELECT 1 FROM album_photos((SELECT id FROM t))) AND NOT EXISTS (SELECT 1 FROM album_facts())
  AND pg_temp.try(format('SELECT set_photo_liked(%L, true)', (SELECT ph FROM t))) = 'P0002');
SELECT pg_temp.be(4);
SELECT rep('A14 nor does a stranger', NOT EXISTS (SELECT 1 FROM album_photos((SELECT id FROM t))) AND pg_temp.try(format('SELECT set_photo_liked(%L, true)', (SELECT ph FROM t))) = 'P0002');
SELECT rep('A15 the hearts cannot be read or written directly', NOT has_table_privilege('authenticated', 'memory_photo_likes', 'SELECT') AND pg_temp.try(format('INSERT INTO memory_photo_likes (photo_id, user_id) VALUES (%L, %L)', (SELECT ph FROM t), pg_temp.u(4))) = '42501');

SELECT pg_temp.be(1);
SELECT rep('A16 the maker sees who said what, and can move any photo', (SELECT likes = 1 AND NOT liked AND said_by = 'P2' FROM album_photos((SELECT id FROM t)) WHERE id = (SELECT ph FROM t))
  AND pg_temp.try(format('SELECT move_album_photo((SELECT p.id FROM album_photos(%L) p WHERE NOT p.is_own), %L)', (SELECT id FROM t), (SELECT place FROM t))) = 'ok');
SELECT remove_memory_item((SELECT place FROM t));
SELECT rep('A17 removing a place keeps its photos', (SELECT count(*) = 2 AND bool_and(place_id IS NULL) FROM album_photos((SELECT id FROM t))));
RESET ROLE;
DELETE FROM friendships WHERE requester_id = pg_temp.u(1) AND addressee_id = pg_temp.u(2);
SET LOCAL ROLE authenticated;
SELECT rep('A18 no longer friends: their photos, hearts and words are hidden', (SELECT count(*) = 1 AND bool_and(likes = 0 AND comments = 0 AND said IS NULL) FROM album_photos((SELECT id FROM t))));
SELECT pg_temp.be(2);
SELECT rep('A19 and they no longer see it', NOT EXISTS (SELECT 1 FROM album_photos((SELECT id FROM t))) AND NOT EXISTS (SELECT 1 FROM album_photos()));
RESET ROLE;
SET LOCAL ROLE anon;
SELECT rep('A20 closed to signed-out callers', pg_temp.try('SELECT * FROM album_photos()') = '42501' AND pg_temp.try('SELECT * FROM plans_without_album(current_date)') = '42501');
ROLLBACK;
