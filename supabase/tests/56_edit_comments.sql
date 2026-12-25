\set QUIET on
SET client_min_messages TO notice;

-- Editing a comment (20270107120000). 1 host, 2 in it, 3 a friend who is not in it.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('56560000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.file(n int, k int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT pg_temp.u(n) || '/eeeeeeee-0000-4000-8000-0000000000' || lpad(k::text, 2, '0') || '.jpg' $$;
CREATE FUNCTION pg_temp.shop(n text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$ SELECT jsonb_build_object('name', n, 'address', '1 A St', 'type', 'food', 'tags', '[]'::jsonb) $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '56@x.com' FROM generate_series(1, 3) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'P' || n FROM generate_series(1, 3) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted'), (pg_temp.u(3), pg_temp.u(1), 'accepted');
CREATE TEMP TABLE t (id uuid, other uuid); GRANT ALL ON t TO authenticated;
CREATE FUNCTION pg_temp.pic(k int) RETURNS uuid LANGUAGE sql AS $$ SELECT p.id FROM t, album_photos(t.id) p WHERE p.photo LIKE '%' || lpad(k::text, 2, '0') || '.jpg' $$;
CREATE FUNCTION pg_temp.edit(b text) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.try(format('SELECT edit_friend_comment(%L, %L)', current_setting('x.c'), b)) $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
INSERT INTO t SELECT create_memory('Matcha', '', false, ARRAY[pg_temp.file(1, 1)], '[]', ARRAY[pg_temp.u(2)]), NULL;
SELECT pg_temp.be(2);
INSERT INTO friend_post_comments (post_id, body, photo_id) VALUES ((SELECT id FROM t), 'Best machta', pg_temp.pic(1));
INSERT INTO friend_post_comments (post_id, body) VALUES ((SELECT id FROM t), 'On the album');
SELECT set_config('x.c', (SELECT id::text FROM photo_comments(pg_temp.pic(1))), true);
SELECT rep('C1 a new comment is not edited', (SELECT NOT edited FROM photo_comments(pg_temp.pic(1))) AND (SELECT NOT edited FROM post_comments((SELECT id FROM t))));
SELECT edit_friend_comment(current_setting('x.c')::uuid, '  Best matcha ');
SELECT rep('C2 I can edit my own', (SELECT body = 'Best matcha' AND edited FROM photo_comments(pg_temp.pic(1))));
SELECT rep('C3 not to nothing, and not too long', pg_temp.edit('  ') = '23514' AND pg_temp.edit(repeat('x', 301)) = '23514');
-- 01_write_policies gives every table's rights here; the missing policy still stops it. On the real thing there is no UPDATE right either.
SELECT pg_temp.try('UPDATE friend_post_comments SET body = ''x''');
SELECT rep('C4 and not around the function', (SELECT body = 'Best matcha' FROM photo_comments(pg_temp.pic(1))) AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'friend_post_comments' AND cmd IN ('UPDATE', 'ALL')));
SELECT pg_temp.be(1);
SELECT rep('C5 the host cannot put words in someone''s mouth, and sees it was edited', pg_temp.edit('I love the host') = 'P0002' AND (SELECT body = 'Best matcha' AND edited AND can_delete FROM photo_comments(pg_temp.pic(1))));
SELECT set_memory_people((SELECT id FROM t), '{}');
SELECT pg_temp.be(2);
SELECT rep('C6 not once I am out of the album', pg_temp.edit('Too late') = 'P0002');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT rep('C7 closed to signed-out callers', pg_temp.edit('Hi') = '42501' AND pg_temp.try('SELECT * FROM post_comments(gen_random_uuid())') = '42501' AND pg_temp.try('SELECT * FROM photo_comments(gen_random_uuid())') = '42501');
ROLLBACK;
