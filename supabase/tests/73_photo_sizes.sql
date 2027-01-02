\set QUIET on
SET client_min_messages TO notice;

-- Photo sizes (20270127120000). 1 made the album, 2 is in it, 3 is a friend who is not.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('73730000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.file(n int, k int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT pg_temp.u(n) || '/eeeeeeee-0000-4000-8000-0000000000' || lpad(k::text, 2, '0') || '.jpg' $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '73@x.com' FROM generate_series(1, 3) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'P' || n FROM generate_series(1, 3) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted'), (pg_temp.u(3), pg_temp.u(1), 'accepted');
CREATE TEMP TABLE t (id uuid, other uuid); GRANT ALL ON t TO authenticated;
CREATE TEMP TABLE pics (k int, id uuid); GRANT ALL ON pics TO authenticated;
CREATE FUNCTION pg_temp.pic(n int) RETURNS text LANGUAGE sql AS $$ SELECT id::text FROM pics WHERE k = n $$;
CREATE FUNCTION pg_temp.sizes() RETURNS text LANGUAGE sql AS $$ SELECT COALESCE(string_agg(k || s.size, ' ' ORDER BY k), '') FROM t, album_photo_sizes(t.id) s JOIN pics ON pics.id = s.photo_id $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
INSERT INTO t SELECT create_memory('Sizes', '', false, ARRAY[pg_temp.file(1, 1), pg_temp.file(1, 2), pg_temp.file(1, 3)], '[]', ARRAY[pg_temp.u(2)]), create_memory('Other', '', false, ARRAY[pg_temp.file(1, 7)], '[]', '{}');
INSERT INTO pics SELECT substring(p.photo from '(\d\d)\.jpg$')::int, p.id FROM t, album_photos(t.id) p UNION ALL SELECT 7, p.id FROM t, album_photos(t.other) p;

SELECT rep('Z1 nothing is chosen at first', pg_temp.sizes() = '');
SELECT set_photo_sizes((SELECT id FROM t), jsonb_build_object(pg_temp.pic(1), 'tall', pg_temp.pic(2), 'strip'));
SELECT rep('Z2 the maker chooses, several at once', pg_temp.sizes() = '1tall 2strip');
SELECT set_photo_sizes((SELECT id FROM t), jsonb_build_object(pg_temp.pic(1), 'full'));
SELECT rep('Z3 changing one leaves the rest', pg_temp.sizes() = '1full 2strip');
SELECT set_photo_sizes((SELECT id FROM t), jsonb_build_object(pg_temp.pic(2), NULL));
SELECT rep('Z4 null lets the app arrange it again', pg_temp.sizes() = '1full');
SELECT rep('Z5 there are only six sizes', pg_temp.try(format('SELECT set_photo_sizes(%L, %L)', (SELECT id FROM t), jsonb_build_object(pg_temp.pic(1), 'huge'))) = '23514');
SELECT rep('Z6 something else than a list of sizes is refused', pg_temp.try(format('SELECT set_photo_sizes(%L, %L)', (SELECT id FROM t), '[]')) = 'P0001' AND pg_temp.try(format('SELECT set_photo_sizes(%L, NULL)', (SELECT id FROM t))) = 'P0001');
SELECT set_photo_sizes((SELECT id FROM t), jsonb_build_object(pg_temp.pic(7), 'big', 'nonsense', 'big'));
SELECT rep('Z7 photos of another album do nothing', NOT EXISTS (SELECT 1 FROM t, album_photo_sizes(t.other)) AND pg_temp.sizes() = '1full');

SELECT pg_temp.be(2);
SELECT rep('Z8 someone in it sees the sizes', pg_temp.sizes() = '1full');
SELECT rep('Z9 but cannot change them', pg_temp.try(format('SELECT set_photo_sizes(%L, %L)', (SELECT id FROM t), jsonb_build_object(pg_temp.pic(1), 'small'))) = 'P0002');
SELECT pg_temp.be(3);
SELECT rep('Z10 a friend who is not in a private one sees nothing', pg_temp.sizes() = '');
SELECT rep('Z11 and cannot change it', pg_temp.try(format('SELECT set_photo_sizes(%L, %L)', (SELECT id FROM t), '{}')) = 'P0002');

SELECT pg_temp.be(1);
SELECT move_album_photos(ARRAY[pg_temp.pic(1)::uuid], (SELECT other FROM t));
SELECT rep('Z12 a photo that moves to another album starts again', NOT EXISTS (SELECT 1 FROM t, album_photo_sizes(t.other)) AND pg_temp.sizes() = '');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT rep('Z13 closed to signed-out callers', pg_temp.try('SELECT album_photo_sizes(gen_random_uuid())') = '42501' AND pg_temp.try('SELECT set_photo_sizes(gen_random_uuid(), ''{}'')') = '42501');
ROLLBACK;
