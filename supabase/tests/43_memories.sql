\set QUIET on
SET client_min_messages TO notice;

-- Memories: albums friends fill together (20261225120000).
-- 1 maker, 2 in it, 3 a friend of the maker who is not in it, 4 stranger (a friend of 2), 5 admin.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('43430000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.file(n int, k int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT pg_temp.u(n) || '/aaaaaaaa-0000-4000-8000-0000000000' || lpad(k::text, 2, '0') || '.jpg' $$;
CREATE FUNCTION pg_temp.place(p_name text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$ SELECT jsonb_build_object('name', p_name, 'address', '1 King St', 'type', 'food', 'tags', '[]'::jsonb) $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
-- The error code a statement ends in, or 'ok'.
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '43@x.com' FROM generate_series(1, 5) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'M' || n FROM generate_series(1, 5) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
UPDATE profiles SET role = 'admin' WHERE id = pg_temp.u(5);
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted'), (pg_temp.u(3), pg_temp.u(1), 'accepted'), (pg_temp.u(2), pg_temp.u(4), 'accepted');
GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO anon, authenticated;
CREATE TEMP TABLE t (id uuid); GRANT ALL ON t TO authenticated;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
INSERT INTO storage.objects (bucket_id, name) VALUES ('post-photos', pg_temp.file(1, 1));
INSERT INTO t SELECT create_memory('Saturday', 'A long walk', false, ARRAY[pg_temp.file(1, 1)], jsonb_build_array(pg_temp.place('Ramen'), pg_temp.place('Books')), ARRAY[pg_temp.u(2)]);
SELECT rep('M1 the maker has it in My memories, with its people, photos and places',
  (SELECT title = 'Saturday' AND NOT shared AND is_own AND people->0->>'name' = 'M2' AND jsonb_array_length(album) = 1 AND album->0->>'by' = 'You' AND stops->1->>'name' = 'Books' AND cardinality(photos) = 1 FROM my_memories()));
SELECT rep('M2 a private one is not in the maker''s Friends list', (SELECT count(*) FROM discover_feed()) = 0);
SELECT rep('M3 only friends can be added', pg_temp.try(format('SELECT set_memory_people(%L, ARRAY[%L, %L]::uuid[])', (SELECT id FROM t), pg_temp.u(2), pg_temp.u(4))) = 'P0001');
-- Other tests in this run grant every table to everyone, so this is what row level security alone leaves.
SELECT rep('M4 nobody reaches the tables directly', pg_temp.try('SELECT 1 / (SELECT count(*) FROM memory_members)') <> 'ok' AND pg_temp.try('SELECT 1 / (SELECT count(*) FROM memory_photos)') <> 'ok'
  AND pg_temp.try('SELECT 1 / (SELECT count(*) FROM memory_places)') <> 'ok' AND pg_temp.try(format('INSERT INTO memory_members (post_id, user_id) VALUES (%L, %L)', (SELECT id FROM t), pg_temp.u(3))) = '42501');
SELECT rep('M5 nor the inner functions', pg_temp.try('SELECT * FROM discover_rows(true, NULL, NULL, 1)') = '42501' AND pg_temp.try(format('SELECT open_memory(%L, false)', (SELECT id FROM t))) = '42501');
SELECT rep('M6 an album can start with only a name', pg_temp.try('SELECT create_memory(''Just a name'', '''', true, NULL, NULL, NULL)') = 'ok');
SELECT rep('M7 but needs one', pg_temp.try('SELECT create_memory('' '', ''x'', true, NULL, NULL, NULL)') = '23514');

SELECT pg_temp.be(2);
SELECT rep('M8 a friend in it sees it in both lists', (SELECT is_member AND NOT is_own FROM discover_feed() WHERE title = 'Saturday') AND (SELECT count(*) FROM my_memories()) = 1);
INSERT INTO storage.objects (bucket_id, name) VALUES ('post-photos', pg_temp.file(2, 1));
SELECT add_memory_photos((SELECT id FROM t), ARRAY[pg_temp.file(2, 1)]);
SELECT add_memory_place((SELECT id FROM t), pg_temp.place('Bar')); SELECT add_memory_place((SELECT id FROM t), pg_temp.place(' ramen'));
SELECT rep('M9 and adds photos and places, the same place only once', (SELECT jsonb_array_length(album) = 2 AND jsonb_array_length(stops) = 3 FROM my_memories()));
SELECT rep('M10 not somebody else''s photo', pg_temp.try(format('SELECT add_memory_photos(%L, ARRAY[%L])', (SELECT id FROM t), pg_temp.file(1, 2))) = '23514');
SELECT rep('M11 a place with unknown fields is refused', pg_temp.try(format('SELECT add_memory_place(%L, %L)', (SELECT id FROM t), pg_temp.place('X') || '{"link":"x"}')) = '23514');
SELECT rep('M12 sees the maker''s photo file', (SELECT count(*) FROM storage.objects WHERE bucket_id = 'post-photos') = 2);
SELECT rep('M13 cannot change its people, name or who sees it', pg_temp.try(format('SELECT set_memory_people(%L, ''{}'')', (SELECT id FROM t))) = 'P0002' AND pg_temp.try(format('SELECT update_memory(%L, ''x'', '''', true)', (SELECT id FROM t))) = 'P0002');
SELECT rep('M14 nor remove the maker''s photo', pg_temp.try(format('SELECT remove_memory_item(%L)', (SELECT album->0->>'id' FROM my_memories()))) = 'P0002');
INSERT INTO friend_post_likes (post_id) SELECT id FROM t; INSERT INTO friend_post_comments (post_id, body) SELECT id, 'Again!' FROM t;

SELECT pg_temp.be(3);
SELECT rep('M15 a friend who is not in it sees nothing while it is private',
  (SELECT count(*) FROM discover_feed() WHERE title = 'Saturday') = 0 AND (SELECT count(*) FROM storage.objects WHERE bucket_id = 'post-photos') = 0 AND (SELECT count(*) FROM post_comments((SELECT id FROM t))) = 0);
SELECT rep('M16 and cannot add, like or comment', pg_temp.try(format('SELECT add_memory_photos(%L, ARRAY[%L])', (SELECT id FROM t), pg_temp.file(3, 1))) = 'P0002'
  AND pg_temp.try(format('INSERT INTO friend_post_likes (post_id) VALUES (%L)', (SELECT id FROM t))) = '42501' AND pg_temp.try(format('INSERT INTO friend_post_comments (post_id, body) VALUES (%L, ''x'')', (SELECT id FROM t))) = '42501');

SELECT pg_temp.be(1);
SELECT update_memory((SELECT id FROM t), 'Saturday in Newtown', '', true);
SELECT pg_temp.be(3);
SELECT rep('M17 once shown to all friends they see all of it, but are not in it',
  (SELECT NOT is_member AND jsonb_array_length(album) = 2 AND NOT (album->0->>'can_remove')::boolean FROM discover_feed() WHERE title = 'Saturday in Newtown') AND (SELECT count(*) FROM storage.objects WHERE bucket_id = 'post-photos') = 2
  AND (SELECT count(*) FROM my_memories()) = 0);
SELECT rep('M18 and still cannot add to it', pg_temp.try(format('SELECT add_memory_place(%L, %L)', (SELECT id FROM t), pg_temp.place('X'))) = 'P0002');
SELECT report_friend_post((SELECT id FROM t));
SELECT pg_temp.be(4);
SELECT rep('M19 a friend of a friend never sees it', (SELECT count(*) FROM discover_feed()) = 0 AND (SELECT count(*) FROM storage.objects WHERE bucket_id = 'post-photos') = 0);
SELECT pg_temp.be(5);
SELECT rep('M20 a report carries everyone''s photos and places', (SELECT cardinality(photos) = 2 AND body LIKE '%Bar%' FROM friend_post_reports WHERE post_id = (SELECT id FROM t)));

-- Taken out, then back in: hidden, not lost.
SELECT pg_temp.be(1);
SELECT set_memory_people((SELECT id FROM t), '{}');
SELECT rep('M21 the photos of someone taken out are hidden', (SELECT jsonb_array_length(album) = 1 AND jsonb_array_length(people) = 0 FROM my_memories() WHERE title LIKE 'Saturday%'));
SELECT update_memory((SELECT id FROM t), 'Saturday in Newtown', '', false);
SELECT pg_temp.be(2);
SELECT rep('M22 and they no longer see it', (SELECT count(*) FROM my_memories()) = 0 AND (SELECT count(*) FROM discover_feed() WHERE title LIKE 'Saturday%') = 0);
SELECT pg_temp.be(1);
SELECT set_memory_people((SELECT id FROM t), ARRAY[pg_temp.u(2)]);
SELECT rep('M23 adding them back shows the photos again', (SELECT jsonb_array_length(album) = 2 FROM my_memories() WHERE title LIKE 'Saturday%'));

RESET ROLE;
SELECT rep('M24 added and photos are each told once', (SELECT count(*) FROM notifications WHERE user_id = pg_temp.u(2) AND type = 'memory_added') = 1 AND (SELECT count(*) FROM notifications WHERE user_id = pg_temp.u(1) AND type = 'memory_photos') = 1);
UPDATE friendships SET status = 'pending' WHERE requester_id = pg_temp.u(1);
SET LOCAL ROLE authenticated;
SELECT pg_temp.be(2);
SELECT rep('M25 no longer friends: out of it, whatever the list says', (SELECT count(*) FROM my_memories()) = 0 AND pg_temp.try(format('SELECT add_memory_place(%L, %L)', (SELECT id FROM t), pg_temp.place('X'))) = 'P0002');
RESET ROLE;
UPDATE friendships SET status = 'accepted' WHERE requester_id = pg_temp.u(1);
SET LOCAL ROLE authenticated;
SELECT rep('M26 leaving takes my photos with me', (SELECT leave_memory((SELECT id FROM t))) = ARRAY[pg_temp.file(2, 1)]);
SELECT rep('M26b and it is gone from my list', (SELECT count(*) FROM my_memories()) = 0);
SELECT pg_temp.be(1);
SELECT rep('M27 and leaves the rest', (SELECT jsonb_array_length(album) = 1 AND jsonb_array_length(stops) = 3 FROM my_memories() WHERE title LIKE 'Saturday%'));
SELECT remove_memory_item((SELECT (stops->2->>'id')::uuid FROM my_memories() WHERE title LIKE 'Saturday%'));
SELECT rep('M28 the maker removes anything in it', (SELECT jsonb_array_length(stops) = 2 FROM my_memories() WHERE title LIKE 'Saturday%'));
SELECT rep('M29 fifty photos at most', pg_temp.try(format('SELECT add_memory_photos(%L, ARRAY(SELECT %L || ''/aaaaaaaa-0000-4000-8000-0000000001'' || lpad(n::text, 2, ''0'') || ''.jpg'' FROM generate_series(1, 50) n))', (SELECT id FROM t), pg_temp.u(1))) = 'P0001');

SELECT add_memory_photos((SELECT id FROM t), ARRAY(SELECT replace(pg_temp.file(1, 20 + n), '.jpg', '.mp4') FROM generate_series(1, 5) n));
SELECT rep('M32 videos are in the album, not in the photos older apps show', (SELECT jsonb_array_length(album) = 6 AND cardinality(photos) = 1 FROM my_memories() WHERE title LIKE 'Saturday%'));
SELECT add_memory_photos((SELECT id FROM t), ARRAY(SELECT replace(pg_temp.file(1, 40 + n), '.jpg', '.mp4') FROM generate_series(1, 5) n));
SELECT rep('M33 ten videos each at most, and only known kinds', pg_temp.try(format('SELECT add_memory_photos(%L, ARRAY[%L])', (SELECT id FROM t), replace(pg_temp.file(1, 30), '.jpg', '.mp4'))) = 'P0001'
  AND pg_temp.try(format('SELECT create_memory(''x'', '''', false, ARRAY[%L], NULL, NULL)', replace(pg_temp.file(1, 31), '.jpg', '.svg'))) = '23514');

-- The way build 39 of the app sends an outing still works.
INSERT INTO friend_posts (title, body, name, address, type, photos, stops, needs_sharing) VALUES ('From build 39', 'b', 'Ramen', '1 King St', 'food', ARRAY[pg_temp.file(1, 9)], jsonb_build_array(pg_temp.place('Ramen'), pg_temp.place('Books')), false);
SELECT rep('M30 an outing from build 39 is a memory friends see', (SELECT shared AND cardinality(photos) = 1 AND jsonb_array_length(album) = 1 AND stops->0->>'name' = 'Ramen' AND jsonb_array_length(stops) = 2 FROM discover_feed() WHERE title = 'From build 39'));
RESET ROLE; SET LOCAL ROLE anon;
SELECT rep('M31 nothing without signing in', pg_temp.try('SELECT * FROM my_memories()') = '42501' AND pg_temp.try('SELECT create_memory(''x'', '''', true, NULL, NULL, NULL)') = '42501');
ROLLBACK;
