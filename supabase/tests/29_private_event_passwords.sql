\set QUIET on
BEGIN;

-- Private event passwords (founder, 9 Dec 2026 security test): exact case,
-- old password stops working when changed, a phone that only entered the old
-- one can use the new one, removed guests stay out, guessing pauses, and a
-- trip link hides private days.
INSERT INTO auth.users (id, email) VALUES
  ('b2b2b2b2-0000-4000-8000-000000000001', 'pw-host@example.invalid'),
  ('b2b2b2b2-0000-4000-8000-000000000002', 'pw-stranger@example.invalid');

DO $$
DECLARE
  h uuid := 'b2b2b2b2-0000-4000-8000-000000000001';
  s uuid := 'b2b2b2b2-0000-4000-8000-000000000002';
  kA text := 'pw-test-key-a-aaaaaaaaaaaaaaa';
  kC text := 'pw-test-key-c-ccccccccccccccc';
  kD text := 'pw-test-key-d-ddddddddddddddd';
  pid uuid; tid uuid; rid uuid; j jsonb; ok boolean;
BEGIN
  INSERT INTO trips (name, destination, start_date, host_name, user_id, owner_id)
  VALUES ('Trip', 'Sydney', current_date, 'Host', 'pw-host-device', h) RETURNING id INTO tid;
  INSERT INTO plans (title, date, host_name, user_id, owner_id, guests_can_invite, trip_id, day_number)
  VALUES ('Secret day', current_date + 3, 'Host', 'pw-host-device', h, false, tid, 1) RETURNING id INTO pid;
  INSERT INTO plans (title, date, host_name, user_id, owner_id, guests_can_invite, trip_id, day_number)
  VALUES ('Public day', current_date + 4, 'Host', 'pw-host-device', h, true, tid, 2);

  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  ok := false;
  BEGIN
    PERFORM set_plan_password(pid, 'abcde');
  EXCEPTION WHEN others THEN ok := SQLERRM LIKE '%6 to 64%';
  END;
  IF NOT ok THEN RAISE EXCEPTION 'P0 a 5-character password was accepted (minimum is 6)'; END IF;
  PERFORM set_plan_password(pid, 'Sunset42');

  -- A stranger with the link.
  PERFORM set_config('request.jwt.claim.sub', '', true);
  IF (get_shared_plan(pid, NULL) ? 'plan') THEN RAISE EXCEPTION 'P1 locked event shows its details'; END IF;
  IF unlock_private_plan(pid, 'sunset42', kD) THEN RAISE EXCEPTION 'P2 lower-case password opened it'; END IF;
  IF unlock_private_plan(pid, 'SUNSET42', kD) THEN RAISE EXCEPTION 'P3 upper-case password opened it'; END IF;
  IF NOT unlock_private_plan(pid, 'Sunset42', kA) THEN RAISE EXCEPTION 'P4 right password refused'; END IF;
  IF NOT unlock_private_plan(pid, 'Sunset42', kC) THEN RAISE EXCEPTION 'P5 right password refused'; END IF;
  IF (get_shared_plan(pid, kD) ? 'plan') THEN RAISE EXCEPTION 'P6 a phone without the password sees it'; END IF;
  BEGIN
    PERFORM get_plan_password(pid);
    RAISE EXCEPTION 'P7 a stranger read the password';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  j := submit_plan_rsvp(pid, 'Guest A', 'in', NULL, kA); rid := (j->>'id')::uuid;
  IF jsonb_array_length(get_shared_trip(tid)->'days') <> 1 THEN RAISE EXCEPTION 'P8 trip link shows the private day'; END IF;

  -- The host changes the password.
  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  PERFORM set_plan_password(pid, 'Moon99xx');
  IF jsonb_array_length(get_shared_trip(tid)->'days') <> 2 THEN RAISE EXCEPTION 'P9 host cannot see every trip day'; END IF;

  PERFORM set_config('request.jwt.claim.sub', '', true);
  IF unlock_private_plan(pid, 'Sunset42', kD) THEN RAISE EXCEPTION 'P10 old password still opens it'; END IF;
  IF (get_shared_plan(pid, kC) ? 'plan') THEN RAISE EXCEPTION 'P11 old-password phone kept access'; END IF;
  IF NOT (get_shared_plan(pid, kA) ? 'plan') THEN RAISE EXCEPTION 'P12 a guest who answered lost access'; END IF;
  -- Regression: this used to say "The host removed you from this event".
  IF NOT unlock_private_plan(pid, 'Moon99xx', kC) THEN RAISE EXCEPTION 'P13 new password refused for old-password phone'; END IF;

  -- The host removes guest A: the password no longer lets them back in.
  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  PERFORM remove_plan_guest(rid);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  IF (get_shared_plan(pid, kA) ? 'plan') THEN RAISE EXCEPTION 'P14 removed guest still sees it'; END IF;
  ok := false;
  BEGIN
    PERFORM unlock_private_plan(pid, 'Moon99xx', kA);
  EXCEPTION WHEN others THEN ok := SQLERRM LIKE '%removed you%';
  END;
  IF NOT ok THEN RAISE EXCEPTION 'P15 removed guest got back in with the password'; END IF;

  -- Thirty wrong guesses in ten minutes pause the event's password box.
  INSERT INTO plan_unlock_failures (plan_id) SELECT pid FROM generate_series(1, 30);
  ok := false;
  BEGIN
    PERFORM unlock_private_plan(pid, 'Moon99xx', kD);
  EXCEPTION WHEN others THEN ok := SQLERRM LIKE 'Too many tries%';
  END;
  IF NOT ok THEN RAISE EXCEPTION 'P16 guessing was not paused'; END IF;

  -- "Let back in" (founder, 9 Dec): the host sees Guest A on the removed list
  -- and lets them back in; a stranger can do neither.
  DELETE FROM plan_unlock_failures WHERE plan_id = pid;
  PERFORM set_config('request.jwt.claim.sub', s::text, true);
  ok := false;
  BEGIN PERFORM list_removed_guests(pid); EXCEPTION WHEN insufficient_privilege THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'P17 a stranger saw the removed list'; END IF;
  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  SELECT g.id INTO rid FROM list_removed_guests(pid) g WHERE g.name = 'Guest A';
  IF rid IS NULL THEN RAISE EXCEPTION 'P18 removed guest missing from the list'; END IF;
  PERFORM set_config('request.jwt.claim.sub', s::text, true);
  ok := false;
  BEGIN PERFORM let_guest_back_in(rid); EXCEPTION WHEN insufficient_privilege THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'P19 a stranger let a guest back in'; END IF;
  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  IF let_guest_back_in(rid) <> 'password' THEN RAISE EXCEPTION 'P20 wrong kind of let-back-in'; END IF;
  IF EXISTS (SELECT 1 FROM list_removed_guests(pid)) THEN RAISE EXCEPTION 'P21 guest still on the removed list'; END IF;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  IF (get_shared_plan(pid, kA) ? 'plan') THEN RAISE EXCEPTION 'P22 let back in without typing the password'; END IF;
  IF NOT unlock_private_plan(pid, 'Moon99xx', kA) THEN RAISE EXCEPTION 'P23 let-back-in guest refused the current password'; END IF;

  RAISE NOTICE 'private event passwords: all checks passed';
END $$;

-- Guests who answered keep access (founder, 9 Dec): an event that was public
-- and is made private, with or without a password, still opens on the phones
-- that answered; strangers and removed guests stay out.
DO $$
DECLARE
  h uuid := 'b3b3b3b3-0000-4000-8000-000000000001';
  kA text := 'pp-key-a-aaaaaaaaaaaaaaaaaaaa';
  kB text := 'pp-key-b-bbbbbbbbbbbbbbbbbbbb';
  kS text := 'pp-key-s-ssssssssssssssssssss';
  pid uuid; rA uuid; j jsonb; ok boolean;
BEGIN
  INSERT INTO auth.users (id, email) VALUES (h, 'pp-host@example.invalid');
  INSERT INTO plans (title, date, host_name, user_id, owner_id, guests_can_invite)
  VALUES ('Was public', current_date + 3, 'Host', 'pp-host-device', h, true) RETURNING id INTO pid;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  j := submit_plan_rsvp(pid, 'Guest A', 'in', NULL, kA); rA := (j->>'id')::uuid;
  PERFORM submit_plan_rsvp(pid, 'Guest B', 'declined', NULL, kB);
  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  UPDATE plans SET guests_can_invite = false WHERE id = pid;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  IF NOT (get_shared_plan(pid, kA) ? 'plan') THEN RAISE EXCEPTION 'K1 answered guest lost access when made private'; END IF;
  IF NOT (get_shared_plan(pid, kB) ? 'plan') THEN RAISE EXCEPTION 'K2 guest who said no lost access'; END IF;
  IF (get_shared_plan(pid, kS) ? 'plan') THEN RAISE EXCEPTION 'K3 a stranger phone sees it'; END IF;
  IF (get_shared_plan(pid, NULL) ? 'plan') THEN RAISE EXCEPTION 'K4 no key sees it'; END IF;
  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  PERFORM set_plan_password(pid, 'Sunset42');
  PERFORM set_plan_password(pid, 'Moon99xx');
  PERFORM set_config('request.jwt.claim.sub', '', true);
  IF NOT (get_shared_plan(pid, kA) ? 'plan') THEN RAISE EXCEPTION 'K5 answered guest lost access after a password'; END IF;
  IF (get_shared_plan(pid, kS) ? 'plan') THEN RAISE EXCEPTION 'K6 a stranger sees it'; END IF;
  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  PERFORM remove_plan_guest(rA);
  PERFORM set_plan_password(pid, '');
  PERFORM set_config('request.jwt.claim.sub', '', true);
  IF (get_shared_plan(pid, kA) ? 'plan') THEN RAISE EXCEPTION 'K7 removed guest still sees it'; END IF;
  IF NOT (get_shared_plan(pid, kB) ? 'plan') THEN RAISE EXCEPTION 'K8 answered guest lost access when the password was cleared'; END IF;
  ok := false;
  BEGIN PERFORM submit_plan_rsvp(pid, 'Guest A again', 'in', NULL, kA); EXCEPTION WHEN others THEN ok := true; END;
  IF NOT ok THEN RAISE EXCEPTION 'K9 removed guest answered again'; END IF;
  RAISE NOTICE 'answered guests keep access: all checks passed';
END $$;

ROLLBACK;
