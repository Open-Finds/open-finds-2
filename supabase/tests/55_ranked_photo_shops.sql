\set QUIET on
SET client_min_messages TO notice;

-- Shops in a ranked album (20270106120000). 1 host, 2 in it, 3 a friend who is not in it.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('55550000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.file(n int, k int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT pg_temp.u(n) || '/eeeeeeee-0000-4000-8000-0000000000' || lpad(k::text, 2, '0') || '.jpg' $$;
CREATE FUNCTION pg_temp.shop(n text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$ SELECT jsonb_build_object('name', n, 'address', '1 A St', 'type', 'food', 'tags', '[]'::jsonb) $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '55@x.com' FROM generate_series(1, 3) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'P' || n FROM generate_series(1, 3) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted'), (pg_temp.u(3), pg_temp.u(1), 'accepted');
CREATE TEMP TABLE t (id uuid, other uuid); GRANT ALL ON t TO authenticated;
CREATE FUNCTION pg_temp.pic(k int) RETURNS uuid LANGUAGE sql AS $$ SELECT p.id FROM t, album_photos(t.id) p WHERE p.photo LIKE '%' || lpad(k::text, 2, '0') || '.jpg' $$;
CREATE FUNCTION pg_temp.place(n text) RETURNS text LANGUAGE sql AS $$ SELECT s->>'id' FROM my_memories() m, jsonb_array_elements(m.stops) s WHERE m.title = 'Matcha' AND s->>'name' = n $$;
CREATE FUNCTION pg_temp.shops() RETURNS text LANGUAGE sql AS $$ SELECT string_agg(COALESCE((SELECT s->>'name' FROM my_memories() m, jsonb_array_elements(m.stops) s WHERE s->>'id' = p.place_id::text), '-'), ',' ORDER BY p.photo) FROM t, album_photos(t.id) p $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
INSERT INTO t SELECT create_memory('Matcha', '', false, ARRAY[pg_temp.file(1, 1), pg_temp.file(1, 2), pg_temp.file(1, 3)], jsonb_build_array(pg_temp.shop('Kobo')), ARRAY[pg_temp.u(2)]), NULL;
SELECT set_album_ranking((SELECT id FROM t), true, jsonb_build_array(jsonb_build_object('id', pg_temp.place('Kobo'), 'tier', 'S')));
SELECT tag_album_photo(pg_temp.pic(2), pg_temp.shop('Leaf'));
SELECT rep('V1 ranked: a second shop goes on its own photo, and the first on none', pg_temp.shops() = '-,Leaf,-');
SELECT tag_album_photo(pg_temp.pic(1), pg_temp.shop('Kobo'));
SELECT change_memory_place(pg_temp.place('Kobo')::uuid, pg_temp.shop('Machi'));
SELECT rep('V2 a wrong shop becomes the right one, with its photos', pg_temp.shops() = 'Machi,Leaf,-' AND pg_temp.place('Kobo') IS NULL);
SELECT rep('V3 and its spot in the ranking', album_ranking((SELECT id FROM t)) = jsonb_build_array(jsonb_build_object('id', pg_temp.place('Machi'), 'tier', 'S')));
SELECT rep('V4 one the album has already: they become one, still ranked', change_memory_place(pg_temp.place('Machi')::uuid, pg_temp.shop('Leaf'))::text = pg_temp.place('Leaf')
  );
SELECT rep('V5 with the photos of both', pg_temp.shops() = 'Leaf,Leaf,-' AND album_ranking((SELECT id FROM t)) = jsonb_build_array(jsonb_build_object('id', pg_temp.place('Leaf'), 'tier', 'S')));
SELECT set_config('x.leaf', pg_temp.place('Leaf'), true);
SELECT pg_temp.be(2);
SELECT rep('V6 someone in it cannot change a shop the host added', pg_temp.try(format('SELECT change_memory_place(%L, %L)', current_setting('x.leaf'), pg_temp.shop('Mine'))) = 'P0002');
SELECT add_memory_place((SELECT id FROM t), pg_temp.shop('Theirs'));
SELECT rep('V7 but can change one they added', pg_temp.try(format('SELECT change_memory_place(%L, %L)', pg_temp.place('Theirs'), pg_temp.shop('Fixed'))) = 'ok' AND pg_temp.place('Fixed') IS NOT NULL);
SELECT pg_temp.be(3);
SELECT rep('V8 a friend who is not in it cannot', pg_temp.try(format('SELECT change_memory_place(%L, %L)', current_setting('x.leaf'), pg_temp.shop('Mine'))) = 'P0002');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT rep('V9 closed to signed-out callers', pg_temp.try(format('SELECT change_memory_place(gen_random_uuid(), %L)', pg_temp.shop('X'))) = '42501');
ROLLBACK;
