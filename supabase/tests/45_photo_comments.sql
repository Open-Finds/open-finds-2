\set QUIET on
SET client_min_messages TO notice;

-- Comments on each photo of a memory (20261226120000).
-- 1 maker, 2 in it, 3 a friend of the maker who is not in it, 4 a stranger.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('45450000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.file(n int, k int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT pg_temp.u(n) || '/bbbbbbbb-0000-4000-8000-0000000000' || lpad(k::text, 2, '0') || '.jpg' $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '45@x.com' FROM generate_series(1, 4) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'P' || n FROM generate_series(1, 4) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted'), (pg_temp.u(3), pg_temp.u(1), 'accepted');
CREATE TEMP TABLE t (id uuid, other uuid, ph uuid, ph2 uuid); GRANT ALL ON t TO authenticated;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
INSERT INTO t (id) SELECT create_memory('Night out', '', false, ARRAY[pg_temp.file(1, 1)], NULL, ARRAY[pg_temp.u(2)]);
UPDATE t SET other = create_memory('Other', '', false, ARRAY[pg_temp.file(1, 2)], NULL, NULL);
UPDATE t SET ph = (SELECT (album->0->>'id')::uuid FROM my_memories() WHERE title = 'Night out'), ph2 = (SELECT (album->0->>'id')::uuid FROM my_memories() WHERE title = 'Other');
CREATE TEMP VIEW ph AS SELECT t.ph AS id FROM t; CREATE TEMP VIEW ph2 AS SELECT t.ph2 AS id FROM t;

SELECT pg_temp.be(2);
INSERT INTO friend_post_comments (post_id, photo_id, body) SELECT t.id, ph.id, 'Great photo' FROM t, ph;
INSERT INTO friend_post_comments (post_id, body) SELECT id, 'Great night' FROM t;
SELECT rep('C1 someone in it comments on one photo, apart from the album''s comments',
  (SELECT count(*) = 1 AND bool_and(body = 'Great photo') FROM photo_comments((SELECT id FROM ph)))
  AND (SELECT count(*) = 1 AND bool_and(body = 'Great night') FROM post_comments((SELECT id FROM t))));
SELECT rep('C2 the album counts only its own, the photo its own',
  (SELECT comment_count = 1 AND (album->0->>'comments')::int = 1 FROM my_memories() WHERE title = 'Night out'));
SELECT rep('C3 not on a photo of another post', pg_temp.try(format('INSERT INTO friend_post_comments (post_id, photo_id, body) VALUES (%L, %L, ''x'')', (SELECT id FROM t), (SELECT id FROM ph2))) = '23503');

SELECT pg_temp.be(3);
SELECT rep('C5 a friend not in a private memory reads nothing and cannot comment',
  (SELECT count(*) FROM photo_comments((SELECT id FROM ph))) = 0
  AND pg_temp.try(format('INSERT INTO friend_post_comments (post_id, photo_id, body) VALUES (%L, %L, ''x'')', (SELECT id FROM t), (SELECT id FROM ph))) = '42501');
SELECT pg_temp.be(4);
SELECT rep('C6 nor does a stranger', (SELECT count(*) FROM photo_comments((SELECT id FROM ph))) = 0);

SELECT pg_temp.be(1);
SELECT rep('C7 the maker reads it and can delete it', (SELECT bool_and(can_delete) FROM photo_comments((SELECT id FROM ph))));
SELECT remove_memory_item((SELECT id FROM ph));
SELECT pg_temp.be(2);
SELECT rep('C8 a photo''s comments go with it; the album''s stay',
  (SELECT count(*) FROM friend_post_comments WHERE user_id = pg_temp.u(2)) = 1 AND (SELECT count(*) FROM post_comments((SELECT id FROM t))) = 1);
ROLLBACK;
