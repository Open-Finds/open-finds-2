\set QUIET on
SET client_min_messages TO notice;

-- A shop for each photo (20270104120000). 1 maker, 2 in it, 3 a friend who is not in it.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('53530000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.file(n int, k int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT pg_temp.u(n) || '/dddddddd-0000-4000-8000-0000000000' || lpad(k::text, 2, '0') || '.jpg' $$;
CREATE FUNCTION pg_temp.shop(n text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$ SELECT jsonb_build_object('name', n, 'address', '1 A St', 'type', 'food', 'tags', '[]'::jsonb) $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '53@x.com' FROM generate_series(1, 3) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'P' || n FROM generate_series(1, 3) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted'), (pg_temp.u(3), pg_temp.u(1), 'accepted');
CREATE TEMP TABLE t (id uuid, a uuid, b uuid); GRANT ALL ON t TO authenticated;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
INSERT INTO t (id) SELECT create_memory('Matcha', '', false, ARRAY[pg_temp.file(1, 1), pg_temp.file(1, 2)], jsonb_build_array(pg_temp.shop('First')), ARRAY[pg_temp.u(2)]);
UPDATE t SET a = (SELECT p.id FROM album_photos((SELECT id FROM t)) p WHERE p.photo = pg_temp.file(1, 1)), b = (SELECT p.id FROM album_photos((SELECT id FROM t)) p WHERE p.photo = pg_temp.file(1, 2));
SELECT tag_album_photo((SELECT a FROM t), pg_temp.shop('Second'));
SELECT rep('S1 a new shop joins the album, and the photo has it', (SELECT place_name = 'Second' FROM album_photos((SELECT id FROM t)) WHERE id = (SELECT a FROM t)));
-- Since 20270110120000: a place on the album says nothing about its photos.
SELECT rep('S2 the other photo is not given the album''s first shop', (SELECT place_id IS NULL FROM album_photos((SELECT id FROM t)) WHERE id = (SELECT b FROM t)));
SELECT tag_album_photo((SELECT b FROM t), pg_temp.shop(' second '));
SELECT rep('S3 the same shop is not added twice', (SELECT jsonb_array_length(stops) = 2 FROM my_memories() WHERE title = 'Matcha') AND (SELECT count(DISTINCT place_id) = 1 FROM album_photos((SELECT id FROM t))));

CREATE TEMP TABLE e AS SELECT create_memory('Empty', '', false, ARRAY[pg_temp.file(1, 4), pg_temp.file(1, 5), pg_temp.file(1, 6)], '[]', '{}') AS id;
SELECT tag_album_photo((SELECT p.id FROM album_photos((SELECT id FROM e)) p WHERE p.photo = pg_temp.file(1, k)), pg_temp.shop('Shop' || k)) FROM generate_series(4, 5) k;
SELECT rep('S9 a photo still waiting for its shop is not given someone else''s', (SELECT count(*) = 1 FROM album_photos((SELECT id FROM e)) WHERE place_id IS NULL AND photo = pg_temp.file(1, 6)));

SELECT pg_temp.be(2);
SELECT rep('S4 someone in it cannot change the maker''s photo', pg_temp.try(format('SELECT tag_album_photo(%L, %L)', (SELECT a FROM t), pg_temp.shop('X'))) = 'P0002');
SELECT add_memory_photos((SELECT id FROM t), ARRAY[pg_temp.file(2, 3)]);
SELECT rep('S5 but can name their own', pg_temp.try(format('SELECT tag_album_photo((SELECT p.id FROM album_photos(%L) p WHERE p.is_own), %L)', (SELECT id FROM t), pg_temp.shop('Third'))) = 'ok');
SELECT pg_temp.be(3);
SELECT rep('S6 nobody outside it can', pg_temp.try(format('SELECT tag_album_photo(%L, %L)', (SELECT a FROM t), pg_temp.shop('X'))) = 'P0002');

SELECT pg_temp.be(1);
SELECT add_memory_place((SELECT id FROM t), pg_temp.shop('S' || n)) FROM generate_series(1, 47) n;
SELECT rep('S7 fifty places fit, and no more', (SELECT jsonb_array_length(stops) = 50 FROM my_memories() WHERE title = 'Matcha') AND pg_temp.try(format('SELECT add_memory_place(%L, %L)', (SELECT id FROM t), pg_temp.shop('One more'))) = 'P0001');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT rep('S8 closed to signed-out callers', pg_temp.try(format('SELECT tag_album_photo(%L, %L)', gen_random_uuid(), pg_temp.shop('X'))) = '42501');
ROLLBACK;
