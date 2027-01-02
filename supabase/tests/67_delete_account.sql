\set QUIET on
SET client_min_messages TO notice;

-- Delete my account (20270119120000): only theirs goes, what others added stays, and nothing half done.
BEGIN;
INSERT INTO auth.users (id, email) SELECT ('67670000-0000-4000-8000-00000000000' || n)::uuid, 'u67' || n || '@x.com' FROM generate_series(1, 4) n;
INSERT INTO profiles (id, display_name) SELECT ('67670000-0000-4000-8000-00000000000' || n)::uuid, 'Person ' || n FROM generate_series(1, 4) n ON CONFLICT (id) DO UPDATE SET display_name = excluded.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES ('67670000-0000-4000-8000-000000000001', '67670000-0000-4000-8000-000000000002', 'accepted');
INSERT INTO saved_venues (name, address, type, user_id) SELECT 'Cafe ' || n, n || ' Test St', 'food', '67670000-0000-4000-8000-00000000000' || n FROM generate_series(1, 2) n;
INSERT INTO plans (id, title, host_name, date, status, user_id, owner_id) VALUES
  ('67670000-0000-4000-8000-0000000000a1', 'Mine', 'Person 1', '2098-01-05', 'active', 'd1', '67670000-0000-4000-8000-000000000001'),
  ('67670000-0000-4000-8000-0000000000a2', 'Theirs', 'Person 2', '2098-01-06', 'active', 'd2', '67670000-0000-4000-8000-000000000002');
INSERT INTO rsvps (plan_id, name, status, user_id, auth_uid) VALUES
  ('67670000-0000-4000-8000-0000000000a1', 'Person 2', 'in', 'd2', '67670000-0000-4000-8000-000000000002'),
  ('67670000-0000-4000-8000-0000000000a2', 'Person 1', 'in', 'd1', '67670000-0000-4000-8000-000000000001');
INSERT INTO friend_posts (id, user_id, name, address, type, body, title, shared) VALUES
  ('67670000-0000-4000-8000-0000000000b1', '67670000-0000-4000-8000-000000000001', 'Trip', '', 'food', 'my words', 'Trip', true),
  ('67670000-0000-4000-8000-0000000000b2', '67670000-0000-4000-8000-000000000001', 'Solo', '', 'food', '', 'Solo', true);
INSERT INTO memory_members (post_id, user_id) VALUES ('67670000-0000-4000-8000-0000000000b1', '67670000-0000-4000-8000-000000000002');
INSERT INTO memory_photos (post_id, user_id, photo) VALUES
  ('67670000-0000-4000-8000-0000000000b1', '67670000-0000-4000-8000-000000000001', '67670000-0000-4000-8000-000000000001/67670000-0000-4000-8000-0000000000c1.jpg'),
  ('67670000-0000-4000-8000-0000000000b1', '67670000-0000-4000-8000-000000000002', '67670000-0000-4000-8000-000000000002/67670000-0000-4000-8000-0000000000c2.jpg');

SELECT rep('DA1 the check says what will happen', account_deletion_check('67670000-0000-4000-8000-000000000001') = '{"blocked": null, "plans": 1, "albums_passed_on": 1}');
SELECT rep('DA2 nobody signed in or out can call it', NOT has_function_privilege('anon', 'delete_account(uuid)', 'EXECUTE') AND NOT has_function_privilege('authenticated', 'delete_account(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'account_deletion_check(uuid)', 'EXECUTE') AND NOT has_table_privilege('authenticated', 'account_file_removals', 'SELECT'));

UPDATE profiles SET stripe_subscription_id = 'sub_x', subscription_status = 'active', subscription_tier = 'premium_monthly' WHERE id = '67670000-0000-4000-8000-000000000003';
UPDATE profiles SET role = 'admin' WHERE id = '67670000-0000-4000-8000-000000000004';
DO $$ BEGIN PERFORM delete_account('67670000-0000-4000-8000-000000000003'); PERFORM rep('DA3 not while a subscription still renews', false);
EXCEPTION WHEN object_not_in_prerequisite_state THEN PERFORM rep('DA3 not while a subscription still renews', EXISTS (SELECT 1 FROM auth.users WHERE id = '67670000-0000-4000-8000-000000000003')); END $$;
DO $$ BEGIN PERFORM delete_account('67670000-0000-4000-8000-000000000004'); PERFORM rep('DA4 not somebody on the team', false);
EXCEPTION WHEN object_not_in_prerequisite_state THEN PERFORM rep('DA4 not somebody on the team', true); END $$;
UPDATE profiles SET subscription_status = 'canceling' WHERE id = '67670000-0000-4000-8000-000000000003';
SELECT rep('DA5 a subscription already set to end is fine', account_deletion_check('67670000-0000-4000-8000-000000000003') ->> 'blocked' IS NULL);

SELECT delete_account('67670000-0000-4000-8000-000000000001');
SELECT rep('DA6 the account and what was only theirs is gone', NOT EXISTS (SELECT 1 FROM auth.users WHERE id = '67670000-0000-4000-8000-000000000001') AND NOT EXISTS (SELECT 1 FROM profiles WHERE id = '67670000-0000-4000-8000-000000000001')
  AND NOT EXISTS (SELECT 1 FROM saved_venues WHERE user_id = '67670000-0000-4000-8000-000000000001') AND NOT EXISTS (SELECT 1 FROM plans WHERE id = '67670000-0000-4000-8000-0000000000a1')
  AND NOT EXISTS (SELECT 1 FROM friend_posts WHERE id = '67670000-0000-4000-8000-0000000000b2') AND NOT EXISTS (SELECT 1 FROM friendships WHERE requester_id = '67670000-0000-4000-8000-000000000001'));
SELECT rep('DA7 their answer leaves other guest lists', NOT EXISTS (SELECT 1 FROM rsvps WHERE plan_id = '67670000-0000-4000-8000-0000000000a2' AND name = 'Person 1'));
SELECT rep('DA8 a shared album goes to who added to it, quietly', (SELECT user_id = '67670000-0000-4000-8000-000000000002' AND NOT shared AND body = '' FROM friend_posts WHERE id = '67670000-0000-4000-8000-0000000000b1')
  AND (SELECT array_agg(photo) FROM memory_photos WHERE post_id = '67670000-0000-4000-8000-0000000000b1') = ARRAY['67670000-0000-4000-8000-000000000002/67670000-0000-4000-8000-0000000000c2.jpg']
  AND NOT EXISTS (SELECT 1 FROM memory_members WHERE post_id = '67670000-0000-4000-8000-0000000000b1'));
SELECT rep('DA9 nobody else lost anything', EXISTS (SELECT 1 FROM auth.users WHERE id = '67670000-0000-4000-8000-000000000002') AND EXISTS (SELECT 1 FROM plans WHERE id = '67670000-0000-4000-8000-0000000000a2')
  AND EXISTS (SELECT 1 FROM saved_venues WHERE user_id = '67670000-0000-4000-8000-000000000002'));
SELECT rep('DA10 who was coming is told', EXISTS (SELECT 1 FROM notifications WHERE user_id = '67670000-0000-4000-8000-000000000002' AND type = 'plan_deleted' AND body LIKE '"Mine"%'));
SELECT rep('DA11 their photos are lined up to be removed, and nobody else''s', (SELECT count(*) FROM account_file_removals WHERE path LIKE '67670000-0000-4000-8000-000000000001/%') = 3
  AND EXISTS (SELECT 1 FROM account_file_removals WHERE bucket = 'event-photos' AND path = '67670000-0000-4000-8000-0000000000a1/') AND NOT EXISTS (SELECT 1 FROM account_file_removals WHERE path LIKE '67670000-0000-4000-8000-000000000002%'));
ROLLBACK;
