\set QUIET on
SET client_min_messages TO notice;

-- "I'm free" (20270102120000): friends only, and only its owner reads who is keen.
-- 1 is free; 2 and 3 are friends of 1 (not of each other); 4 is a stranger with a request waiting. Photo reviews are at the end.
BEGIN;
INSERT INTO auth.users (id, email) SELECT ('51510000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '51@x.com' FROM generate_series(1, 4) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT ('51510000-0000-4000-8000-00000000000' || n)::uuid, 'P' || n FROM generate_series(1, 4) n
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES
 ('51510000-0000-4000-8000-000000000001', '51510000-0000-4000-8000-000000000002', 'accepted'),
 ('51510000-0000-4000-8000-000000000003', '51510000-0000-4000-8000-000000000001', 'accepted'),
 ('51510000-0000-4000-8000-000000000004', '51510000-0000-4000-8000-000000000001', 'pending');

SELECT rep('F1 the tables are closed to the app: RLS on, no policies',
  (SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('free_days'::regclass, 'free_day_replies'::regclass))
  AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename IN ('free_days', 'free_day_replies')));
SELECT rep('F2 nobody signed out can call them', NOT has_function_privilege('anon', 'friends_free()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'save_free_day(date,text,text)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'remove_free_day(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'set_free_day_keen(uuid,boolean)', 'EXECUTE'));

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '51510000-0000-4000-8000-000000000001', true);
SELECT save_free_day(current_date + 3, 'any', 'Want to catch up?');
SELECT save_free_day(current_date + 3, 'evening', ' Dinner? ');
SELECT rep('F3 the same day again changes it', (SELECT count(*) = 1 AND min(part) = 'evening' AND min(note) = 'Dinner?' AND bool_and(is_own) FROM friends_free()));
DO $$ BEGIN PERFORM save_free_day(current_date - 5, 'any', ''); PERFORM rep('F4 no days gone by', false);
EXCEPTION WHEN raise_exception THEN PERFORM rep('F4 no days gone by', true); END $$;
DO $$ BEGIN PERFORM save_free_day(current_date + 90, 'any', ''); PERFORM rep('F5 two months at most', false);
EXCEPTION WHEN raise_exception THEN PERFORM rep('F5 two months at most', true); END $$;
DO $$ BEGIN PERFORM save_free_day(current_date + 4, 'any', repeat('x', 101)); PERFORM rep('F6 100 characters at most', false);
EXCEPTION WHEN check_violation THEN PERFORM rep('F6 100 characters at most', true); END $$;
DO $$ BEGIN PERFORM set_free_day_keen((SELECT id FROM friends_free()), true); PERFORM rep('F7 not keen on my own', false);
EXCEPTION WHEN no_data_found THEN PERFORM rep('F7 not keen on my own', true); END $$;

SELECT set_config('test.day', (SELECT id::text FROM friends_free()), true);
SELECT set_config('request.jwt.claim.sub', '51510000-0000-4000-8000-000000000002', true);
SELECT rep('F8 a friend sees it', (SELECT count(*) = 1 AND min(display_name) = 'P1' AND NOT bool_or(is_own) FROM friends_free()));
SELECT set_free_day_keen(current_setting('test.day')::uuid, true);
SELECT set_free_day_keen(current_setting('test.day')::uuid, false);
SELECT set_free_day_keen(current_setting('test.day')::uuid, true);
SELECT remove_free_day(current_setting('test.day')::uuid);
SELECT rep('F9 a friend cannot remove it', (SELECT count(*) = 1 AND bool_and(is_keen) FROM friends_free()));

SELECT set_config('request.jwt.claim.sub', '51510000-0000-4000-8000-000000000003', true);
SELECT rep('F10 another friend gets a number, never who', (SELECT keen_count = 1 AND keen = '[]' AND NOT is_keen FROM friends_free()));

SELECT set_config('request.jwt.claim.sub', '51510000-0000-4000-8000-000000000004', true);
SELECT rep('F11 a stranger sees nothing', NOT EXISTS (SELECT 1 FROM friends_free()));
DO $$ BEGIN PERFORM set_free_day_keen(current_setting('test.day')::uuid, true); PERFORM rep('F12 and cannot answer', false);
EXCEPTION WHEN no_data_found THEN PERFORM rep('F12 and cannot answer', true); END $$;

SELECT set_config('request.jwt.claim.sub', '51510000-0000-4000-8000-000000000001', true);
SELECT rep('F13 I see who is keen', (SELECT keen->0->>'name' = 'P2' AND keen_count = 1 FROM friends_free()));
RESET ROLE;
SELECT rep('F14 told once, in the bell only', (SELECT count(*) = 1 AND bool_and(push_state IS NULL) FROM notifications WHERE user_id = '51510000-0000-4000-8000-000000000001' AND type = 'free_keen'));
DELETE FROM friendships WHERE requester_id = '51510000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT rep('F15 no longer friends: no longer counted', (SELECT keen_count = 0 AND keen = '[]' FROM friends_free()));

-- A photo review: a post of one place with stars, sent the way the app sends it.
INSERT INTO friend_posts (title, body, rating, needs_sharing, name, address, type, tags, photos, stops) VALUES
 ('Noodle Bar', 'So good', 4, false, 'Noodle Bar', '1 A St', 'food', '{}', ARRAY['51510000-0000-4000-8000-000000000001/aaaaaaaa-0000-4000-8000-000000000051.jpg'],
  '[{"name":"Noodle Bar","address":"1 A St","type":"food","lat":null,"lon":null,"venue_id":null,"photo_url":null,"tags":[]}]');
SELECT set_config('request.jwt.claim.sub', '51510000-0000-4000-8000-000000000003', true);
SELECT rep('F16 a friend sees a review with its stars, photo and place', (SELECT rating = 4 AND title = 'Noodle Bar' AND cardinality(photos) = 1 AND jsonb_array_length(stops) = 1 AND shared FROM discover_feed() WHERE kind = 'post'));

SELECT set_config('request.jwt.claim.sub', '51510000-0000-4000-8000-000000000001', true);
SELECT remove_free_day(current_setting('test.day')::uuid);
SELECT rep('F17 I can take mine back', NOT EXISTS (SELECT 1 FROM friends_free()));
ROLLBACK;
