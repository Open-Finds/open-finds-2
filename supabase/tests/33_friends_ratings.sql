\set QUIET on
SET client_min_messages TO notice;

-- Friends' ratings (20261215120000): accepted friends only, shared ratings only, and nobody can
-- make themselves a friend.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
 ('33330000-0000-4000-8000-000000000001', 'me33@x.com'),
 ('33330000-0000-4000-8000-000000000002', 'friend33@x.com'),
 ('33330000-0000-4000-8000-000000000003', 'pending33@x.com'),
 ('33330000-0000-4000-8000-000000000004', 'stranger33@x.com')
ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) VALUES
 ('33330000-0000-4000-8000-000000000001', 'Me'), ('33330000-0000-4000-8000-000000000002', 'Nelly'),
 ('33330000-0000-4000-8000-000000000003', 'Pending'), ('33330000-0000-4000-8000-000000000004', 'Stranger')
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES
 ('33330000-0000-4000-8000-000000000002', '33330000-0000-4000-8000-000000000001', 'accepted'),
 ('33330000-0000-4000-8000-000000000001', '33330000-0000-4000-8000-000000000003', 'pending');
INSERT INTO saved_venues (id, name, address, type, user_id, rating, rating_shared, personal_note) VALUES
 ('33330000-0000-4000-8000-0000000000a1', 'Pho 33', '33 Test St', 'food', '33330000-0000-4000-8000-000000000001', 3, true, NULL),
 ('33330000-0000-4000-8000-0000000000a2', ' pho 33 ', '33 TEST ST', 'food', '33330000-0000-4000-8000-000000000002', 5, true, 'secret'),
 ('33330000-0000-4000-8000-0000000000a3', 'Pho 33', '33 Test St', 'food', '33330000-0000-4000-8000-000000000003', 1, true, NULL),
 ('33330000-0000-4000-8000-0000000000a4', 'Pho 33', '33 Test St', 'food', '33330000-0000-4000-8000-000000000004', 2, true, NULL),
 ('33330000-0000-4000-8000-0000000000b1', 'Quiet Bar', '34 Test St', 'bar', '33330000-0000-4000-8000-000000000001', NULL, false, NULL);
INSERT INTO saved_venues (id, name, address, type, user_id, rating) VALUES
 ('33330000-0000-4000-8000-0000000000b2', 'Quiet Bar', '34 Test St', 'bar', '33330000-0000-4000-8000-000000000002', 4);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '33330000-0000-4000-8000-000000000001', true);
SELECT rep('R1 I see my accepted friend''s rating, and nobody else''s',
  (SELECT array_agg(display_name || rating) FROM friends_ratings('33330000-0000-4000-8000-0000000000a1')) = ARRAY['Nelly5']);
SELECT rep('R2 a rating from before sharing stays private',
  (SELECT count(*) FROM friends_ratings('33330000-0000-4000-8000-0000000000b1')) = 0);
SELECT rep('R3 I still cannot read a friend''s saved venue itself',
  (SELECT count(*) FROM saved_venues WHERE user_id <> '33330000-0000-4000-8000-000000000001') = 0);

SELECT set_config('request.jwt.claim.sub', '33330000-0000-4000-8000-000000000002', true);
SELECT rep('R4 it works both ways',
  (SELECT array_agg(display_name || rating) FROM friends_ratings('33330000-0000-4000-8000-0000000000a2')) = ARRAY['Me3']);

SELECT set_config('request.jwt.claim.sub', '33330000-0000-4000-8000-000000000004', true);
SELECT rep('R5 a stranger sees nothing', (SELECT count(*) FROM friends_ratings('33330000-0000-4000-8000-0000000000a1')) = 0);

DO $$
BEGIN
  INSERT INTO friendships (requester_id, addressee_id, status)
  VALUES ('33330000-0000-4000-8000-000000000004', '33330000-0000-4000-8000-000000000001', 'accepted');
  PERFORM rep('R6 nobody can create a friendship already accepted', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('R6 nobody can create a friendship already accepted', true);
END $$;
INSERT INTO friendships (requester_id, addressee_id, status)
VALUES ('33330000-0000-4000-8000-000000000004', '33330000-0000-4000-8000-000000000001', 'pending');
UPDATE friendships SET status = 'accepted' WHERE requester_id = '33330000-0000-4000-8000-000000000004';
SELECT rep('R7 the requester cannot accept their own request',
  (SELECT status FROM friendships WHERE requester_id = '33330000-0000-4000-8000-000000000004') = 'pending');

SELECT set_config('request.jwt.claim.sub', '33330000-0000-4000-8000-000000000003', true);
DO $$
BEGIN
  UPDATE friendships SET requester_id = '33330000-0000-4000-8000-000000000002', status = 'accepted'
   WHERE addressee_id = '33330000-0000-4000-8000-000000000003';
  PERFORM rep('R8 the person asked cannot swap in someone else', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('R8 the person asked cannot swap in someone else', true);
END $$;
UPDATE friendships SET status = 'accepted' WHERE addressee_id = '33330000-0000-4000-8000-000000000003';
SELECT rep('R9 the person asked can accept, and then sees ratings',
  (SELECT array_agg(display_name || rating) FROM friends_ratings('33330000-0000-4000-8000-0000000000a3')) = ARRAY['Me3']);

DELETE FROM friendships WHERE addressee_id = '33330000-0000-4000-8000-000000000003';
SELECT rep('R10 removing a friend ends it at once', (SELECT count(*) FROM friends_ratings('33330000-0000-4000-8000-0000000000a3')) = 0);

RESET ROLE;
SELECT rep('R11 signed-out visitors cannot ask', NOT has_function_privilege('anon', 'public.friends_ratings(uuid)', 'EXECUTE'));
ROLLBACK;
