\set QUIET on
SET client_min_messages TO notice;

-- A picture for open events (20270112120000). 1 host, 2 friend, 4 stranger.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('60600000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.pic() RETURNS text LANGUAGE sql AS $$ SELECT photo_url FROM public.friend_event_photos(ARRAY[md5('plan:' || pg_temp.u(9))::uuid]) $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '60@x.com' FROM unnest(ARRAY[1, 2, 4]) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'E' || n FROM unnest(ARRAY[1, 2, 4]) n ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
INSERT INTO friendships (requester_id, addressee_id, status) VALUES (pg_temp.u(1), pg_temp.u(2), 'accepted');
INSERT INTO activity_sharing (user_id, sharing) VALUES (pg_temp.u(1), true) ON CONFLICT (user_id) DO UPDATE SET sharing = true;
INSERT INTO plans (id, title, host_name, date, location, owner_id, user_id, show_to_friends, open_to_friends, cover_url) VALUES (pg_temp.u(9), 'Rooftop', 'E1', '2099-01-01', 'Flat', pg_temp.u(1), pg_temp.u(1)::text, true, true,
  'https://x.supabase.co/storage/v1/object/public/event-photos/' || pg_temp.u(9) || '/a.jpg');
-- fill_stop_photo gives a plan's place the photo of the host's own save of it.
INSERT INTO saved_venues (user_id, name, address, type, photo_url) VALUES (pg_temp.u(1), 'Home', '1 King St', 'food', 'https://elsewhere.example/a.jpg'), (pg_temp.u(1), 'Roof', '2 King St', 'bar', 'https://lh3.googleusercontent.com/roof');
INSERT INTO stops (plan_id, name, address, time, sort_order, user_id) VALUES (pg_temp.u(9), 'Home', '1 King St', '18:00', 0, pg_temp.u(1)::text), (pg_temp.u(9), 'Roof', '2 King St', '19:00', 1, pg_temp.u(1)::text);

SET LOCAL ROLE authenticated;
SELECT pg_temp.be(1);
SELECT rep('P1 the host sees the event''s own photo', pg_temp.pic() LIKE '%event-photos%');
SELECT pg_temp.be(2);
SELECT rep('P2 a friend gets the place''s Google photo, never the address with the event''s id', pg_temp.pic() = 'https://lh3.googleusercontent.com/roof');
SELECT pg_temp.be(4);
SELECT rep('P3 a stranger gets nothing', pg_temp.pic() IS NULL);
RESET ROLE;
INSERT INTO plan_invites (plan_id, invited_user_id, invited_by) VALUES (pg_temp.u(9), pg_temp.u(2), pg_temp.u(1));
SET LOCAL ROLE authenticated;
SELECT pg_temp.be(2);
SELECT rep('P4 once let in, the friend sees the event''s own photo', pg_temp.pic() LIKE '%event-photos%');
RESET ROLE;
SELECT pg_temp.be(1);
DELETE FROM plan_invites WHERE plan_id = pg_temp.u(9);
UPDATE plans SET open_to_friends = false WHERE id = pg_temp.u(9);
SET LOCAL ROLE authenticated;
SELECT pg_temp.be(2);
SELECT rep('P5 not open to friends: nothing', pg_temp.pic() IS NULL);
RESET ROLE;
SELECT rep('P6 signed out: not allowed', NOT has_function_privilege('anon', 'public.friend_event_photos(uuid[])', 'EXECUTE'));
ROLLBACK;
