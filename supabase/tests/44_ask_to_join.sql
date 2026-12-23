\set QUIET on
SET client_min_messages TO notice;

-- Opening a friend's public event from Discover, and asking to join (20261224130000).
-- 1 host, 2 friend, 3 co-host, 4 stranger.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('44440000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
CREATE FUNCTION pg_temp.item() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT md5('plan:' || pg_temp.u(9))::uuid $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '44@x.com' FROM generate_series(1, 4) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'J' || n FROM generate_series(1, 4) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted'), (pg_temp.u(3), pg_temp.u(1), 'accepted');
INSERT INTO activity_sharing (user_id, sharing) VALUES (pg_temp.u(1), true) ON CONFLICT (user_id) DO UPDATE SET sharing = true;
INSERT INTO plans (id, title, host_name, date, location, owner_id, user_id, show_to_friends, event_info) VALUES (pg_temp.u(9), 'Rooftop drinks', 'J1', '2099-01-01', 'My flat', pg_temp.u(1), pg_temp.u(1)::text, true, 'Door code 1234');
INSERT INTO stops (plan_id, name, address, time, sort_order, user_id) VALUES (pg_temp.u(9), 'Roof', '1 King St', '18:00', 0, pg_temp.u(1)::text);
INSERT INTO plan_cohosts (plan_id, user_id, added_by) VALUES (pg_temp.u(9), pg_temp.u(3), pg_temp.u(1));

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(2);
SELECT rep('J1 an event shown before today still says only its name and day', (SELECT NOT can_open FROM discover_feed() WHERE name = 'Rooftop drinks') AND friend_event(pg_temp.item()) IS NULL AND pg_temp.try(format('SELECT ask_to_join(%L)', pg_temp.item())) = 'P0002');
SELECT pg_temp.be(3);
SELECT rep('J2 a co-host cannot open it to friends', pg_temp.try(format('UPDATE plans SET open_to_friends = true WHERE id = %L', pg_temp.u(9))) = '42501');
SELECT pg_temp.be(1);
UPDATE plans SET open_to_friends = true WHERE id = pg_temp.u(9);
SELECT rep('J3 the host opens their own, with its id', (SELECT can_open FROM discover_feed() WHERE name = 'Rooftop drinks') AND (friend_event(pg_temp.item())->>'plan_id')::uuid = pg_temp.u(9));
SELECT pg_temp.be(2);
SELECT rep('J4 a friend sees the day and places', (SELECT can_open FROM discover_feed() WHERE name = 'Rooftop drinks') AND friend_event(pg_temp.item())->'stops'->0->>'name' = 'Roof');
SELECT rep('J5 but not its id, meeting point or info', friend_event(pg_temp.item())->>'plan_id' IS NULL AND friend_event(pg_temp.item())::text !~ '(My flat|1234|44440000)');
SELECT ask_to_join(pg_temp.item()); SELECT ask_to_join(pg_temp.item());
SELECT rep('J6 asking shows', (friend_event(pg_temp.item())->>'asked')::boolean);
SELECT rep('J7 the friend cannot read or answer requests', (SELECT count(*) FROM join_requests(pg_temp.u(9))) = 0 AND pg_temp.try(format('SELECT answer_join_request(%L, %L, true)', pg_temp.u(9), pg_temp.u(2))) = '42501');
SELECT rep('J8 nor reach the table or the inner function', pg_temp.try('SELECT 1 / (SELECT count(*) FROM plan_join_requests)') <> 'ok' AND pg_temp.try(format('SELECT * FROM open_friend_event(%L)', pg_temp.item())) = '42501'
  AND pg_temp.try(format('INSERT INTO plan_join_requests (plan_id, user_id) VALUES (%L, %L)', pg_temp.u(9), pg_temp.u(4))) = '42501');
SELECT pg_temp.be(4);
SELECT rep('J9 a stranger sees nothing and cannot ask', friend_event(pg_temp.item()) IS NULL AND pg_temp.try(format('SELECT ask_to_join(%L)', pg_temp.item())) = 'P0002');
RESET ROLE;
SELECT rep('J10 the host and co-host are told once', (SELECT count(*) = 2 AND count(DISTINCT user_id) = 2 FROM notifications WHERE type = 'join_request' AND data->>'plan_id' = pg_temp.u(9)::text));

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
SELECT answer_join_request(pg_temp.u(9), pg_temp.u(2), false);
SELECT rep('J11 no takes it off the list', (SELECT count(*) FROM join_requests(pg_temp.u(9))) = 0);
SELECT pg_temp.be(2);
SELECT ask_to_join(pg_temp.item());
SELECT rep('J12 quietly, and asking again does not bring it back', (friend_event(pg_temp.item())->>'asked')::boolean);
SELECT pg_temp.be(3);
SELECT rep('J13 not even for a co-host', (SELECT count(*) FROM join_requests(pg_temp.u(9))) = 0);
SELECT answer_join_request(pg_temp.u(9), pg_temp.u(2), true); SELECT answer_join_request(pg_temp.u(9), pg_temp.u(2), true);
SELECT pg_temp.be(2);
SELECT rep('J14 a co-host can say yes: then it opens', (friend_event(pg_temp.item())->>'plan_id')::uuid = pg_temp.u(9));
RESET ROLE;
SELECT rep('J15 invited and told once', (SELECT count(*) FROM plan_invites WHERE plan_id = pg_temp.u(9) AND invited_user_id = pg_temp.u(2)) = 1 AND (SELECT count(*) FROM notifications WHERE user_id = pg_temp.u(2) AND type = 'plan_invite') = 1);
DELETE FROM plan_invites WHERE plan_id = pg_temp.u(9);
INSERT INTO plan_removed_users (plan_id, user_id) VALUES (pg_temp.u(9), pg_temp.u(2));
SET LOCAL ROLE authenticated;
SELECT pg_temp.be(2);
SELECT rep('J16 someone removed cannot open it or ask', friend_event(pg_temp.item()) IS NULL AND (SELECT NOT can_open FROM discover_feed() WHERE name = 'Rooftop drinks'));
RESET ROLE;
DELETE FROM plan_removed_users WHERE plan_id = pg_temp.u(9);
SELECT pg_temp.be(1);
UPDATE plans SET guests_can_invite = false WHERE id = pg_temp.u(9);
SET LOCAL ROLE authenticated;
SELECT pg_temp.be(2);
SELECT rep('J17 going private closes it', friend_event(pg_temp.item()) IS NULL);
RESET ROLE; SET LOCAL ROLE anon;
SELECT rep('J18 nothing without signing in', pg_temp.try(format('SELECT friend_event(%L)', pg_temp.item())) = '42501' AND pg_temp.try(format('SELECT ask_to_join(%L)', pg_temp.item())) = '42501');
ROLLBACK;
