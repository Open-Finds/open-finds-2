\set QUIET on
SET client_min_messages TO notice;

-- Rankings and comments in Discover (20270113120000).
-- 1 makes the albums. 2 is in them. 3 is a mate of 1 only, 4 a stranger, 5 a mate of 2 only.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('61610000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.shop(n text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$ SELECT jsonb_build_object('name', n, 'address', '1 A St', 'type', 'food', 'tags', '[]'::jsonb) $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
CREATE FUNCTION pg_temp.seen() RETURNS bigint LANGUAGE plpgsql AS $$ DECLARE n bigint; BEGIN EXECUTE 'SELECT count(*) FROM album_ranked' INTO n; RETURN n; EXCEPTION WHEN insufficient_privilege THEN RETURN 0; END $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '61@x.com' FROM generate_series(1, 5) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'P' || n FROM generate_series(1, 5) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted'), (pg_temp.u(3), pg_temp.u(1), 'accepted'), (pg_temp.u(2), pg_temp.u(5), 'accepted');
CREATE TEMP TABLE t (open uuid, closed uuid); GRANT ALL ON t TO authenticated;
CREATE TEMP TABLE places (name text, id text); GRANT ALL ON places TO authenticated;
CREATE FUNCTION pg_temp.list(names text) RETURNS jsonb LANGUAGE sql AS $$ SELECT COALESCE(jsonb_agg(jsonb_build_object('id', (SELECT x.id FROM places x WHERE x.name = split_part(e, ':', 1)), 'tier', split_part(e, ':', 2)) ORDER BY n), '[]') FROM unnest(string_to_array(names, ',')) WITH ORDINALITY u(e, n) $$;
-- "ranking by P2 of Open: Kobo,Leaf", one a line.
CREATE FUNCTION pg_temp.news() RETURNS text LANGUAGE sql AS $$ SELECT COALESCE(string_agg(kind || ' ' || display_name || ' ' || title || ' ' || COALESCE(said, (SELECT string_agg(b->>'name', ',') FROM jsonb_array_elements(best) b)), '; ' ORDER BY kind, title, display_name), '') FROM mates_album_news() $$;

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
INSERT INTO t SELECT create_memory('Open', '', true, '{}', jsonb_build_array(pg_temp.shop('Kobo'), pg_temp.shop('Leaf')), ARRAY[pg_temp.u(2)]), create_memory('Closed', '', false, '{}', jsonb_build_array(pg_temp.shop('Den')), ARRAY[pg_temp.u(2)]);
INSERT INTO places SELECT s->>'name', s->>'id' FROM my_memories() m, jsonb_array_elements(m.stops) s WHERE m.title IN ('Open', 'Closed');
SELECT set_album_lists(open, true, true), set_album_lists(closed, true, true) FROM t;
SELECT save_album_ranks(open, pg_temp.list('Leaf:S')) FROM t;
SELECT pg_temp.be(3);
SELECT rep('N1 a ranking made with its album is not news of its own', pg_temp.news() = '');

SELECT pg_temp.be(2);
SELECT save_album_ranks(open, pg_temp.list('Kobo:S,Leaf:B')), save_album_ranks(closed, pg_temp.list('Den:A')) FROM t;
INSERT INTO friend_post_comments (post_id, body) SELECT open, 'First' FROM t;
SELECT rep('N2 my own is never news to me', pg_temp.news() = '');
SELECT pg_temp.be(1);
SELECT rep('N3 whoever made them hears from their mate: best first, both albums', pg_temp.news() = 'comment P2 Open First; ranking P2 Closed Den; ranking P2 Open Kobo,Leaf');
SELECT pg_temp.be(3);
SELECT rep('N4 a mate of the maker hears nothing from someone who is not their own mate', pg_temp.news() = '');
SELECT pg_temp.be(5);
SELECT rep('N5 a mate of someone in it cannot see the album, so nothing', pg_temp.news() = '');
SELECT pg_temp.be(4);
SELECT rep('N6 nor a stranger', pg_temp.news() = '');

SELECT pg_temp.be(1);
RESET ROLE;
UPDATE friend_posts SET created_at = now() - interval '2 days' WHERE id IN (SELECT open FROM t UNION SELECT closed FROM t);
UPDATE friend_post_comments SET created_at = now() - interval '1 hour' WHERE post_id = (SELECT open FROM t);
SET LOCAL ROLE authenticated;
SELECT save_album_ranks(open, pg_temp.list('Leaf:S,Kobo:A')), save_album_ranks(closed, pg_temp.list('Den:S')) FROM t;
INSERT INTO friend_post_comments (post_id, body) SELECT open, 'Second' FROM t;
SELECT pg_temp.be(3);
SELECT rep('N7 the maker''s own ranking and comment, on the open album only', pg_temp.news() = 'comment P1 Open Second; ranking P1 Open Leaf,Kobo');
SELECT rep('N8 it says who made it, and that I am not in it', (SELECT bool_and(maker = 'P1' AND NOT is_member AND tiers) FROM mates_album_news()) AND (SELECT places FROM mates_album_news() WHERE kind = 'ranking') = 2);
-- Earlier files in this suite grant every table to authenticated: the row rules alone must be enough.
SELECT pg_temp.try('DELETE FROM album_ranked'), pg_temp.try('UPDATE album_ranked SET at = now() + interval ''1 day''');
SELECT rep('N9 the times cannot be read or changed directly', pg_temp.try('INSERT INTO album_ranked (post_id, user_id) SELECT open, pg_temp.u(3) FROM t') = '42501' AND pg_temp.seen() = 0);
RESET ROLE;
SELECT rep('N9b and none were', (SELECT count(*) FROM album_ranked r, t WHERE r.post_id IN (t.open, t.closed) AND r.at <= now()) = 4);
SET LOCAL ROLE authenticated;

SELECT pg_temp.be(1);
SELECT set_album_lists(open, false, false), save_album_ranks(closed, '[]') FROM t;
SELECT pg_temp.be(3);
SELECT rep('N10 not while the rankings are off', pg_temp.news() = 'comment P1 Open Second');
SELECT pg_temp.be(2);
SELECT rep('N11 an emptied ranking is gone', pg_temp.news() = 'comment P1 Open Second');
SELECT pg_temp.be(3);
SELECT report_friend_post(open) FROM t;
SELECT rep('N12 nothing from an album I reported', pg_temp.news() = '');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT rep('N13 signed out: no', pg_temp.try('SELECT * FROM mates_album_news()') = '42501');
ROLLBACK;
