\set QUIET on
BEGIN;

-- Co-hosts (founder, 7 Dec 2026): friends the host adds can edit the event,
-- never cancel or delete it, and never add co-hosts themselves.
INSERT INTO auth.users (id, email) VALUES
  ('a1a1a1a1-0000-4000-8000-000000000001', 'cohost-host@example.invalid'),
  ('a1a1a1a1-0000-4000-8000-000000000002', 'cohost-friend@example.invalid'),
  ('a1a1a1a1-0000-4000-8000-000000000003', 'cohost-stranger@example.invalid');
INSERT INTO friendships (requester_id, addressee_id, status)
VALUES ('a1a1a1a1-0000-4000-8000-000000000001', 'a1a1a1a1-0000-4000-8000-000000000002', 'accepted');

SET LOCAL ROLE authenticated;

DO $$
DECLARE
  h uuid := 'a1a1a1a1-0000-4000-8000-000000000001';
  f uuid := 'a1a1a1a1-0000-4000-8000-000000000002';
  s uuid := 'a1a1a1a1-0000-4000-8000-000000000003';
  pid uuid; sid uuid; n int;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  PERFORM set_config('request.headers', '{"x-user-id":"cohost-host-device"}', true);
  INSERT INTO plans (title, date, host_name, user_id, owner_id)
  VALUES ('Co-host fixture', current_date + 3, 'Host', 'cohost-host-device', h) RETURNING id INTO pid;
  INSERT INTO stops (plan_id, name, address, time, sort_order, user_id)
  VALUES (pid, 'A', 'Somewhere', '19:00', 0, 'cohost-host-device') RETURNING id INTO sid;
  INSERT INTO plan_cohosts (plan_id, user_id) VALUES (pid, f);
  BEGIN
    INSERT INTO plan_cohosts (plan_id, user_id) VALUES (pid, s);
    RAISE EXCEPTION 'A stranger must not become a co-host';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('request.jwt.claim.sub', s::text, true);
  PERFORM set_config('request.headers', '{"x-user-id":"cohost-stranger-device"}', true);
  SELECT count(*) INTO n FROM plans WHERE id = pid;
  IF n <> 0 THEN RAISE EXCEPTION 'A stranger can see the plan'; END IF;
  UPDATE plans SET title = 'x' WHERE id = pid; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'A stranger can edit the plan'; END IF;

  PERFORM set_config('request.jwt.claim.sub', f::text, true);
  PERFORM set_config('request.headers', '{"x-user-id":"cohost-friend-device"}', true);
  UPDATE plans SET title = 'Co-host edit' WHERE id = pid; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'A co-host cannot edit the plan'; END IF;
  UPDATE stops SET time = '18:30' WHERE id = sid; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'A co-host cannot edit a stop'; END IF;
  BEGIN
    UPDATE plans SET canceled = true WHERE id = pid;
    RAISE EXCEPTION 'A co-host must not cancel the plan';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  DELETE FROM plans WHERE id = pid; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 0 THEN RAISE EXCEPTION 'A co-host deleted the plan'; END IF;
  BEGIN
    INSERT INTO plan_cohosts (plan_id, user_id) VALUES (pid, h);
    RAISE EXCEPTION 'A co-host must not add co-hosts';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  DELETE FROM plan_cohosts WHERE plan_id = pid AND user_id = f; GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 1 THEN RAISE EXCEPTION 'A co-host cannot step down'; END IF;
  SELECT count(*) INTO n FROM plans WHERE id = pid;
  IF n <> 0 THEN RAISE EXCEPTION 'A former co-host can still see the plan'; END IF;

  RAISE NOTICE 'Plan co-hosts: PASS';
END;
$$;

ROLLBACK;
