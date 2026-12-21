\set QUIET on
SET client_min_messages TO notice;

-- The notification plan (20261230120000). 1 hosts; 2 said yes; 3 was invited
-- and hasn't answered; 4 said no; 5 is in an invited group.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('48480000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.try(q text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE q; RETURN 'ok'; EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE; END $$;
CREATE FUNCTION pg_temp.notes(n int, t text) RETURNS bigint LANGUAGE sql AS $$ SELECT count(*) FROM public.notifications WHERE user_id = pg_temp.u(n) AND type = t $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '48@x.invalid' FROM generate_series(1, 5) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'N' || n FROM generate_series(1, 5) n ON CONFLICT (id) DO NOTHING;
CREATE TEMP TABLE ids AS SELECT gen_random_uuid() AS plan, gen_random_uuid() AS grp;
INSERT INTO plans (id, title, host_name, date, status, owner_id, canceled) SELECT plan, 'Dinner', 'N1', DATE '2099-12-31', 'active', pg_temp.u(1), false FROM ids;
INSERT INTO rsvps (plan_id, name, status, auth_uid) SELECT plan, 'N2', 'in', pg_temp.u(2) FROM ids;
INSERT INTO rsvps (plan_id, name, status, auth_uid) SELECT plan, 'N4', 'declined', pg_temp.u(4) FROM ids;
INSERT INTO plan_invites (plan_id, invited_user_id, invited_by) SELECT plan, pg_temp.u(3), pg_temp.u(1) FROM ids;
INSERT INTO friend_groups (id, owner_id, name) SELECT grp, pg_temp.u(1), 'Crew' FROM ids;
INSERT INTO friend_group_members (group_id, user_id) SELECT grp, pg_temp.u(5) FROM ids;
INSERT INTO plan_invites (plan_id, group_id, invited_by) SELECT plan, grp, pg_temp.u(1) FROM ids;

-- The host sets the date.
SELECT pg_temp.be(1);
UPDATE plans SET date = (now() AT TIME ZONE 'Australia/Sydney')::date + 10, start_time = TIME '19:00' WHERE id = (SELECT plan FROM ids);
SELECT rep('N1 date set reaches the yes, the unanswered and the group', pg_temp.notes(2, 'plan_date_set') = 1 AND pg_temp.notes(3, 'plan_date_set') = 1 AND pg_temp.notes(5, 'plan_date_set') = 1);
SELECT rep('N2 not the host who did it, nor the one who said no', pg_temp.notes(1, 'plan_date_set') = 0 AND pg_temp.notes(4, 'plan_date_set') = 0);
SELECT rep('N3 it waits to be pushed', (SELECT bool_and(push_state = 'pending' AND push_after > now()) FROM notifications WHERE data->>'plan_id' = (SELECT plan FROM ids)::text));
SELECT rep('N4 the guest who said yes is asked to confirm again', (SELECT confirm_needed FROM rsvps WHERE auth_uid = pg_temp.u(2)));
SELECT rep('N5 the event goes back to the top of Discover, labelled', (SELECT bumped_at IS NOT NULL AND bump_label LIKE 'Date set: %7pm' FROM plans WHERE id = (SELECT plan FROM ids)));

-- A minute later the host changes the time: one notice each, saying the latest.
UPDATE plans SET start_time = TIME '20:30' WHERE id = (SELECT plan FROM ids);
SELECT rep('N6 a quick second change is the same notice, not a second buzz',
  (SELECT count(*) FROM notifications WHERE user_id = pg_temp.u(2) AND group_key = 'plan:' || (SELECT plan FROM ids)::text) = 1
  AND (SELECT body LIKE 'Now %8:30pm. Still in?' FROM notifications WHERE user_id = pg_temp.u(2) AND group_key = 'plan:' || (SELECT plan FROM ids)::text));
SELECT rep('N7 a time change only reaches people coming', pg_temp.notes(3, 'plan_changed') = 0);

-- The guest answers again.
SELECT pg_temp.be(2);
UPDATE rsvps SET status = 'in' WHERE auth_uid = pg_temp.u(2);
SELECT rep('N8 answering again clears "please confirm"', NOT (SELECT confirm_needed FROM rsvps WHERE auth_uid = pg_temp.u(2)));

-- Settings are private.
INSERT INTO notification_settings (user_id, friends) VALUES (pg_temp.u(2), false);
SET LOCAL ROLE authenticated;
SELECT rep('N9 people see only their own switches', (SELECT count(*) FROM notification_settings) = 1);
SELECT rep('N10 and cannot write someone else''s',
  pg_temp.try($q$INSERT INTO notification_settings (user_id) VALUES ('48480000-0000-4000-8000-000000000003')$q$) <> 'ok');
SELECT rep('N11 nobody can send themselves plan notices directly',
  pg_temp.try($q$SELECT public.notify_plan(gen_random_uuid(), 'plan_changed', 'x', 'y', 'coming')$q$) <> 'ok');
RESET ROLE;

-- The host cancels.
SELECT pg_temp.be(1);
UPDATE plans SET canceled = true WHERE id = (SELECT plan FROM ids);
SELECT rep('N12 cancelling reaches everyone still invited', pg_temp.notes(3, 'plan_canceled') = 1 AND pg_temp.notes(5, 'plan_canceled') = 1 AND pg_temp.notes(4, 'plan_canceled') = 0);

-- Bell-only kinds are never queued; reminders run.
INSERT INTO notifications (user_id, type, title, body, data) VALUES (pg_temp.u(1), 'post_like', 'x', 'y', '{}');
SELECT rep('N13 likes stay in the bell', (SELECT push_state IS NULL FROM notifications WHERE user_id = pg_temp.u(1) AND type = 'post_like'));
SELECT rep('N14 reminders run', public.queue_event_reminders() >= 0);
ROLLBACK;
