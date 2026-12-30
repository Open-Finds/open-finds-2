\set QUIET on
SET client_min_messages TO notice;

-- Guests hear when places change (20270125120000). 1 hosts; 2 said yes; 3 said maybe; 4 said no; 5 is a co-host.
BEGIN;
CREATE FUNCTION pg_temp.u(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('71710000-0000-4000-8000-00000000000' || n)::uuid $$;
CREATE FUNCTION pg_temp.be(n int) RETURNS void LANGUAGE sql AS $$ SELECT set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated')::text, true), set_config('request.jwt.claim.sub', pg_temp.u(n)::text, true) $$;
CREATE FUNCTION pg_temp.p() RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT '71710000-0000-4000-8000-0000000000aa'::uuid $$;
CREATE FUNCTION pg_temp.said(n int) RETURNS text LANGUAGE sql AS $$ SELECT string_agg(body, ' // ' ORDER BY created_at) FROM public.notifications WHERE user_id = pg_temp.u(n) AND group_key LIKE 'places:%' $$;
CREATE FUNCTION pg_temp.asked() RETURNS boolean LANGUAGE sql AS $$ SELECT confirm_needed FROM public.rsvps WHERE plan_id = pg_temp.p() AND auth_uid = pg_temp.u(2) $$;
CREATE FUNCTION pg_temp.ids() RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name, 'address', address, 'time', time, 'day', day) ORDER BY sort_order) FROM public.stops WHERE plan_id = pg_temp.p() $$;
-- A fresh start: everybody has been told and has answered.
CREATE FUNCTION pg_temp.fresh() RETURNS void LANGUAGE sql AS $$ DELETE FROM public.notifications WHERE data->>'plan_id' = pg_temp.p()::text; UPDATE public.rsvps SET confirm_needed = false WHERE plan_id = pg_temp.p() $$;
INSERT INTO auth.users (id, email) SELECT pg_temp.u(n), 'u' || n || '71@x.invalid' FROM generate_series(1, 5) n ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) SELECT pg_temp.u(n), 'M' || n FROM generate_series(1, 5) n ON CONFLICT (id) DO NOTHING;
INSERT INTO plans (id, title, host_name, date, start_time, status, owner_id, canceled) SELECT pg_temp.p(), 'Crawl', 'M1', (now() AT TIME ZONE 'Australia/Sydney')::date + 10, TIME '18:00', 'active', pg_temp.u(1), false;
SELECT pg_temp.be(1);
INSERT INTO stops (plan_id, user_id, name, address, time, sort_order) VALUES (pg_temp.p(), 'x', 'Alpha', '', '18:00', 0), (pg_temp.p(), 'x', 'Beta', '', '19:00', 1);
INSERT INTO rsvps (plan_id, name, status, auth_uid) VALUES (pg_temp.p(), 'M2', 'in', pg_temp.u(2)), (pg_temp.p(), 'M3', 'maybe', pg_temp.u(3)), (pg_temp.p(), 'M4', 'declined', pg_temp.u(4));
INSERT INTO plan_cohosts (plan_id, user_id) VALUES (pg_temp.p(), pg_temp.u(5));
SELECT pg_temp.fresh();

INSERT INTO stops (plan_id, user_id, name, address, time, sort_order) VALUES (pg_temp.p(), 'x', 'Gamma', '', '20:00', 2);
SELECT rep('S1 a place added at the end is told, with nothing to answer', pg_temp.said(2) = 'Added Gamma.' AND NOT pg_temp.asked());
SELECT rep('S2 to somebody who said maybe and a co-host too', pg_temp.said(3) = 'Added Gamma.' AND pg_temp.said(5) = 'Added Gamma.');
SELECT rep('S3 not to who said no, or who changed it', pg_temp.said(4) IS NULL AND pg_temp.said(1) IS NULL);
INSERT INTO stops (plan_id, user_id, name, address, time, sort_order) VALUES (pg_temp.p(), 'x', 'Delta', '', '21:00', 3);
DELETE FROM stops WHERE plan_id = pg_temp.p() AND name = 'Beta';
SELECT rep('S4 more changes stay one notice', pg_temp.said(2) = 'Added Gamma and Delta. Removed Beta.');
SELECT rep('S5 its phone message waits 5 minutes from the last change', (SELECT push_state = 'pending' AND push_after = now() + interval '5 minutes' AND title = 'Crawl: places changed' FROM notifications WHERE user_id = pg_temp.u(2) AND group_key LIKE 'places:%'));
DELETE FROM stops WHERE plan_id = pg_temp.p() AND name IN ('Gamma', 'Delta');
INSERT INTO stops (plan_id, user_id, name, address, time, sort_order) VALUES (pg_temp.p(), 'x', 'Beta', '', '19:00', 1);
SELECT rep('S6 everything put back: no notice at all', pg_temp.said(2) IS NULL AND pg_temp.said(3) IS NULL);

UPDATE stops SET time = '19:30', address = '2 King St' WHERE plan_id = pg_temp.p() AND name = 'Beta';
SELECT rep('S7 a place''s own time or address is not a change of places', pg_temp.said(2) IS NULL);

UPDATE stops SET sort_order = 1 - sort_order WHERE plan_id = pg_temp.p();
SELECT rep('S8 another first place asks again', pg_temp.said(2) = 'The places are in a new order. Now starting at Beta. Still in?' AND pg_temp.asked());
SELECT rep('S9 in the words of a maybe', pg_temp.said(3) = 'The places are in a new order. Now starting at Beta. Can you make it?');
UPDATE stops SET sort_order = 1 - sort_order WHERE plan_id = pg_temp.p();
SELECT rep('S10 put back: nobody has to answer', pg_temp.said(2) IS NULL AND NOT pg_temp.asked());

UPDATE stops SET name = 'Omega' WHERE plan_id = pg_temp.p() AND name = 'Alpha';
SELECT rep('S11 a swapped first place is one notice, not two', pg_temp.said(2) = 'Omega instead of Alpha. Now starting at Omega. Still in?' AND (SELECT count(*) = 1 FROM notifications WHERE user_id = pg_temp.u(2) AND data->>'plan_id' = pg_temp.p()::text));
UPDATE plans SET start_time = TIME '17:00' WHERE id = pg_temp.p();
UPDATE stops SET name = 'Alpha' WHERE plan_id = pg_temp.p() AND name = 'Omega';
SELECT rep('S12 put back after the time moved: the time still needs an answer', pg_temp.said(2) IS NULL AND pg_temp.asked());
SELECT pg_temp.fresh();

UPDATE plans SET location = 'Town Hall' WHERE id = pg_temp.p();
SELECT pg_temp.fresh();
UPDATE stops SET name = 'Omega' WHERE plan_id = pg_temp.p() AND name = 'Alpha';
SELECT rep('S13 when they meet elsewhere first, nobody has to answer again', pg_temp.said(2) = 'Omega instead of Alpha.' AND NOT pg_temp.asked());
UPDATE notifications SET push_state = 'sent' WHERE user_id = pg_temp.u(2);
INSERT INTO stops (plan_id, user_id, name, address, time, sort_order) VALUES (pg_temp.p(), 'x', 'Gamma', '', '20:00', 2);
SELECT rep('S14 after the phone message, a later change is a new notice', (SELECT count(*) = 2 AND bool_or(body = 'Added Gamma.') FROM notifications WHERE user_id = pg_temp.u(2) AND group_key LIKE 'places:%'));
SELECT pg_temp.fresh();

UPDATE plans SET location = NULL WHERE id = pg_temp.p();
SET LOCAL ROLE authenticated;
SELECT count(*) AS saved FROM save_plan_stops(pg_temp.p(), (pg_temp.ids() - 1) || '[{"name":"Zeta","address":"","time":"22:00"}]') \gset
RESET ROLE;
SELECT rep('S15 Edit plan''s one save: a swap, as the signed-in host', pg_temp.said(2) = 'Zeta instead of Beta.' AND NOT pg_temp.asked());
SELECT pg_temp.fresh();
SELECT pg_temp.be(5);
DELETE FROM stops WHERE plan_id = pg_temp.p() AND name = 'Zeta';
SELECT rep('S16 a co-host''s change is told to the host', pg_temp.said(1) = 'Removed Zeta.' AND pg_temp.said(5) IS NULL);
SELECT pg_temp.fresh();

INSERT INTO stops (plan_id, user_id, name, address, time, sort_order) VALUES (pg_temp.p(), 'x', 'Place to be confirmed', '', '20:00', 9);
SELECT rep('S17 "Place to be confirmed" is not a place', pg_temp.said(2) IS NULL);
UPDATE plans SET date = (now() AT TIME ZONE 'Australia/Sydney')::date - 3, end_date = NULL WHERE id = pg_temp.p();
SELECT pg_temp.fresh();
INSERT INTO stops (plan_id, user_id, name, address, time, sort_order) VALUES (pg_temp.p(), 'x', 'Late', '', '20:00', 10);
SELECT rep('S18 a plan that is over tells nobody', pg_temp.said(2) IS NULL);
SELECT rep('S19 long lists are cut short', places_changed_words('[]', '[{"name":"A"},{"name":"B"},{"name":"C"},{"name":"D"}]') = 'Added A, B and 2 more.');
SELECT rep('S20 nobody can call it', NOT has_function_privilege('authenticated', 'public.notify_places_change()', 'EXECUTE') AND NOT has_function_privilege('anon', 'public.places_changed_words(jsonb,jsonb)', 'EXECUTE'));
DELETE FROM plans WHERE id = pg_temp.p();
SELECT rep('S21 a plan can still be deleted', NOT EXISTS (SELECT 1 FROM stops WHERE plan_id = pg_temp.p()));
ROLLBACK;
