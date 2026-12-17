\set QUIET on
BEGIN;

-- Saved plans and event info (founder, 10 Dec 2026): each account sees and
-- changes only its own saves, and saving never opens a private event.
INSERT INTO auth.users (id, email) VALUES
  ('b3b3b3b3-0000-4000-8000-000000000001', 'saves-host@example.invalid'),
  ('b3b3b3b3-0000-4000-8000-000000000002', 'saves-guest@example.invalid'),
  ('b3b3b3b3-0000-4000-8000-000000000003', 'saves-stranger@example.invalid');

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  h uuid := 'b3b3b3b3-0000-4000-8000-000000000001';
  g uuid := 'b3b3b3b3-0000-4000-8000-000000000002';
  s uuid := 'b3b3b3b3-0000-4000-8000-000000000003';
  pid uuid; n int; shared jsonb;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  PERFORM set_config('request.headers', '{"x-user-id":"saves-host-device"}', true);
  INSERT INTO plans (title, date, host_name, user_id, owner_id, event_info)
  VALUES ('Saves fixture', current_date + 3, 'Host', 'saves-host-device', h, 'Bring a plate') RETURNING id INTO pid;
  shared := get_shared_plan(pid);
  RAISE NOTICE '%', CASE WHEN shared->'plan'->>'event_info' = 'Bring a plate' THEN 'PASS' ELSE 'FAIL' END || ' shared link carries event info';
  BEGIN
    UPDATE plans SET event_info = repeat('x', 2001) WHERE id = pid;
    RAISE NOTICE 'FAIL event info over 2000 characters accepted';
  EXCEPTION WHEN check_violation THEN RAISE NOTICE 'PASS event info is capped'; END;
  UPDATE plans SET guests_can_invite = false WHERE id = pid;

  PERFORM set_config('request.jwt.claim.sub', g::text, true);
  PERFORM set_config('request.headers', '{"x-user-id":"saves-guest-device"}', true);
  INSERT INTO plan_saves (user_id, plan_id) VALUES (g, pid);
  INSERT INTO plan_saves (user_id, plan_id) VALUES (g, pid) ON CONFLICT (user_id, plan_id) DO NOTHING;
  SELECT count(*) INTO n FROM plan_saves;
  RAISE NOTICE '%', CASE WHEN n = 1 THEN 'PASS' ELSE 'FAIL' END || ' saving twice keeps one';
  shared := get_shared_plan(pid);
  RAISE NOTICE '%', CASE WHEN (shared->>'private')::boolean AND NOT shared ? 'plan' THEN 'PASS' ELSE 'FAIL' END || ' saving does not open a private event';

  PERFORM set_config('request.jwt.claim.sub', s::text, true);
  SELECT count(*) INTO n FROM plan_saves;
  RAISE NOTICE '%', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END || ' strangers cannot see saves';
  DELETE FROM plan_saves WHERE plan_id = pid;
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE '%', CASE WHEN n = 0 THEN 'PASS' ELSE 'FAIL' END || ' strangers cannot delete saves';
  BEGIN
    INSERT INTO plan_saves (user_id, plan_id) VALUES (g, pid);
    RAISE NOTICE 'FAIL saved for someone else';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS cannot save for someone else';
    WHEN unique_violation THEN RAISE NOTICE 'FAIL save reached the table for someone else'; END;
END $$;

RESET ROLE;
SET LOCAL ROLE anon;
DO $$
DECLARE seen bigint := 0;
BEGIN
  -- The test database grants tables more widely than the app does; row security must still hide every save.
  BEGIN
    SELECT count(*) INTO seen FROM plan_saves;
  EXCEPTION WHEN insufficient_privilege THEN seen := 0; END;
  RAISE NOTICE '%', CASE WHEN seen = 0 THEN 'PASS' ELSE 'FAIL' END || ' signed-out visitors cannot read saves';
END $$;
RESET ROLE;
ROLLBACK;
