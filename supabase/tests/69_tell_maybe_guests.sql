\set QUIET on
SET client_min_messages TO notice;

-- Who is told when a plan changes (20270122120000). 1 hosts; 2 said yes; 3 said maybe; 4 said no; 5 was invited and has not answered.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('69690000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.said(n int) RETURNS text LANGUAGE sql AS $$ SELECT title || ' | ' || body FROM public.notifications WHERE user_id = pg_temp.u(n) AND group_key IS NOT NULL $$;
CREATE FUNCTION pg_temp.day() RETURNS date LANGUAGE sql AS $$ SELECT (now() AT TIME ZONE 'Australia/Sydney')::date + 10 $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '69@x.invalid' FROM generate_series(1, 5) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'M' || n FROM generate_series(1, 5) n ON CONFLICT (id) DO NOTHING;
CREATE TEMP TABLE ids AS SELECT gen_random_uuid() AS plan;
INSERT INTO plans (id, title, host_name, date, start_time, end_time, end_date, status, owner_id, canceled) SELECT plan, 'Coffee', 'M1', pg_temp.day(), TIME '00:00', TIME '23:59', pg_temp.day(), 'active', pg_temp.u(1), false FROM ids;
INSERT INTO rsvps (plan_id, name, status, auth_uid) SELECT plan, 'M2', 'in', pg_temp.u(2) FROM ids;
INSERT INTO rsvps (plan_id, name, status, auth_uid) SELECT plan, 'M3', 'maybe', pg_temp.u(3) FROM ids;
INSERT INTO rsvps (plan_id, name, status, auth_uid) SELECT plan, 'M4', 'declined', pg_temp.u(4) FROM ids;
INSERT INTO plan_invites (plan_id, invited_user_id, invited_by) SELECT plan, pg_temp.u(5), pg_temp.u(1) FROM ids;

SELECT pg_temp.be(1);
UPDATE plans SET start_time = TIME '10:00' WHERE id = (SELECT plan FROM ids);
SELECT rep('T1 a first time is not "moved"', pg_temp.said(2) LIKE 'Coffee has a time | Now %, 10am. Still in?');
UPDATE plans SET start_time = TIME '14:00' WHERE id = (SELECT plan FROM ids);
SELECT rep('T2 somebody who said maybe hears that it moved', pg_temp.said(3) LIKE 'Coffee moved | Now %, 2pm. Can you make it?');
SELECT rep('T3 so does somebody coming, in their own words', pg_temp.said(2) LIKE 'Coffee moved | Now %, 2pm. Still in?');
SELECT rep('T4 not the one who said no, the one who has not answered, or the host', pg_temp.said(4) IS NULL AND pg_temp.said(5) IS NULL AND pg_temp.said(1) IS NULL);
SELECT rep('T5 only a yes has to be confirmed again', (SELECT bool_and(COALESCE(confirm_needed, false) = (status = 'in')) FROM rsvps WHERE plan_id = (SELECT plan FROM ids) AND NOT COALESCE(is_host, false)));

UPDATE rsvps SET confirm_needed = false WHERE plan_id = (SELECT plan FROM ids);
UPDATE plans SET location = 'Town Hall steps' WHERE id = (SELECT plan FROM ids);
SELECT rep('T6 where to meet first is told', pg_temp.said(2) = 'Where to meet: Coffee | Meet at Town Hall steps.' AND pg_temp.said(3) = 'Where to meet: Coffee | Meet at Town Hall steps.');
SELECT rep('T7 and nobody has to answer again for it', NOT EXISTS (SELECT 1 FROM rsvps WHERE plan_id = (SELECT plan FROM ids) AND confirm_needed));
UPDATE plans SET location = 'Central', start_time = TIME '13:30' WHERE id = (SELECT plan FROM ids);
SELECT rep('T8 another place and time are one notice', pg_temp.said(2) LIKE 'Coffee moved | Now %, 1:30pm. Meet at Central. Still in?');

UPDATE plans SET start_time = TIME '00:00' WHERE id = (SELECT plan FROM ids);
SELECT rep('T9 all day never says 12am', pg_temp.said(2) NOT LIKE '%12am%');
SELECT rep('T10 a day before, only people coming are reminded', NOT EXISTS (SELECT 1 FROM plan_audience((SELECT plan FROM ids), 'coming') a WHERE a.user_id = pg_temp.u(3)));
SELECT rep('T11 an album is never a memory', pg_get_functiondef('public.set_memory_people(uuid,uuid[])'::regprocedure) LIKE '%added you to an album%' AND pg_get_functiondef('public.notify_friend_post()'::regprocedure) LIKE '%''album''%');
ROLLBACK;
