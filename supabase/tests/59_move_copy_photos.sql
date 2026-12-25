\set QUIET on
SET client_min_messages TO notice;

-- My photos to another album (20270111120000). 1 me; 2 in both albums; 4 only in the first; 3 a friend in neither.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('59590000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.file(n int, k int, e text DEFAULT 'jpg') RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT pg_temp.u(n) || '/59590000-0000-4000-9000-0000000000' || lpad(k::text, 2, '0') || '.' || e $$;
CREATE FUNCTION pg_temp.shop(n text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$ SELECT jsonb_build_object('name', n, 'address', '1 A St', 'type', 'food', 'tags', '[]'::jsonb) $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '59@x.com' FROM generate_series(1, 4) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'P' || n FROM generate_series(1, 4) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) SELECT pg_temp.u(1), pg_temp.u(n), 'accepted' FROM generate_series(2, 4) n;
CREATE TEMP TABLE t (k text, id uuid); GRANT ALL ON t TO authenticated;
CREATE TEMP TABLE shots (k int, id uuid); GRANT ALL ON shots TO authenticated;
CREATE FUNCTION pg_temp.al(n text) RETURNS uuid LANGUAGE sql AS $$ SELECT t.id FROM t WHERE t.k = n $$;
CREATE FUNCTION pg_temp.shot(n int) RETURNS uuid LANGUAGE sql AS $$ SELECT s.id FROM shots s WHERE s.k = n $$;
/** The photos of an album in order, each with its place: '1:Kobo,2:-'. */
CREATE FUNCTION pg_temp.has(n text) RETURNS text LANGUAGE sql AS $$ SELECT string_agg(ltrim(substr(split_part(a.photo, '/', 2), 35, 2), '0') || ':' || COALESCE(a.place_name, '-'), ',' ORDER BY a.o) FROM (SELECT x.*, row_number() OVER () AS o FROM album_photos(pg_temp.al(n)) x) a $$;
CREATE FUNCTION pg_temp.move(ks int[], n text) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.try(format('SELECT move_album_photos(%L::uuid[], %L)', ARRAY(SELECT pg_temp.shot(k) FROM unnest(ks) k), pg_temp.al(n))) $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
INSERT INTO t SELECT 'A', create_memory('Raves', '', false, ARRAY[pg_temp.file(1, 1), pg_temp.file(1, 2), pg_temp.file(1, 3)], jsonb_build_array(pg_temp.shop('Epik')), ARRAY[pg_temp.u(2), pg_temp.u(4)]);
INSERT INTO t SELECT 'B', create_memory('Best of', '', false, ARRAY[pg_temp.file(1, 7)], '[]', ARRAY[pg_temp.u(2)]);
SELECT pg_temp.be(2); SELECT add_memory_photos(pg_temp.al('A'), ARRAY[pg_temp.file(2, 5)]);
INSERT INTO shots SELECT ltrim(substr(split_part(a.photo, '/', 2), 35, 2), '0')::int, a.id FROM album_photos(pg_temp.al('A')) a;
SELECT pg_temp.be(1);
SELECT describe_album_photos(ARRAY[pg_temp.file(1, 1)], ARRAY['2026-12-01T10:00Z'::timestamptz]);
SELECT tag_album_photo(pg_temp.shot(1), pg_temp.shop('Epik'));
SELECT rep('W1 a place on one photo stays off the others, even with a second place', pg_temp.has('A') = '1:Epik,2:-,3:-,5:-');
SELECT add_memory_place(pg_temp.al('A'), pg_temp.shop('Second'));
SELECT rep('W2 and a new place changes no photo', pg_temp.has('A') = '1:Epik,2:-,3:-,5:-');
SELECT tag_photo_mate(pg_temp.shot(1), pg_temp.u(n), true) FROM unnest(ARRAY[1, 2, 4]) n;
SELECT pg_temp.be(n), set_photo_liked(pg_temp.shot(1), true) FROM unnest(ARRAY[2, 4]) n;
SELECT pg_temp.be(2); INSERT INTO friend_post_comments (post_id, body, photo_id) VALUES (pg_temp.al('A'), 'From both', pg_temp.shot(1));
SELECT pg_temp.be(4); INSERT INTO friend_post_comments (post_id, body, photo_id) VALUES (pg_temp.al('A'), 'Only for the first', pg_temp.shot(1));

SELECT rep('W3 someone not in the other album cannot move into it', pg_temp.move(ARRAY[2], 'B') = 'P0002');
SELECT pg_temp.be(2);
SELECT rep('W4 nobody moves a photo that isn''t theirs', pg_temp.move(ARRAY[1], 'B') = 'P0002');
SELECT pg_temp.be(1);
SELECT rep('W5 not even whoever made the album; and then none of them move', pg_temp.move(ARRAY[2, 5], 'B') = 'P0002' AND pg_temp.has('B') = '7:-');
SELECT rep('W6 they move together, after the ones there, with their place', pg_temp.move(ARRAY[3, 1], 'B') = 'ok' AND pg_temp.has('B') = '7:-,1:Epik,3:-' AND pg_temp.has('A') = '2:-,5:-');
SELECT rep('W7 with the day, and what people in both said and loved', (SELECT taken_at = '2026-12-01T10:00Z' AND comments = 1 AND said = 'From both' AND likes = 1 FROM album_photos(pg_temp.al('B')) WHERE id = pg_temp.shot(1)));
SELECT rep('W8 and only their tags', (SELECT array_agg(right(x::text, 1) ORDER BY x) FROM album_people(pg_temp.al('B')) a, unnest(a.people) x) = ARRAY['1', '2']);
SELECT rep('W9 already there: nothing happens', move_album_photos(ARRAY[pg_temp.shot(1)], pg_temp.al('B')) = 0 AND pg_temp.has('B') = '7:-,1:Epik,3:-');
SELECT rep('W10 the first album keeps its places', (SELECT jsonb_array_length(stops) = 2 FROM my_memories() WHERE title = 'Raves'));
RESET ROLE;
SELECT rep('W11 nothing left behind points at the first album', NOT EXISTS (SELECT 1 FROM friend_post_comments c JOIN memory_photos ph ON ph.id = c.photo_id WHERE c.post_id <> ph.post_id)
  AND NOT EXISTS (SELECT 1 FROM memory_photos ph JOIN memory_places pl ON pl.id = ph.place_id WHERE pl.post_id <> ph.post_id));
SELECT rep('W12 the others hear of it once', (SELECT count(*) = 1 FROM notifications WHERE user_id = pg_temp.u(2) AND type = 'memory_photos' AND data->>'post_id' = pg_temp.al('B')::text));
SET LOCAL ROLE authenticated;

SELECT rep('W13 a copy: a file of its own, same day and place, nothing said', pg_temp.try(format('SELECT copy_album_photos(%L::uuid[], %L::text[], %L)', ARRAY[pg_temp.shot(1)], ARRAY[pg_temp.file(1, 11)], pg_temp.al('A'))) = 'ok'
  AND pg_temp.has('A') = '2:-,5:-,11:Epik' AND pg_temp.has('B') = '7:-,1:Epik,3:-');
SELECT rep('W14', (SELECT taken_at = '2026-12-01T10:00Z' AND comments = 0 AND likes = 0 FROM album_photos(pg_temp.al('A')) WHERE photo = pg_temp.file(1, 11)));
SELECT rep('W15 not of someone else''s photo, not with someone else''s file, not with the same file', pg_temp.try(format('SELECT copy_album_photos(%L::uuid[], %L::text[], %L)', ARRAY[pg_temp.shot(5)], ARRAY[pg_temp.file(1, 12)], pg_temp.al('B'))) = 'P0002'
  AND pg_temp.try(format('SELECT copy_album_photos(%L::uuid[], %L::text[], %L)', ARRAY[pg_temp.shot(1)], ARRAY[pg_temp.file(2, 12)], pg_temp.al('A'))) = '23514'
  AND pg_temp.try(format('SELECT copy_album_photos(%L::uuid[], %L::text[], %L)', ARRAY[pg_temp.shot(1)], ARRAY[pg_temp.file(1, 1)], pg_temp.al('A'))) = '23505');
SELECT add_memory_photos(pg_temp.al('B'), ARRAY(SELECT pg_temp.file(1, k) FROM generate_series(20, 66) k));
SELECT rep('W16 fifty in an album, moved or copied', pg_temp.move(ARRAY[2], 'B') = 'P0001' AND pg_temp.try(format('SELECT copy_album_photos(%L::uuid[], %L::text[], %L)', ARRAY[pg_temp.shot(2)], ARRAY[pg_temp.file(1, 12)], pg_temp.al('B'))) = 'P0001');
INSERT INTO t SELECT 'C', create_memory('Clips', '', false, ARRAY(SELECT pg_temp.file(1, k, 'mp4') FROM generate_series(71, 75) k), '[]', '{}');
SELECT add_memory_photos(pg_temp.al('A'), ARRAY[pg_temp.file(1, 76, 'mp4')]);
INSERT INTO shots SELECT 76, a.id FROM album_photos(pg_temp.al('A')) a WHERE a.photo = pg_temp.file(1, 76, 'mp4');
SELECT rep('W17 five videos of mine; a photo still fits', pg_temp.move(ARRAY[76], 'C') = 'P0001' AND pg_temp.move(ARRAY[2], 'C') = 'ok');
SELECT rep('W18 the helper is not for the app', pg_temp.try(format('SELECT place_in_album(%L, %L)', pg_temp.al('A'), pg_temp.shop('X'))) = '42501');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT rep('W19 closed to signed-out callers', pg_temp.try('SELECT move_album_photos(ARRAY[gen_random_uuid()], gen_random_uuid())') = '42501' AND pg_temp.try('SELECT copy_album_photos(ARRAY[gen_random_uuid()], ARRAY[''x''], gen_random_uuid())') = '42501');
ROLLBACK;
