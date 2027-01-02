\set QUIET on
SET client_min_messages TO notice;

-- Review reminders wait for the last day of a plan over several days (20261221120000).
BEGIN;
INSERT INTO auth.users (id, email) VALUES ('39390000-0000-4000-8000-00000000000a', 'hal39@x.com'), ('39390000-0000-4000-8000-00000000000d', 'ola39@x.com') ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, display_name) VALUES ('39390000-0000-4000-8000-00000000000a', 'Hal'), ('39390000-0000-4000-8000-00000000000d', 'Ola') ON CONFLICT (id) DO NOTHING;
INSERT INTO venue_partners (id, owner_id, business_name, address, type, contact_name, contact_email, approved)
VALUES ('39390000-0000-4000-8000-0000000000f1', '39390000-0000-4000-8000-00000000000d', 'Trip Ramen', '1 St', 'food', 'O', 'o39@x.com', true);
INSERT INTO plans (id, title, date, host_name, user_id, owner_id) VALUES
 ('39390000-0000-4000-8000-0000000000e1', 'Still away', (now() AT TIME ZONE 'Australia/Sydney')::date - 2, 'Hal', 'dev', '39390000-0000-4000-8000-00000000000a'),
 ('39390000-0000-4000-8000-0000000000e2', 'Back home', (now() AT TIME ZONE 'Australia/Sydney')::date - 10, 'Hal', 'dev', '39390000-0000-4000-8000-00000000000a');
INSERT INTO stops (plan_id, name, address, time, sort_order, user_id, day) VALUES
 ('39390000-0000-4000-8000-0000000000e1', 'Trip Ramen', '1 St', '10:00', 0, 'dev', 1),
 ('39390000-0000-4000-8000-0000000000e1', 'Last stop', '2 St', '10:00', 1, 'dev', 5),
 ('39390000-0000-4000-8000-0000000000e2', 'Trip Ramen', '1 St', '10:00', 0, 'dev', 1),
 ('39390000-0000-4000-8000-0000000000e2', 'Last stop', '2 St', '10:00', 1, 'dev', 10);
SELECT rep('R1 nothing while the trip is still on', NOT EXISTS (SELECT 1 FROM due_review_reminders(true) WHERE plan_id = '39390000-0000-4000-8000-0000000000e1'));
SELECT rep('R2 once it is over, about every day of it', (SELECT venue_names FROM due_review_reminders(true) WHERE plan_id = '39390000-0000-4000-8000-0000000000e2') = ARRAY['Trip Ramen']);
ROLLBACK;
