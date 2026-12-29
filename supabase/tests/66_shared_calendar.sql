\set QUIET on
SET client_min_messages TO notice;

-- A calendar for friends and family (20270118120000): own reminders, colours by kind, birthdays, maybe, album days.
BEGIN;
INSERT INTO auth.users (id, email) SELECT ('66660000-0000-4000-8000-00000000000' || n)::uuid, 'u66' || n || '@x.com' FROM generate_series(1, 3) n;
INSERT INTO profiles (id, display_name) SELECT ('66660000-0000-4000-8000-00000000000' || n)::uuid, 'Person ' || n FROM generate_series(1, 3) n ON CONFLICT (id) DO UPDATE SET display_name = excluded.display_name;
-- 1 and 2 are friends; 3 is a stranger.
INSERT INTO friendships (requester_id, addressee_id, status) VALUES ('66660000-0000-4000-8000-000000000001', '66660000-0000-4000-8000-000000000002', 'accepted');
INSERT INTO plans (id, title, host_name, date, status, user_id, owner_id) VALUES ('66660000-0000-4000-8000-0000000000a1', 'Dinner', 'Person 1', '2099-01-05', 'confirmed', '66660000-0000-4000-8000-000000000001', '66660000-0000-4000-8000-000000000001');
INSERT INTO friend_posts (id, user_id, name, address, type, body, title) VALUES ('66660000-0000-4000-8000-0000000000b1', '66660000-0000-4000-8000-000000000001', 'Trip', '', 'food', '', 'Trip');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '66660000-0000-4000-8000-000000000002', true);
INSERT INTO own_birthday (day, month, year, shared) VALUES (29, 2, 1996, true);
INSERT INTO plan_reminders (plan_id, remind) VALUES ('66660000-0000-4000-8000-0000000000a1', '{}');
SELECT submit_plan_rsvp('66660000-0000-4000-8000-0000000000a1', 'Person 2', 'maybe');
SELECT rep('SC1 maybe is an answer, and mine to read', (SELECT status FROM my_plan_answers()) = 'maybe');
DO $$ BEGIN PERFORM set_album_day('66660000-0000-4000-8000-0000000000b1', '2020-01-01'); PERFORM rep('SC2 only the host moves an album', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('SC2 only the host moves an album', true); END $$;
DO $$ BEGIN PERFORM birthdays_of('66660000-0000-4000-8000-000000000001'); PERFORM rep('SC3 nobody reads another calendar', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('SC3 nobody reads another calendar', true); END $$;

SELECT set_config('request.jwt.claim.sub', '66660000-0000-4000-8000-000000000001', true);
INSERT INTO birthdays (name, day, month) VALUES ('Mum', 3, 5);
SELECT rep('SC4 my people and a friend who shares', (SELECT array_agg(name ORDER BY name) FROM my_birthdays()) = ARRAY['Mum', 'Person 2']);
INSERT INTO birthdays (friend_id, note, remind) VALUES ('66660000-0000-4000-8000-000000000002', 'Book', '{day}');
SELECT rep('SC5 my own note and reminder for a friend', (SELECT note || remind::text FROM my_birthdays() WHERE friend_id IS NOT NULL) = 'Book{day}');
SELECT rep('SC6 their settings stay theirs', (SELECT count(*) FROM own_birthday) + (SELECT count(*) FROM plan_reminders) = 0);
DO $$ BEGIN INSERT INTO birthdays (name, day, month) VALUES ('Nobody', 31, 4); PERFORM rep('SC7 only real days', false);
EXCEPTION WHEN check_violation THEN PERFORM rep('SC7 only real days', true); END $$;
INSERT INTO calendar_labels (key, color) VALUES ('birthday', 'pink');
INSERT INTO calendar_labels (key, name) VALUES ('green', 'Family');
DO $$ BEGIN INSERT INTO calendar_labels (key, color) VALUES ('host', 'url(x)'); PERFORM rep('SC8 only the app''s colours', false);
EXCEPTION WHEN check_violation THEN PERFORM rep('SC8 only the app''s colours', true); END $$;
SELECT set_album_day('66660000-0000-4000-8000-0000000000b1', '2020-01-04', '2020-01-06');
SELECT rep('SC9 an album is on the days its host says', (SELECT day_set = '2020-01-04' AND day_end = '2020-01-06' AND (day AT TIME ZONE 'Australia/Sydney')::date = '2020-01-04' FROM album_facts()));
DO $$ BEGIN PERFORM set_album_day('66660000-0000-4000-8000-0000000000b1', '2098-01-01'); PERFORM rep('SC10 not a day to come', false);
EXCEPTION WHEN raise_exception THEN PERFORM rep('SC10 not a day to come', true); END $$;

SELECT set_config('request.jwt.claim.sub', '66660000-0000-4000-8000-000000000003', true);
SELECT rep('SC11 a stranger sees none of it', (SELECT count(*) FROM my_birthdays()) + (SELECT count(*) FROM birthdays) + (SELECT count(*) FROM calendar_labels) + (SELECT count(*) FROM own_birthday) = 0);

RESET ROLE;
SELECT rep('SC12 no reminders for who wants none, the usual for others', reminders_for('66660000-0000-4000-8000-000000000002', '66660000-0000-4000-8000-0000000000a1') = '{}' AND reminders_for('66660000-0000-4000-8000-000000000001', '66660000-0000-4000-8000-0000000000a1') = '{day,2h}');
SELECT rep('SC13 the jobs still run', queue_event_reminders() >= 0 AND queue_calendar_reminders() >= 0);
UPDATE own_birthday SET shared = false;
SELECT rep('SC14 no longer shared, no longer seen', NOT EXISTS (SELECT 1 FROM birthdays_of('66660000-0000-4000-8000-000000000001') WHERE friend_id IS NOT NULL));
SET LOCAL ROLE anon;
DO $$ DECLARE t text; found boolean; seen boolean := false; BEGIN
  -- Closed either way: no permission at all, or no rows.
  PERFORM set_config('request.jwt.claim.sub', '', true);
  FOREACH t IN ARRAY ARRAY['birthdays', 'own_birthday', 'plan_reminders', 'calendar_labels'] LOOP
    BEGIN EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I)', t) INTO found; seen := seen OR found; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;
  RESET ROLE;
  PERFORM rep('SC15 signed-out visitors see nothing', NOT seen);
END $$;
ROLLBACK;
