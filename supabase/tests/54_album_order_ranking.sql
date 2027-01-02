\set QUIET on
SET client_min_messages TO notice;

-- The host's photo order and ranking (20270105120000). 1 host, 2 in it, 3 a friend who is not in it.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('54540000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.file(n int, k int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT pg_temp.u(n) || '/eeeeeeee-0000-4000-8000-0000000000' || lpad(k::text, 2, '0') || '.jpg' $$;
CREATE FUNCTION pg_temp.shop(n text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$ SELECT jsonb_build_object('name', n, 'address', '1 A St', 'type', 'food', 'tags', '[]'::jsonb) $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '54@x.com' FROM generate_series(1, 3) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'P' || n FROM generate_series(1, 3) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted'), (pg_temp.u(3), pg_temp.u(1), 'accepted');
CREATE TEMP TABLE t (id uuid, other uuid); GRANT ALL ON t TO authenticated;
CREATE FUNCTION pg_temp.pic(k int) RETURNS uuid LANGUAGE sql AS $$ SELECT p.id FROM t, album_photos(t.id) p WHERE p.photo LIKE '%' || lpad(k::text, 2, '0') || '.jpg' $$;
CREATE FUNCTION pg_temp.place(n text) RETURNS text LANGUAGE sql AS $$ SELECT s->>'id' FROM my_memories() m, jsonb_array_elements(m.stops) s WHERE m.title = 'Matcha' AND s->>'name' = n $$;
CREATE FUNCTION pg_temp.shown() RETURNS text LANGUAGE sql AS $$ SELECT string_agg(ltrim(substring(e->>'photo' from '(\d\d)\.jpg$'), '0'), '' ORDER BY n) FROM my_memories() m, jsonb_array_elements(m.album) WITH ORDINALITY a(e, n) WHERE m.title = 'Matcha' $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
INSERT INTO t SELECT create_memory('Matcha', '', false, ARRAY[pg_temp.file(1, 1), pg_temp.file(1, 2), pg_temp.file(1, 3)], jsonb_build_array(pg_temp.shop('Kobo'), pg_temp.shop('Leaf'), pg_temp.shop('Whisk')), ARRAY[pg_temp.u(2)]),
  create_memory('Other', '', false, ARRAY[pg_temp.file(1, 7)], '[]', '{}');

SELECT set_album_order((SELECT id FROM t), ARRAY[pg_temp.pic(3), pg_temp.pic(1), pg_temp.pic(2)]);
SELECT rep('O1 the host''s order shows', pg_temp.shown() = '312');
SELECT rep('O2 and the first one is the cover', (SELECT photos[1] = pg_temp.file(1, 3) FROM my_memories() WHERE title = 'Matcha'));
SELECT add_memory_photos((SELECT id FROM t), ARRAY[pg_temp.file(1, 4)]);
SELECT rep('O3 a new photo goes last', pg_temp.shown() = '3124');
SELECT set_album_order((SELECT id FROM t), ARRAY[pg_temp.pic(1), pg_temp.pic(3), pg_temp.pic(1), gen_random_uuid(), (SELECT p.id FROM album_photos((SELECT other FROM t)) p)]);
SELECT rep('O4 photos left out stay put; repeats, strangers and other albums'' photos do nothing', pg_temp.shown() = '1324');

SELECT rep('R1 an album is not ranked until the host says so', album_ranking((SELECT id FROM t)) IS NULL);
SELECT set_album_ranking((SELECT id FROM t), true, jsonb_build_array(jsonb_build_object('id', pg_temp.place('Whisk'), 'tier', 'S'), jsonb_build_object('id', pg_temp.place('Kobo'), 'tier', 'S'), jsonb_build_object('id', gen_random_uuid(), 'tier', 'A')));
SELECT rep('R2 best first, only this album''s places, the rest not ranked', album_ranking((SELECT id FROM t)) = jsonb_build_array(jsonb_build_object('id', pg_temp.place('Whisk'), 'tier', 'S'), jsonb_build_object('id', pg_temp.place('Kobo'), 'tier', 'S')));
SELECT rep('R3 there is no E', pg_temp.try(format('SELECT set_album_ranking(%L, true, %L)', (SELECT id FROM t), jsonb_build_array(jsonb_build_object('id', pg_temp.place('Leaf'), 'tier', 'E')))) = '23514');

SELECT pg_temp.be(2);
SELECT rep('R4 someone in it sees the ranking', jsonb_array_length(album_ranking((SELECT id FROM t))) = 2);
SELECT rep('R5 but cannot change it, turn it off, or move photos', pg_temp.try(format('SELECT set_album_ranking(%L, true, %L)', (SELECT id FROM t), '[]')) = 'P0002'
  AND pg_temp.try(format('SELECT set_album_ranking(%L, false)', (SELECT id FROM t))) = 'P0002' AND pg_temp.try(format('SELECT set_album_order(%L, %L)', (SELECT id FROM t), '{}')) = 'P0002');
SELECT pg_temp.be(3);
SELECT rep('R6 a friend who is not in it sees nothing of a private one', album_ranking((SELECT id FROM t)) IS NULL);

SELECT pg_temp.be(1);
SELECT set_album_ranking((SELECT id FROM t), false);
SELECT rep('R7 off again', album_ranking((SELECT id FROM t)) IS NULL);
SELECT set_album_ranking((SELECT id FROM t), true);
SELECT rep('R8 and the list is still there when it comes back', jsonb_array_length(album_ranking((SELECT id FROM t))) = 2);
RESET ROLE;
SET LOCAL ROLE anon;
SELECT rep('R9 closed to signed-out callers', pg_temp.try('SELECT album_ranking(gen_random_uuid())') = '42501' AND pg_temp.try('SELECT set_album_ranking(gen_random_uuid(), true)') = '42501' AND pg_temp.try('SELECT set_album_order(gen_random_uuid(), ''{}'')') = '42501');
ROLLBACK;
