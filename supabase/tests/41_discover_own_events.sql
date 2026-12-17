\set QUIET on
SET client_min_messages TO notice;

-- My own event shows in my Discover exactly when friends can see it (20261223120000).
BEGIN;
INSERT INTO auth.users (id, email) VALUES ('41410000-0000-4000-8000-000000000001', 'host41@x.com'), ('41410000-0000-4000-8000-000000000002', 'friend41@x.com') ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) VALUES ('41410000-0000-4000-8000-000000000001', 'Host'), ('41410000-0000-4000-8000-000000000002', 'Friend')
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES ('41410000-0000-4000-8000-000000000001', '41410000-0000-4000-8000-000000000002', 'accepted');
INSERT INTO activity_sharing (user_id, sharing) VALUES ('41410000-0000-4000-8000-000000000001', true);
INSERT INTO plans (id, title, date, status, host_name, user_id, owner_id, show_to_friends, guests_can_invite, canceled) VALUES
 ('41410000-0000-4000-8000-0000000000e1', 'Shown', '2027-01-01', 'active', 'Host', 'd', '41410000-0000-4000-8000-000000000001', true, true, false),
 ('41410000-0000-4000-8000-0000000000e2', 'Not switched on', '2027-01-01', 'active', 'Host', 'd', '41410000-0000-4000-8000-000000000001', false, true, false),
 ('41410000-0000-4000-8000-0000000000e3', 'Private', '2027-01-01', 'active', 'Host', 'd', '41410000-0000-4000-8000-000000000001', true, false, false),
 ('41410000-0000-4000-8000-0000000000e4', 'Cancelled', '2027-01-01', 'active', 'Host', 'd', '41410000-0000-4000-8000-000000000001', true, true, true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '41410000-0000-4000-8000-000000000001', true);
SELECT rep('E1 the host sees only the shown event, as their own', (SELECT count(*) = 1 AND bool_and(is_own AND name = 'Shown' AND address = '') FROM discover_feed()));
SELECT set_config('request.jwt.claim.sub', '41410000-0000-4000-8000-000000000002', true);
SELECT rep('E2 a friend sees the same one, not as their own', (SELECT count(*) = 1 AND bool_and(NOT is_own AND name = 'Shown') FROM discover_feed()));
RESET ROLE;
UPDATE activity_sharing SET sharing = false WHERE user_id = '41410000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT rep('E3 sharing off hides it from the friend', (SELECT count(*) FROM discover_feed()) = 0);
SELECT set_config('request.jwt.claim.sub', '41410000-0000-4000-8000-000000000001', true);
SELECT rep('E4 and from the host, so it never looks shared when it is not', (SELECT count(*) FROM discover_feed()) = 0);
ROLLBACK;
