\set QUIET on
SET client_min_messages TO notice;

-- Friends' activity (20261216120000): accepted friends only, only after the owner was told, never
-- when private or hidden, and nothing personal comes with it.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
 ('34340000-0000-4000-8000-000000000001', 'me34@x.com'),
 ('34340000-0000-4000-8000-000000000002', 'friend34@x.com'),
 ('34340000-0000-4000-8000-000000000003', 'pending34@x.com'),
 ('34340000-0000-4000-8000-000000000004', 'stranger34@x.com')
ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) VALUES
 ('34340000-0000-4000-8000-000000000001', 'Me'), ('34340000-0000-4000-8000-000000000002', 'Nelly'),
 ('34340000-0000-4000-8000-000000000003', 'Pending'), ('34340000-0000-4000-8000-000000000004', 'Stranger')
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES
 ('34340000-0000-4000-8000-000000000002', '34340000-0000-4000-8000-000000000001', 'accepted'),
 ('34340000-0000-4000-8000-000000000003', '34340000-0000-4000-8000-000000000001', 'pending');
INSERT INTO saved_venues (id, name, address, type, user_id, created_at, tags, link, personal_note, rating, rating_shared) VALUES
 ('34340000-0000-4000-8000-0000000000a1', 'Old Pho', '1 Test St', 'food', '34340000-0000-4000-8000-000000000002', '2026-10-01', ARRAY['category:food','surprise for Me'], 'https://secret.example/x', 'secret', 4, false),
 ('34340000-0000-4000-8000-0000000000a2', 'New Bar', '2 Test St', 'bar', '34340000-0000-4000-8000-000000000002', '2026-12-01', '{}', NULL, NULL, 5, true),
 ('34340000-0000-4000-8000-0000000000a3', 'Third', '3 Test St', 'bar', '34340000-0000-4000-8000-000000000002', '2026-11-01', '{}', NULL, NULL, NULL, false),
 ('34340000-0000-4000-8000-0000000000b1', 'old pho ', '1 TEST ST', 'food', '34340000-0000-4000-8000-000000000001', '2026-10-02', '{}', NULL, NULL, NULL, false),
 ('34340000-0000-4000-8000-0000000000c1', 'Pending Place', '4 Test St', 'food', '34340000-0000-4000-8000-000000000003', '2026-12-02', '{}', NULL, NULL, NULL, false);
INSERT INTO activity_sharing (user_id, sharing) VALUES ('34340000-0000-4000-8000-000000000003', true);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '34340000-0000-4000-8000-000000000001', true);
SELECT rep('F1 nothing shows until the friend has been told', (SELECT count(*) FROM friends_activity()) = 0);

SELECT set_config('request.jwt.claim.sub', '34340000-0000-4000-8000-000000000002', true);
INSERT INTO activity_sharing (sharing) VALUES (true);
SELECT set_config('request.jwt.claim.sub', '34340000-0000-4000-8000-000000000001', true);
SELECT rep('F2 then old and new saves show, newest first, and not a pending request''s',
  (SELECT array_agg(name) FROM friends_activity()) = ARRAY['New Bar', 'Third', 'Old Pho']);
SELECT rep('F3 an unshared rating, a note, a link and a typed tag never come back',
  (SELECT rating IS NULL AND tags = ARRAY['category:food'] AND to_jsonb(a)::text !~ 'secret|surprise' FROM friends_activity() a WHERE name = 'Old Pho'));
SELECT rep('F4 a shared rating does', (SELECT rating FROM friends_activity() WHERE name = 'New Bar') = 5);
SELECT rep('F5 the saved venue''s own id never comes back',
  (SELECT count(*) FROM friends_activity() a WHERE to_jsonb(a)::text LIKE '%34340000-0000-4000-8000-0000000000a%') = 0);
SELECT rep('F6 places I already have are marked',
  (SELECT array_agg(name) FROM friends_activity() WHERE is_mine) = ARRAY['Old Pho']);
SELECT rep('F7 the next page carries on where the last one ended',
  (SELECT array_agg(n.name) FROM (SELECT * FROM friends_activity(NULL, NULL, 1)) f,
    LATERAL friends_activity(f.happened_at, f.item_id, 1) n) = ARRAY['Third']);
SELECT rep('F8 I cannot see whether a friend shares', (SELECT count(*) FROM activity_sharing) = 0);
DO $$
BEGIN
  INSERT INTO activity_sharing (user_id, sharing) VALUES ('34340000-0000-4000-8000-000000000004', true);
  PERFORM rep('F9 nobody can turn sharing on for someone else', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('F9 nobody can turn sharing on for someone else', true);
END $$;

SELECT set_config('request.jwt.claim.sub', '34340000-0000-4000-8000-000000000004', true);
SELECT rep('F10 a stranger sees nothing', (SELECT count(*) FROM friends_activity()) = 0);

SELECT set_config('request.jwt.claim.sub', '34340000-0000-4000-8000-000000000002', true);
UPDATE saved_venues SET visited = true WHERE id = '34340000-0000-4000-8000-0000000000a1';
UPDATE saved_venues SET activity_hidden = true WHERE id = '34340000-0000-4000-8000-0000000000a2';
SELECT set_config('request.jwt.claim.sub', '34340000-0000-4000-8000-000000000001', true);
SELECT rep('F11 a new visit has its own date and goes to the top; a hidden place is gone',
  (SELECT array_agg(name || ' ' || kind || ' ' || dated) FROM friends_activity()) = ARRAY['Old Pho visited true', 'Third saved true']);

SELECT set_config('request.jwt.claim.sub', '34340000-0000-4000-8000-000000000002', true);
UPDATE saved_venues SET visited = false, activity_hidden = false WHERE user_id = '34340000-0000-4000-8000-000000000002';
SELECT rep('F12 undoing a visit clears its date', (SELECT count(*) FROM saved_venues WHERE visited_at IS NOT NULL) = 0);
SELECT set_config('request.jwt.claim.sub', '34340000-0000-4000-8000-000000000001', true);
INSERT INTO saved_venues (id, name, address, type, user_id) VALUES
 ('34340000-0000-4000-8000-0000000000b2', 'New Bar', '2 Test St', 'bar', '34340000-0000-4000-8000-000000000001');
SELECT rep('F13 the shared rating shows on my venue page', (SELECT count(*) FROM friends_ratings('34340000-0000-4000-8000-0000000000b2')) = 1);

SELECT set_config('request.jwt.claim.sub', '34340000-0000-4000-8000-000000000002', true);
UPDATE activity_sharing SET sharing = false;
SELECT set_config('request.jwt.claim.sub', '34340000-0000-4000-8000-000000000001', true);
SELECT rep('F14 going private hides activity and ratings at once',
  (SELECT count(*) FROM friends_activity()) = 0 AND (SELECT count(*) FROM friends_ratings('34340000-0000-4000-8000-0000000000b2')) = 0);

SELECT set_config('request.jwt.claim.sub', '34340000-0000-4000-8000-000000000002', true);
UPDATE activity_sharing SET sharing = true;
SELECT set_config('request.jwt.claim.sub', '34340000-0000-4000-8000-000000000001', true);
DELETE FROM friendships WHERE addressee_id = '34340000-0000-4000-8000-000000000001' AND status = 'accepted';
SELECT rep('F15 removing a friend ends it at once', (SELECT count(*) FROM friends_activity()) = 0);

RESET ROLE;
SELECT rep('F16 signed-out visitors cannot ask',
  NOT has_function_privilege('anon', 'public.friends_activity(timestamptz, uuid, integer)', 'EXECUTE')
  -- 01_write_policies.sql grants every table to anon in this test database, so check the row rules instead.
  AND (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.activity_sharing'::regclass)
  AND NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'activity_sharing'
                   AND roles && ARRAY['anon', 'public']::name[]));
ROLLBACK;
