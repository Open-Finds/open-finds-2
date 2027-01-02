\set QUIET on
SET client_min_messages TO notice;

-- Discover (20261220120000): friends only, nothing personal, private and old events never show.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
 ('38380000-0000-4000-8000-000000000001', 'me38@x.com'), ('38380000-0000-4000-8000-000000000002', 'nelly38@x.com'),
 ('38380000-0000-4000-8000-000000000003', 'pending38@x.com'), ('38380000-0000-4000-8000-000000000004', 'admin38@x.com')
ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) VALUES
 ('38380000-0000-4000-8000-000000000001', 'Me'), ('38380000-0000-4000-8000-000000000002', 'Nelly'),
 ('38380000-0000-4000-8000-000000000003', 'Pending'), ('38380000-0000-4000-8000-000000000004', 'Boss')
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name;
UPDATE profiles SET role = 'admin' WHERE id = '38380000-0000-4000-8000-000000000004';
INSERT INTO friendships (requester_id, addressee_id, status) VALUES
 ('38380000-0000-4000-8000-000000000001', '38380000-0000-4000-8000-000000000002', 'accepted'),
 ('38380000-0000-4000-8000-000000000003', '38380000-0000-4000-8000-000000000001', 'pending');
INSERT INTO saved_venues (id, name, address, type, user_id, created_at, link, personal_note) VALUES
 ('38380000-0000-4000-8000-0000000000a1', 'Old Pho', '1 Test St', 'food', '38380000-0000-4000-8000-000000000002', '2026-10-01', 'https://secret.example/x', 'secret');
INSERT INTO plans (id, title, date, status, host_name, user_id, owner_id, created_at, show_to_friends, guests_can_invite, canceled, location, event_info) VALUES
 ('38380000-0000-4000-8000-0000000000e1', 'Rooftop drinks', '2099-12-31', 'active', 'Nelly', 'd', '38380000-0000-4000-8000-000000000002', '2026-11-05', true, true, false, 'secret bar', 'secret info'),
 ('38380000-0000-4000-8000-0000000000e2', 'Private one', '2027-01-01', 'active', 'Nelly', 'd', '38380000-0000-4000-8000-000000000002', '2026-11-04', true, false, false, NULL, NULL),
 ('38380000-0000-4000-8000-0000000000e3', 'Older one', '2027-01-01', 'active', 'Nelly', 'd', '38380000-0000-4000-8000-000000000002', '2026-11-03', DEFAULT, true, false, NULL, NULL),
 ('38380000-0000-4000-8000-0000000000e4', 'Off', '2027-01-01', 'active', 'Nelly', 'd', '38380000-0000-4000-8000-000000000002', '2026-11-02', true, true, true, NULL, NULL);
INSERT INTO activity_sharing (user_id, sharing) VALUES ('38380000-0000-4000-8000-000000000003', true);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '38380000-0000-4000-8000-000000000002', true);
INSERT INTO friend_posts (body, rating, name, address, type, tags) VALUES ('Best broth in town', 5, 'Old Pho', '1 Test St', 'food', ARRAY['cuisine:vietnamese', 'surprise for Me']);
SELECT rep('D1 my own post shows to me, marked as mine, before I share anything',
  (SELECT bool_and(is_own AND kind = 'post') AND count(*) = 1 FROM discover_feed()));
SELECT set_config('request.jwt.claim.sub', '38380000-0000-4000-8000-000000000003', true);
INSERT INTO friend_posts (body, name, address, type) VALUES ('hello', 'Somewhere', '', 'bar');
SELECT set_config('request.jwt.claim.sub', '38380000-0000-4000-8000-000000000001', true);
SELECT rep('D2 a friend who has not been told shares nothing', (SELECT count(*) FROM discover_feed()) = 0);

SELECT set_config('request.jwt.claim.sub', '38380000-0000-4000-8000-000000000002', true);
INSERT INTO activity_sharing (sharing) VALUES (true);
SELECT set_config('request.jwt.claim.sub', '38380000-0000-4000-8000-000000000001', true);
SELECT rep('D3 posts, events and saves, newest first; no private, older or cancelled event, nothing from a pending request',
  (SELECT array_agg(kind || ' ' || name) FROM discover_feed()) = ARRAY['post Old Pho', 'event Rooftop drinks', 'saved Old Pho']);
SELECT rep('D4 nothing personal comes back, and no saved venue or event id',
  (SELECT count(*) FROM discover_feed() f WHERE to_jsonb(f)::text ~ 'secret|surprise|38380000-0000-4000-8000-0000000000[ae]') = 0);
SELECT rep('D5 an event is its name and day only',
  (SELECT event_date = '2099-12-31' AND address = '' AND lat IS NULL AND place_id IS NULL AND NOT is_mine FROM discover_feed() WHERE kind = 'event'));
SELECT rep('D6 paging carries on where the last page ended',
  (SELECT array_agg(n.kind) FROM (SELECT * FROM discover_feed(NULL, NULL, 1)) f, LATERAL discover_feed(f.happened_at, f.item_id, 1) n) = ARRAY['event']);
SELECT rep('D7 a friend''s post cannot be read from the table', (SELECT count(*) FROM friend_posts) = 0);
DELETE FROM friend_posts;
SELECT rep('D8 nor deleted by a friend', (SELECT count(*) FROM discover_feed() WHERE kind = 'post') = 1);

DO $$ BEGIN
  INSERT INTO friend_posts (body, name, address, type) VALUES (repeat('x', 1001), 'A', '', 'bar');
  PERFORM rep('D9 over 1000 characters is refused', false);
EXCEPTION WHEN check_violation THEN PERFORM rep('D9 over 1000 characters is refused', true); END $$;
DO $$ BEGIN
  INSERT INTO friend_posts (user_id, body, name, address, type) VALUES ('38380000-0000-4000-8000-000000000002', 'x', 'A', '', 'bar');
  PERFORM rep('D10 nobody can post as someone else', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('D10 nobody can post as someone else', true); END $$;
DO $$ BEGIN
  INSERT INTO friend_posts (body, name, address, type, created_at) VALUES ('x', 'A', '', 'bar', '2099-01-01');
  -- Where test 01 granted whole tables, the trigger still sets the date.
  PERFORM rep('D11 nor choose the date', (SELECT bool_and(created_at <= now()) FROM friend_posts));
  DELETE FROM friend_posts;
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('D11 nor choose the date', true); END $$;
DO $$ BEGIN
  FOR i IN 1..31 LOOP INSERT INTO friend_posts (body, name, address, type) VALUES ('x', 'A', '', 'bar'); END LOOP;
  PERFORM rep('D12 thirty posts a day', false);
EXCEPTION WHEN raise_exception THEN PERFORM rep('D12 thirty posts a day', true); END $$;

-- Reports
DO $$ BEGIN
  PERFORM report_friend_post((SELECT md5('nothing')::uuid));
  PERFORM rep('D13 only a friend''s post can be reported', false);
EXCEPTION WHEN no_data_found THEN PERFORM rep('D13 only a friend''s post can be reported', true); END $$;
SELECT report_friend_post((SELECT item_id FROM discover_feed() WHERE kind = 'post'));
SELECT rep('D14 a reported post is gone for the person who reported it', (SELECT count(*) FROM discover_feed() WHERE kind = 'post') = 0);
SELECT rep('D15 and the report itself is not readable', (SELECT count(*) FROM friend_post_reports) = 0);
DO $$ BEGIN
  PERFORM admin_resolve_post_report(md5('x')::uuid, true);
  PERFORM rep('D16 only an admin can remove a post', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('D16 only an admin can remove a post', true); END $$;
SELECT set_config('request.jwt.claim.sub', '38380000-0000-4000-8000-000000000003', true);
DO $$ DECLARE p uuid; BEGIN
  RESET ROLE; SELECT id INTO p FROM friend_posts WHERE body LIKE 'Best%'; SET LOCAL ROLE authenticated;
  PERFORM report_friend_post(p);
  PERFORM rep('D17 a stranger who knows the id cannot report it', false);
EXCEPTION WHEN no_data_found THEN PERFORM rep('D17 a stranger who knows the id cannot report it', true); END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '38380000-0000-4000-8000-000000000004', true);
-- Since 20261227120000 a post is a memory, and a report keeps its place too.
SELECT rep('D18 the admin sees the report with the words', (SELECT body LIKE 'Best broth in town%' FROM friend_post_reports));
SELECT admin_resolve_post_report((SELECT post_id FROM friend_post_reports), true);
SELECT rep('D19 and it is marked as done', (SELECT resolved_at IS NOT NULL FROM friend_post_reports));
SELECT set_config('request.jwt.claim.sub', '38380000-0000-4000-8000-000000000002', true);
SELECT rep('D20 the post is removed for its author too', (SELECT count(*) FROM friend_posts) = 0);

-- Turning sharing off hides everything, events and posts included.
INSERT INTO friend_posts (body, name, address, type) VALUES ('again', 'Old Pho', '1 Test St', 'food');
UPDATE activity_sharing SET sharing = false;
SELECT set_config('request.jwt.claim.sub', '38380000-0000-4000-8000-000000000001', true);
SELECT rep('D21 the sharing switch covers everything', (SELECT count(*) FROM discover_feed()) = 0);

-- A co-host cannot show the host's event to the host's friends.
RESET ROLE;
INSERT INTO plan_cohosts (plan_id, user_id, added_by) VALUES ('38380000-0000-4000-8000-0000000000e3', '38380000-0000-4000-8000-000000000001', '38380000-0000-4000-8000-000000000002');
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  UPDATE plans SET show_to_friends = true WHERE id = '38380000-0000-4000-8000-0000000000e3';
  PERFORM rep('D22 only the host decides whether friends see an event', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('D22 only the host decides whether friends see an event', true); END $$;
-- The rule from 20261207140000 must survive: a co-host could otherwise open a private event to everyone.
DO $$ BEGIN
  UPDATE plans SET guests_can_invite = false WHERE id = '38380000-0000-4000-8000-0000000000e3';
  PERFORM rep('D24 only the host decides whether an event is private', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('D24 only the host decides whether an event is private', true); END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  PERFORM discover_feed();
  PERFORM rep('D23 signed out sees nothing', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('D23 signed out sees nothing', true); END $$;
ROLLBACK;
