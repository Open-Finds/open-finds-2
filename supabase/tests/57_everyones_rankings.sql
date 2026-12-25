\set QUIET on
SET client_min_messages TO notice;

-- Everyone's own ranking (20270108120000). 1 host, 2 and 4 in it, 3 a friend who is not in it.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('57570000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.shop(n text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$ SELECT jsonb_build_object('name', n, 'address', '1 A St', 'type', 'food', 'tags', '[]'::jsonb) $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '57@x.com' FROM generate_series(1, 4) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'P' || n FROM generate_series(1, 4) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted'), (pg_temp.u(3), pg_temp.u(1), 'accepted'), (pg_temp.u(1), pg_temp.u(4), 'accepted');
CREATE TEMP TABLE t (id uuid); GRANT ALL ON t TO authenticated;
CREATE TEMP TABLE places (name text, id text); GRANT ALL ON places TO authenticated;
CREATE FUNCTION pg_temp.list(names text) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_agg(jsonb_build_object('id', (SELECT x.id FROM places x WHERE x.name = split_part(e, ':', 1)), 'tier', split_part(e, ':', 2)) ORDER BY n) FROM unnest(string_to_array(names, ',')) WITH ORDINALITY u(e, n) $$;
CREATE FUNCTION pg_temp.of(n int) RETURNS text LANGUAGE sql AS $$ SELECT string_agg((SELECT x.name FROM places x WHERE x.id = r->>'id') || ':' || (r->>'tier'), ',' ORDER BY k)
  FROM jsonb_array_elements(album_rankings((SELECT id FROM t))->'lists') l, jsonb_array_elements(l->'list') WITH ORDINALITY a(r, k) WHERE l->>'id' = pg_temp.u(n)::text $$;
CREATE FUNCTION pg_temp.save(names text) RETURNS text LANGUAGE sql AS $$ SELECT pg_temp.try(format('SELECT save_album_ranks(%L, %L)', (SELECT id FROM t), pg_temp.list(names))) $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
INSERT INTO t SELECT create_memory('Matcha', '', false, '{}', jsonb_build_array(pg_temp.shop('Kobo'), pg_temp.shop('Leaf'), pg_temp.shop('Whisk')), ARRAY[pg_temp.u(2), pg_temp.u(4)]);
INSERT INTO places SELECT s->>'name', s->>'id' FROM my_memories() m, jsonb_array_elements(m.stops) s WHERE m.title = 'Matcha';
SELECT rep('E1 nothing until the host turns a list on', album_rankings((SELECT id FROM t)) IS NULL);
SELECT set_album_lists((SELECT id FROM t), false, true);
SELECT rep('E2 only the number list', album_rankings((SELECT id FROM t)) = '{"tiers": false, "numbers": true, "lists": []}');
SELECT pg_temp.save('Kobo:S,Leaf:A');
SELECT pg_temp.be(2);
SELECT rep('E3 a mate saves their own', pg_temp.save('Leaf:S,Whisk:S,Kobo:D') = 'ok');
SELECT rep('E4 and nobody''s changes', pg_temp.of(1) = 'Kobo:S,Leaf:A' AND pg_temp.of(2) = 'Leaf:S,Whisk:S,Kobo:D');
SELECT rep('E5 there is no E', pg_temp.save('Leaf:E') = '23514');
SELECT rep('E6 what could not be saved leaves it as it was', pg_temp.of(2) = 'Leaf:S,Whisk:S,Kobo:D');
SELECT rep('E7 a mate cannot turn a list on or off', pg_temp.try(format('SELECT set_album_lists(%L, true, true)', (SELECT id FROM t))) = 'P0002');
SELECT rep('E8 other albums'' places are left out', pg_temp.try(format('SELECT save_album_ranks(%L, %L)', (SELECT id FROM t), pg_temp.list('Leaf:S,Whisk:S,Kobo:D') || jsonb_build_object('id', gen_random_uuid(), 'tier', 'S'))) = 'ok' AND pg_temp.of(2) = 'Leaf:S,Whisk:S,Kobo:D');
SELECT rep('E9 older apps still see the host''s', album_ranking((SELECT id FROM t)) = pg_temp.list('Kobo:S,Leaf:A'));
-- Refused, or, where an earlier test opened every table, no rows: more than none would divide by zero.
SELECT rep('E10 the table itself is closed', pg_temp.try('SELECT 1 / (SELECT CASE WHEN count(*) > 0 THEN 0 ELSE 1 END FROM album_ranks)') IN ('42501', 'ok') AND pg_temp.try('DELETE FROM album_ranks') IN ('42501', 'ok') AND pg_temp.of(2) IS NOT NULL);
SELECT pg_temp.be(3);
SELECT rep('E11 a friend who is not in it neither sees nor ranks', album_rankings((SELECT id FROM t)) IS NULL AND pg_temp.save('Leaf:S') = 'P0002');
SELECT pg_temp.be(1); SELECT update_memory((SELECT id FROM t), 'Matcha', '', true); SELECT pg_temp.be(3);
SELECT rep('E12 shared with friends: they see everyone''s, and still rank nothing', jsonb_array_length(album_rankings((SELECT id FROM t))->'lists') = 2 AND pg_temp.save('Leaf:S') = 'P0002');

SELECT pg_temp.be(4); SELECT pg_temp.save('Whisk:A'); SELECT pg_temp.be(1);
SELECT change_memory_place((SELECT id FROM places WHERE name = 'Whisk')::uuid, pg_temp.shop('Leaf'));
SELECT rep('E13 two shops become one: a rank moves, and one already there stays', pg_temp.of(4) = 'Leaf:A' AND pg_temp.of(2) = 'Leaf:S,Kobo:D' AND pg_temp.of(1) = 'Kobo:S,Leaf:A');
SELECT set_album_lists((SELECT id FROM t), false, false);
SELECT rep('E14 both off is not ranked', album_rankings((SELECT id FROM t)) IS NULL);
SELECT set_album_ranking((SELECT id FROM t), true);
SELECT rep('E15 an older app turning it on gets both, with every list still there', album_rankings((SELECT id FROM t))->>'tiers' = 'true' AND album_rankings((SELECT id FROM t))->>'numbers' = 'true' AND pg_temp.of(2) = 'Leaf:S,Kobo:D');
SELECT set_memory_people((SELECT id FROM t), ARRAY[pg_temp.u(4)]);
SELECT rep('E16 someone taken out is not in the ranking', pg_temp.of(2) IS NULL AND pg_temp.of(4) = 'Leaf:A');
SELECT set_memory_people((SELECT id FROM t), ARRAY[pg_temp.u(2), pg_temp.u(4)]);
SELECT rep('E17 and back with their list', pg_temp.of(2) = 'Leaf:S,Kobo:D');
SELECT pg_temp.be(4); SELECT leave_memory((SELECT id FROM t)); SELECT pg_temp.be(1); SELECT set_memory_people((SELECT id FROM t), ARRAY[pg_temp.u(2), pg_temp.u(4)]);
SELECT rep('E18 leaving takes my list for good', pg_temp.of(4) IS NULL);
RESET ROLE;
SET LOCAL ROLE anon;
SELECT rep('E19 closed to signed-out callers', pg_temp.try('SELECT album_rankings(gen_random_uuid())') = '42501' AND pg_temp.try('SELECT save_album_ranks(gen_random_uuid(), ''[]'')') = '42501' AND pg_temp.try('SELECT set_album_lists(gen_random_uuid(), true, true)') = '42501');
ROLLBACK;
