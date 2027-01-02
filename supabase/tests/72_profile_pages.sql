\set QUIET on
SET client_min_messages TO notice;

-- You as a profile (20270126120000). 1 has the profile; 2 is a friend; 3 was on a plan with 1; 4 only asked to be friends.
BEGIN;
INSERT INTO auth.users (id, email) SELECT ('72720000-0000-4000-8000-00000000000' || n)::uuid, 'u' || n || '72@x.com' FROM generate_series(1, 4) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT ('72720000-0000-4000-8000-00000000000' || n)::uuid, 'P' || n FROM generate_series(1, 4) n
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES
 ('72720000-0000-4000-8000-000000000001', '72720000-0000-4000-8000-000000000002', 'accepted'),
 ('72720000-0000-4000-8000-000000000004', '72720000-0000-4000-8000-000000000001', 'pending');
INSERT INTO saved_venues (id, name, address, type, user_id, personal_note, link, activity_hidden) VALUES
 ('72000000-0000-4000-8000-00000000000a', 'Ramen', '1 A St', 'food', '72720000-0000-4000-8000-000000000001', 'secret', 'https://x.example/1', false),
 ('72000000-0000-4000-8000-00000000000b', 'Beach', '2 B St', 'activity', '72720000-0000-4000-8000-000000000001', NULL, NULL, false),
 ('72000000-0000-4000-8000-00000000000c', 'Hidden', '3 C St', 'food', '72720000-0000-4000-8000-000000000001', NULL, NULL, true),
 ('72000000-0000-4000-8000-00000000000d', 'Not mine', '4 D St', 'food', '72720000-0000-4000-8000-000000000003', NULL, NULL, false);
INSERT INTO plans (id, host_name, title, date, user_id, owner_id, canceled) VALUES
 ('72000000-0000-4000-8000-000000000101', 'P1', 'Swim', current_date - 3, '72720000-0000-4000-8000-000000000001', '72720000-0000-4000-8000-000000000001', false),
 ('72000000-0000-4000-8000-000000000102', 'P1', 'Called off', current_date, '72720000-0000-4000-8000-000000000001', '72720000-0000-4000-8000-000000000001', true);
INSERT INTO rsvps (plan_id, name, status, auth_uid) VALUES
 ('72000000-0000-4000-8000-000000000101', 'P3', 'in', '72720000-0000-4000-8000-000000000003'),
 ('72000000-0000-4000-8000-000000000101', 'P2', 'declined', '72720000-0000-4000-8000-000000000002'),
 ('72000000-0000-4000-8000-000000000102', 'P2', 'in', '72720000-0000-4000-8000-000000000002');

SELECT rep('R1 nobody signed out can read any of it', NOT has_table_privilege('anon', 'profile_pages', 'SELECT')
  AND NOT has_function_privilege('anon', 'friend_page(uuid)', 'EXECUTE') AND NOT has_function_privilege('anon', 'people_from_plans()', 'EXECUTE')
  AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'profile_pages'::regclass));

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '72720000-0000-4000-8000-000000000001', true);
INSERT INTO profile_pages (bio) VALUES ('Ramen first');
UPDATE profile_pages SET top_places = ARRAY['72000000-0000-4000-8000-00000000000b', '72000000-0000-4000-8000-00000000000c', '72000000-0000-4000-8000-00000000000a']::uuid[];
SELECT rep('R2 I see my own, in my order, without the hidden one', (SELECT friend_page(auth.uid())->>'bio' = 'Ramen first'
  AND (friend_page(auth.uid())->'top'->0->>'name') = 'Beach' AND (friend_page(auth.uid())->'top'->1->>'name') = 'Ramen' AND jsonb_array_length(friend_page(auth.uid())->'top') = 2));
DO $$ BEGIN UPDATE profile_pages SET top_places = array_fill(gen_random_uuid(), ARRAY[4]); PERFORM rep('R3 three at most', false);
EXCEPTION WHEN check_violation THEN PERFORM rep('R3 three at most', true); END $$;
DO $$ BEGIN UPDATE profile_pages SET bio = repeat('x', 81); PERFORM rep('R4 80 characters at most', false);
EXCEPTION WHEN check_violation THEN PERFORM rep('R4 80 characters at most', true); END $$;
DO $$ BEGIN INSERT INTO profile_pages (user_id, bio) VALUES ('72720000-0000-4000-8000-000000000002', 'x'); PERFORM rep('R5 not somebody else''s', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('R5 not somebody else''s', true); END $$;
SELECT rep('R6 someone from a plan, once, with its name; not who declined, nor a cancelled plan', (SELECT count(*) = 1 AND min(display_name) = 'P3' AND min(plans[1]) = 'Swim' FROM people_from_plans()));

SELECT set_config('request.jwt.claim.sub', '72720000-0000-4000-8000-000000000002', true);
SELECT rep('R7 a friend sees it, never the note or link', friend_page('72720000-0000-4000-8000-000000000001')->>'bio' = 'Ramen first'
  AND friend_page('72720000-0000-4000-8000-000000000001')::text !~ 'secret|x\.example');
SELECT rep('R8 but not from the table', NOT EXISTS (SELECT 1 FROM profile_pages));
SELECT rep('R9 who declined has met nobody', NOT EXISTS (SELECT 1 FROM people_from_plans()));
-- A friend cannot show somebody else's place as theirs.
INSERT INTO profile_pages (top_places) VALUES (ARRAY['72000000-0000-4000-8000-00000000000d']::uuid[]);
SELECT rep('R10 a place that is not mine does not show', friend_page(auth.uid())->'top' = '[]');

SELECT set_config('request.jwt.claim.sub', '72720000-0000-4000-8000-000000000003', true);
SELECT rep('R11 a plan alone is not friendship', friend_page('72720000-0000-4000-8000-000000000001') IS NULL);
SELECT rep('R12 they see the host', (SELECT min(display_name) = 'P1' FROM people_from_plans()));
SELECT set_config('request.jwt.claim.sub', '72720000-0000-4000-8000-000000000004', true);
SELECT rep('R13 nor is asking', friend_page('72720000-0000-4000-8000-000000000001') IS NULL);
RESET ROLE;
DELETE FROM saved_venues WHERE id = '72000000-0000-4000-8000-00000000000b';
DELETE FROM auth.users WHERE id = '72720000-0000-4000-8000-000000000002';
SELECT rep('R14 it goes with the account', NOT EXISTS (SELECT 1 FROM profile_pages WHERE user_id = '72720000-0000-4000-8000-000000000002'));
ROLLBACK;
