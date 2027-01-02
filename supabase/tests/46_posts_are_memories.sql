\set QUIET on
SET client_min_messages TO notice;

-- Every post is a memory (20261227120000). 1 writes from an older app, 2 is a friend.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('46460000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '46@x.com' FROM generate_series(1, 2) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'R' || n FROM generate_series(1, 2) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted');
INSERT INTO activity_sharing (user_id, sharing) VALUES (pg_temp.u(1), true) ON CONFLICT (user_id) DO UPDATE SET sharing = true;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
-- The way an app from before memories posts about one place.
INSERT INTO friend_posts (body, rating, name, address, type, tags, photos, needs_sharing)
  VALUES ('Best steak frites in town', 5, 'Boomin'' Steak & Frites', '1 King St, Newtown NSW 2042', 'food', ARRAY['cuisine:french'], ARRAY[pg_temp.u(1) || '/cccccccc-0000-4000-8000-000000000001.jpg'], false);
SELECT rep('P1 a post from an older app is a memory: its place is its name, its words the caption',
  (SELECT title = 'Boomin'' Steak & Frites' AND body = 'Best steak frites in town' AND jsonb_array_length(stops) = 1 AND stops->0->>'address' = '1 King St, Newtown NSW 2042'
     AND jsonb_array_length(album) = 1 AND cardinality(photos) = 1 AND shared FROM my_memories()));
SELECT rep('P2 nobody reads which posts were turned', pg_temp.try('SELECT 1 / (SELECT count(*) FROM posts_made_albums)') <> 'ok');
SELECT pg_temp.be(2);
SELECT rep('P3 friends see it as a memory, with its photo', (SELECT title IS NOT NULL AND jsonb_array_length(album) = 1 FROM discover_feed() WHERE user_id = pg_temp.u(1)));
SELECT pg_temp.be(1);
SELECT update_memory((SELECT item_id FROM my_memories()), 'Steak night', 'Still the best', false);
SELECT pg_temp.be(2);
SELECT rep('P4 and its maker can rename it and hide it from friends', (SELECT count(*) FROM discover_feed() WHERE user_id = pg_temp.u(1)) = 0);
ROLLBACK;
