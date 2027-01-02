\set QUIET on
BEGIN;

-- Event answers follow the event's privacy (security check, 16 Dec 2026, ROB-52):
-- no function hands out a guest's phone key, and a stop on a private event only
-- takes answers from people who can open that event.
INSERT INTO auth.users (id, email) VALUES
  ('c3c3c3c3-0000-4000-8000-000000000001', 'ea-host@example.invalid'),
  ('c3c3c3c3-0000-4000-8000-000000000002', 'ea-invited@example.invalid'),
  ('c3c3c3c3-0000-4000-8000-000000000003', 'ea-stranger@example.invalid');

CREATE FUNCTION pg_temp.answer(p_stop uuid, p_status text, p_key text) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM submit_stop_rsvp(p_stop, 'Guest', p_status, p_key);
  RETURN 'ok';
EXCEPTION WHEN others THEN RETURN SQLERRM;
END $$;

DO $$
DECLARE
  h uuid := 'c3c3c3c3-0000-4000-8000-000000000001';
  i uuid := 'c3c3c3c3-0000-4000-8000-000000000002';
  s uuid := 'c3c3c3c3-0000-4000-8000-000000000003';
  kP text := 'ea-test-key-p-pppppppppppppp';
  kS text := 'ea-test-key-s-ssssssssssssss';
  pid uuid; sid uuid; rid uuid; j jsonb;
BEGIN
  INSERT INTO plans (title, date, host_name, user_id, owner_id)
  VALUES ('Answers', current_date + 3, 'Host', 'ea-host-device', h) RETURNING id INTO pid;
  INSERT INTO stops (plan_id, name, address, time, sort_order)
  VALUES (pid, 'Stop', '1 Test St', '18:00', 0) RETURNING id INTO sid;

  -- The leaking function is gone, whatever its arguments.
  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'set_rsvp_decline_reason') THEN
    RAISE EXCEPTION 'E1 set_rsvp_decline_reason still exists';
  END IF;

  -- Public event: anyone with the link answers, and no key comes back.
  PERFORM set_config('request.jwt.claim.sub', '', true);
  j := submit_stop_rsvp(sid, 'Open guest', 'in', kS);
  IF j->>'status' <> 'in' THEN RAISE EXCEPTION 'E2 public event refused an answer'; END IF;
  IF j ? 'guest_key' OR j ? 'user_id' THEN RAISE EXCEPTION 'E3 a secret key came back'; END IF;

  -- Private event with a password.
  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  UPDATE plans SET guests_can_invite = false WHERE id = pid;
  PERFORM set_plan_password(pid, 'Sunset42');
  IF pg_temp.answer(sid, 'in', NULL) <> 'ok' THEN RAISE EXCEPTION 'E4 the host was refused'; END IF;
  INSERT INTO plan_invites (plan_id, invited_user_id, invited_by) VALUES (pid, i, h);

  PERFORM set_config('request.jwt.claim.sub', i::text, true);
  IF pg_temp.answer(sid, 'in', NULL) <> 'ok' THEN RAISE EXCEPTION 'E5 an invited guest was refused'; END IF;
  PERFORM set_config('request.jwt.claim.sub', s::text, true);
  IF pg_temp.answer(sid, 'in', kS) NOT LIKE 'This is a private event%' THEN RAISE EXCEPTION 'E6 a signed-in stranger answered'; END IF;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  -- kS answered while the event was public: it cannot change that answer now.
  IF pg_temp.answer(sid, 'out', kS) NOT LIKE 'This is a private event%' THEN RAISE EXCEPTION 'E7 a signed-out stranger answered'; END IF;

  -- Password guest: in, until the host removes them.
  IF NOT unlock_private_plan(pid, 'Sunset42', kP) THEN RAISE EXCEPTION 'E8 right password refused'; END IF;
  IF pg_temp.answer(sid, 'in', kP) <> 'ok' THEN RAISE EXCEPTION 'E9 a password guest was refused'; END IF;
  rid := (submit_plan_rsvp(pid, 'Password guest', 'in', NULL, kP)->>'id')::uuid;
  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  PERFORM remove_plan_guest(rid);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  IF pg_temp.answer(sid, 'out', kP) NOT LIKE 'This is a private event%' THEN RAISE EXCEPTION 'E10 a removed guest answered'; END IF;

  IF (SELECT count(*) FROM stop_rsvps WHERE stop_id = sid) <> 4 OR EXISTS (SELECT 1 FROM stop_rsvps WHERE stop_id = sid AND status <> 'in') THEN
    RAISE EXCEPTION 'E11 a refused answer was stored';
  END IF;
  RAISE NOTICE 'Event answer security: PASS';
END $$;

ROLLBACK;
