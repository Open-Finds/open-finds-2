\set QUIET on
SET client_min_messages TO notice;

-- Mates tagged on photos, and what the album cards say (20270109120000). 1 host, 2 and 4 in it, 3 a friend who is not in it.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('58580000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.file(n int, k int) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT pg_temp.u(n) || '/58580000-0000-4000-9000-00000000000' || k || '.jpg' $$;
CREATE FUNCTION pg_temp.shop(n text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$ SELECT jsonb_build_object('name', n, 'address', '1 A St', 'type', 'food', 'tags', '[]'::jsonb) $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '58@x.com' FROM generate_series(1, 4) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'P' || n FROM generate_series(1, 4) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted'), (pg_temp.u(3), pg_temp.u(1), 'accepted'), (pg_temp.u(1), pg_temp.u(4), 'accepted');
INSERT INTO storage.objects (bucket_id, name) SELECT 'post-photos', pg_temp.file(n, k) FROM (VALUES (1, 1), (1, 2), (2, 3)) f(n, k) ON CONFLICT DO NOTHING;
CREATE TEMP TABLE t (id uuid); GRANT ALL ON t TO authenticated;
CREATE TEMP TABLE shots (k int, id uuid); GRANT ALL ON shots TO authenticated;
CREATE FUNCTION pg_temp.tag(k int, n int, o boolean) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.try(format('SELECT tag_photo_mate(%L, %L, %L)', (SELECT s.id FROM shots s WHERE s.k = $1), pg_temp.u($2), $3)) $$;
/** Who is on photo k: '1,2'. */
CREATE FUNCTION pg_temp.on_photo(k int) RETURNS text LANGUAGE sql AS $$ SELECT string_agg(right(x::text, 1), ',' ORDER BY x) FROM album_people((SELECT t.id FROM t)) a, unnest(a.people) x WHERE a.photo_id = (SELECT s.id FROM shots s WHERE s.k = $1) $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
INSERT INTO t SELECT create_memory('Epik', '', false, ARRAY[pg_temp.file(1, 1), pg_temp.file(1, 2)], jsonb_build_array(pg_temp.shop('Kobo'), pg_temp.shop('Leaf')), ARRAY[pg_temp.u(2), pg_temp.u(4)]);
SELECT pg_temp.be(2); SELECT add_memory_photos((SELECT id FROM t), ARRAY[pg_temp.file(2, 3)]);
INSERT INTO shots SELECT substr(a.photo, 73, 1)::int, a.id FROM album_photos((SELECT id FROM t)) a;
SELECT rep('T1 three photos, nobody on them', (SELECT count(*) FROM shots WHERE k IN (1, 2, 3)) = 3 AND NOT EXISTS (SELECT 1 FROM album_people((SELECT id FROM t))));
SELECT rep('T2 anyone in it tags anyone in it, on anyone''s photo', pg_temp.tag(1, 4, true) = 'ok' AND pg_temp.tag(1, 1, true) = 'ok' AND pg_temp.tag(3, 2, true) = 'ok');
SELECT rep('T3 twice is once', pg_temp.tag(1, 4, true) = 'ok' AND pg_temp.on_photo(1) = '1,4');
SELECT rep('T4 only people in the album', pg_temp.tag(1, 3, true) = 'P0001' AND pg_temp.try(format('SELECT tag_photo_mate(%L, NULL, true)', (SELECT id FROM shots WHERE k = 1))) = 'P0001');
SELECT rep('T5 the table itself is closed', pg_temp.try('SELECT 1 / (SELECT CASE WHEN count(*) > 0 THEN 0 ELSE 1 END FROM photo_people)') IN ('42501', 'ok') AND pg_temp.try('DELETE FROM photo_people') IN ('42501', 'ok') AND pg_temp.on_photo(1) = '1,4');
SELECT pg_temp.be(3);
SELECT rep('T6 a friend who is not in it neither sees, tags nor takes off', pg_temp.on_photo(1) IS NULL AND pg_temp.tag(1, 3, true) = 'P0002' AND pg_temp.tag(1, 4, false) = 'P0002');
SELECT pg_temp.be(1); SELECT update_memory((SELECT id FROM t), 'Epik', '', true); SELECT pg_temp.be(3);
SELECT rep('T7 shared with friends: they see who, and still change nothing', pg_temp.on_photo(1) = '1,4' AND pg_temp.tag(1, 3, true) = 'P0002' AND pg_temp.tag(1, 4, false) = 'P0002' AND NOT EXISTS (SELECT 1 FROM photos_of_me()));
SELECT pg_temp.be(4);
SELECT rep('T8 photos of me: only the ones I am on, even someone else''s', (SELECT array_agg(p.id) FROM photos_of_me() p) = ARRAY[(SELECT id FROM shots WHERE k = 1)]);
SELECT pg_temp.tag(1, 4, false);
SELECT rep('T9 my own tag comes off', pg_temp.on_photo(1) = '1' AND NOT EXISTS (SELECT 1 FROM photos_of_me()));

SELECT pg_temp.be(2); INSERT INTO friend_post_comments (post_id, body) VALUES ((SELECT id FROM t), 'What a night');
SELECT rep('T10 a card says the newest comment, and nothing about a ranking there isn''t', EXISTS (SELECT 1 FROM album_highlights() h WHERE h.post_id = (SELECT id FROM t) AND h.said_by = 'You' AND h.said = 'What a night' AND h.best IS NULL));
SELECT pg_temp.be(1);
SELECT set_album_lists((SELECT id FROM t), true, false);
SELECT move_album_photo((SELECT id FROM shots WHERE k = 2), (SELECT (s->>'id')::uuid FROM my_memories() m, jsonb_array_elements(m.stops) s WHERE m.item_id = (SELECT id FROM t) AND s->>'name' = 'Leaf'));
SELECT save_album_ranks((SELECT id FROM t), (SELECT jsonb_agg(jsonb_build_object('id', s->>'id', 'tier', CASE s->>'name' WHEN 'Leaf' THEN 'S' ELSE 'A' END)) FROM my_memories() m, jsonb_array_elements(m.stops) s WHERE m.item_id = (SELECT id FROM t)));
SELECT pg_temp.be(4);
SELECT rep('T11 the best shops first, with a photo: the maker''s list until I have one', (SELECT h.tiers AND h.best->0->>'name' = 'Leaf' AND h.best->0->>'tier' = 'S' AND h.best->0->>'photo' = pg_temp.file(1, 2) AND h.best->1->>'name' = 'Kobo' FROM album_highlights() h WHERE h.post_id = (SELECT id FROM t)));
SELECT save_album_ranks((SELECT id FROM t), (SELECT jsonb_agg(jsonb_build_object('id', s->>'id', 'tier', 'B')) FROM my_memories() m, jsonb_array_elements(m.stops) s WHERE m.item_id = (SELECT id FROM t) AND s->>'name' = 'Kobo'));
SELECT rep('T12 then my own', (SELECT jsonb_array_length(h.best) = 1 AND h.best->0->>'name' = 'Kobo' FROM album_highlights() h WHERE h.post_id = (SELECT id FROM t)));
SELECT pg_temp.be(3);
SELECT rep('T13 cards are only for albums I am in', NOT EXISTS (SELECT 1 FROM album_highlights()));

SELECT pg_temp.be(1); SELECT pg_temp.tag(2, 2, true); SELECT pg_temp.tag(2, 4, true);
SELECT set_memory_people((SELECT id FROM t), ARRAY[pg_temp.u(4)]);
SELECT rep('T14 someone taken out is no longer on the photos', pg_temp.on_photo(2) = '4');
SELECT pg_temp.be(2);
SELECT rep('T15 and sees no photos of them from it', NOT EXISTS (SELECT 1 FROM photos_of_me()) AND pg_temp.tag(2, 4, false) = 'P0002');
SELECT pg_temp.be(4); SELECT leave_memory((SELECT id FROM t)); SELECT pg_temp.be(1); SELECT set_memory_people((SELECT id FROM t), ARRAY[pg_temp.u(2), pg_temp.u(4)]);
SELECT rep('T16 leaving takes my tags for good, being taken out does not', pg_temp.on_photo(2) = '2');
SELECT remove_memory_item((SELECT id FROM shots WHERE k = 2));
SELECT rep('T17 a photo that is removed takes its tags', pg_temp.on_photo(2) IS NULL AND pg_temp.tag(2, 2, true) = 'P0002');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT rep('T18 closed to signed-out callers', pg_temp.try('SELECT * FROM album_people(gen_random_uuid())') = '42501' AND pg_temp.try('SELECT tag_photo_mate(gen_random_uuid(), gen_random_uuid(), true)') = '42501' AND pg_temp.try('SELECT * FROM photos_of_me()') = '42501' AND pg_temp.try('SELECT * FROM album_highlights()') = '42501');
ROLLBACK;
