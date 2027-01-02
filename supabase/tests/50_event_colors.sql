\set QUIET on
SET client_min_messages TO notice;

-- Event colours (20270101120000): each person's own, never anyone else's.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
 ('50500000-0000-4000-8000-000000000001', 'host50@x.com'),
 ('50500000-0000-4000-8000-000000000002', 'guest50@x.com') ON CONFLICT DO NOTHING;
INSERT INTO plans (id, title, date, host_name, type, status, user_id, owner_id) VALUES
 ('50500000-0000-4000-8000-0000000000a1', 'Dinner', '2099-01-01', 'Host', 'food', 'confirmed',
  '50500000-0000-4000-8000-000000000001', '50500000-0000-4000-8000-000000000001');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', '50500000-0000-4000-8000-000000000001', true);
INSERT INTO event_colors (plan_id, color) VALUES ('50500000-0000-4000-8000-0000000000a1', 'pink');
INSERT INTO event_colors (plan_id, color) VALUES ('50500000-0000-4000-8000-0000000000a1', 'green')
  ON CONFLICT (user_id, plan_id) DO UPDATE SET color = excluded.color;
SELECT rep('EC1 own colour saved and changed', (SELECT array_agg(color) FROM event_colors) = ARRAY['green']);
DO $$ BEGIN
  UPDATE event_colors SET color = 'url(x)';
  PERFORM rep('EC2 only the app''s colours', false);
EXCEPTION WHEN check_violation THEN PERFORM rep('EC2 only the app''s colours', true); END $$;

SELECT set_config('request.jwt.claim.sub', '50500000-0000-4000-8000-000000000002', true);
SELECT rep('EC3 cannot see someone else''s', (SELECT count(*) FROM event_colors) = 0);
UPDATE event_colors SET color = 'red';
DELETE FROM event_colors;
INSERT INTO event_colors (plan_id, color) VALUES ('50500000-0000-4000-8000-0000000000a1', 'navy');
SELECT rep('EC4 a guest has their own', (SELECT array_agg(color) FROM event_colors) = ARRAY['navy']);
DO $$ BEGIN
  INSERT INTO event_colors (user_id, plan_id, color) VALUES ('50500000-0000-4000-8000-000000000001', '50500000-0000-4000-8000-0000000000a1', 'red')
    ON CONFLICT (user_id, plan_id) DO UPDATE SET color = excluded.color;
  PERFORM rep('EC5 cannot write for someone else', false);
EXCEPTION WHEN insufficient_privilege THEN PERFORM rep('EC5 cannot write for someone else', true); END $$;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', true);
DO $$ DECLARE seen int; BEGIN
  BEGIN SELECT count(*) INTO seen FROM event_colors; EXCEPTION WHEN insufficient_privilege THEN seen := 0; END;
  PERFORM rep('EC6 signed-out visitors see nothing', seen = 0);
END $$;

RESET ROLE;
SELECT rep('EC7 the host''s colour is untouched', (SELECT color FROM event_colors WHERE user_id = '50500000-0000-4000-8000-000000000001') = 'green');
DELETE FROM plans WHERE id = '50500000-0000-4000-8000-0000000000a1';
SELECT rep('EC8 deleting an event removes its colours', NOT EXISTS (SELECT 1 FROM event_colors WHERE plan_id = '50500000-0000-4000-8000-0000000000a1'));
ROLLBACK;
