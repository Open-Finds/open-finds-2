\set QUIET on
SET client_min_messages TO notice;

-- Outings: a titled post with one to six places (20261224120000). 1 author, 2 friend, 3 stranger, 4 admin.
BEGIN;
INSERT INTO auth.users (id, email) SELECT ('42420000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '42@x.com' FROM generate_series(1, 4) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT ('42420000-0000-4000-8000-00000000000' || n)::uuid, 'O' || n FROM generate_series(1, 4) n
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
UPDATE profiles SET role = 'admin' WHERE id = '42420000-0000-4000-8000-000000000004';
INSERT INTO friendships (requester_id, addressee_id, status) VALUES ('42420000-0000-4000-8000-000000000001', '42420000-0000-4000-8000-000000000002', 'accepted');
INSERT INTO saved_venues (name, address, type, user_id) VALUES ('book shop ', '2 King St', 'activity', '42420000-0000-4000-8000-000000000002');

CREATE FUNCTION pg_temp.stop(p_name text, p_address text, p_more jsonb DEFAULT '{}') RETURNS jsonb LANGUAGE sql AS
$$ SELECT jsonb_build_object('name', p_name, 'address', p_address, 'type', 'food', 'tags', '[]'::jsonb) || p_more $$;
-- True when the database refuses the outing.
CREATE FUNCTION pg_temp.refused(p_title text, p_body text, p_stops jsonb) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO friend_posts (title, body, name, address, type, stops, needs_sharing) VALUES (p_title, p_body, 'Ramen', '1 King St', 'food', p_stops, false);
  RETURN false;
EXCEPTION WHEN check_violation THEN RETURN true; END $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '42420000-0000-4000-8000-000000000001', true);
INSERT INTO friend_posts (title, body, name, address, type, stops, needs_sharing) VALUES ('Saturday in Newtown', 'We only meant to get dinner.', 'Ramen', '1 King St', 'food',
  jsonb_build_array(pg_temp.stop('Ramen', '1 King St', '{"note":"Get the spicy one","tags":["specialty:ramen","my private tag"],"venue_id":"42420000-0000-4000-8000-0000000000aa"}'), pg_temp.stop('Book Shop', '2 King St')), false);
SELECT rep('O1 seven places are refused', pg_temp.refused('T', 'b', (SELECT jsonb_agg(pg_temp.stop('Ramen', '1 King St')) FROM generate_series(1, 7))));
SELECT rep('O2 an outing needs a place', pg_temp.refused('T', 'b', '[]'));
SELECT rep('O3 places need a title', pg_temp.refused(NULL, 'b', jsonb_build_array(pg_temp.stop('Ramen', '1 King St'))));
SELECT rep('O4 the first place is the post''s own', pg_temp.refused('T', 'b', jsonb_build_array(pg_temp.stop('Other', '1 King St'))));
SELECT rep('O5 unknown fields are refused', pg_temp.refused('T', 'b', jsonb_build_array(pg_temp.stop('Ramen', '1 King St', '{"link":"https://x.example"}'))));
SELECT rep('O6 only Google photos', pg_temp.refused('T', 'b', jsonb_build_array(pg_temp.stop('Ramen', '1 King St', '{"photo_url":"https://x.example/a.jpg"}'))));
SELECT rep('O7 a long tip is refused', pg_temp.refused('T', 'b', jsonb_build_array(pg_temp.stop('Ramen', '1 King St', jsonb_build_object('note', repeat('x', 141))))));
SELECT rep('O8 a place id must look like one', pg_temp.refused('T', 'b', jsonb_build_array(pg_temp.stop('Ramen', '1 King St', '{"venue_id":"nope"}'))));
SELECT rep('O9 no words and no photos is refused', pg_temp.refused('T', ' ', jsonb_build_array(pg_temp.stop('Ramen', '1 King St'))));
SELECT rep('O10 a list that is not a list is refused', pg_temp.refused('T', 'b', '{"0":1}'));
INSERT INTO friend_posts (title, body, name, address, type, stops, needs_sharing, photos) VALUES ('Photos only', '', 'Ramen', '1 King St', 'food', jsonb_build_array(pg_temp.stop('Ramen', '1 King St')), false,
  ARRAY['42420000-0000-4000-8000-000000000001/aaaaaaaa-0000-4000-8000-000000000001.jpg']);
INSERT INTO friend_posts (body, name, address, type) VALUES ('about one place, from an older app', 'Solo', '', 'bar');
SELECT rep('O11 my own outings and older posts all show', (SELECT count(*) = 3 AND count(title) = 2 AND count(*) FILTER (WHERE stops = '[]') = 1 FROM discover_feed()));

SELECT set_config('request.jwt.claim.sub', '42420000-0000-4000-8000-000000000002', true);
SELECT rep('O12 a friend sees the places in order, with the tip and which ones they have',
  (SELECT stops->0->>'name' = 'Ramen' AND stops->0->>'note' = 'Get the spicy one' AND stops->0->'is_mine' = 'false' AND stops->1->>'name' = 'Book Shop' AND stops->1->'is_mine' = 'true'
     FROM discover_feed() WHERE title = 'Saturday in Newtown'));
SELECT rep('O13 without private tags, or a place id that is not real',
  (SELECT stops->0->'tags' = '["specialty:ramen"]' AND stops->0->>'place_id' IS NULL FROM discover_feed() WHERE title = 'Saturday in Newtown'));
INSERT INTO friend_post_likes (post_id) SELECT item_id FROM discover_feed() WHERE title = 'Saturday in Newtown';
SELECT report_friend_post(item_id) FROM discover_feed() WHERE title = 'Saturday in Newtown';
SELECT rep('O14 a reported outing is hidden from whoever reported it', (SELECT count(*) FROM discover_feed() WHERE title = 'Saturday in Newtown') = 0);
SELECT set_config('request.jwt.claim.sub', '42420000-0000-4000-8000-000000000003', true);
SELECT rep('O15 a stranger sees none of it', (SELECT count(*) FROM discover_feed()) = 0 AND (SELECT count(*) FROM friend_posts) = 0);
SELECT set_config('request.jwt.claim.sub', '42420000-0000-4000-8000-000000000004', true);
SELECT rep('O16 the admin sees the title and the tips in the report',
  (SELECT name = 'Saturday in Newtown' AND body LIKE 'We only meant%Get the spicy one%' FROM friend_post_reports WHERE author_id = '42420000-0000-4000-8000-000000000001'));
RESET ROLE;
SELECT rep('O17 the author is told which outing was liked', (SELECT body = 'Saturday in Newtown' FROM notifications WHERE user_id = '42420000-0000-4000-8000-000000000001' AND type = 'post_like'));
ROLLBACK;
