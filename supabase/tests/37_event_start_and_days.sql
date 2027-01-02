\set QUIET on
BEGIN;

-- Blank stop times and plans over several days (ROB-54, ROB-42).
INSERT INTO auth.users (id, email) VALUES
  ('d4d4d4d4-0000-4000-8000-000000000001', 'days-host@example.invalid'),
  ('d4d4d4d4-0000-4000-8000-000000000002', 'days-cohost@example.invalid'),
  ('d4d4d4d4-0000-4000-8000-000000000003', 'days-stranger@example.invalid');

-- n stops on one day, as the app sends them.
CREATE FUNCTION pg_temp.day_stops(p_day int, p_n int) RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_agg(jsonb_build_object('name', 'D' || p_day || 'S' || g, 'address', 'Addr ' || g, 'time', '18:00', 'time_set', false, 'day', p_day))
    FROM generate_series(1, p_n) g;
$$;
CREATE FUNCTION pg_temp.save(p_plan uuid, p_stops jsonb) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  PERFORM count(*) FROM save_plan_stops(p_plan, p_stops);
  RETURN 'ok';
EXCEPTION WHEN others THEN RETURN SQLERRM;
END $$;
GRANT USAGE ON SCHEMA public TO authenticated, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON plans, stops, plan_cohosts TO authenticated;

DO $$
DECLARE
  h uuid := 'd4d4d4d4-0000-4000-8000-000000000001';
  c uuid := 'd4d4d4d4-0000-4000-8000-000000000002';
  x uuid := 'd4d4d4d4-0000-4000-8000-000000000003';
  pid uuid; other uuid; other_stop uuid; sid uuid; j jsonb; n int; r text; ids uuid[];
BEGIN
  INSERT INTO plans (title, date, host_name, user_id, owner_id) VALUES ('Holiday', current_date + 3, 'Host', 'days-device', h) RETURNING id INTO pid;
  INSERT INTO plans (title, date, host_name, user_id, owner_id) VALUES ('Someone else', current_date + 3, 'X', 'days-x-device', x) RETURNING id INTO other;
  INSERT INTO stops (plan_id, name, address, time) VALUES (other, 'Theirs', 'A', '18:00') RETURNING id INTO other_stop;
  INSERT INTO plan_cohosts (plan_id, user_id, added_by) VALUES (pid, c, h);
  -- What every stop made before this looks like.
  SELECT count(*) INTO n FROM stops WHERE id = other_stop AND time_set AND day = 1;
  IF n <> 1 THEN RAISE EXCEPTION 'D1 an old stop lost its time or day'; END IF;

  PERFORM set_config('request.headers', '{"x-user-id":"days-none"}', true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM set_config('request.jwt.claim.sub', h::text, true);
  SET LOCAL ROLE authenticated;

  r := pg_temp.save(pid, pg_temp.day_stops(1, 3) || pg_temp.day_stops(2, 4) || pg_temp.day_stops(3, 2));
  IF r <> 'ok' THEN RAISE EXCEPTION 'D2 3, 4 and 2 stops refused: %', r; END IF;
  SELECT count(*) INTO n FROM stops WHERE plan_id = pid AND day = 2 AND NOT time_set; IF n <> 4 THEN RAISE EXCEPTION 'D3 day 2 has % stops', n; END IF;

  r := pg_temp.save(pid, pg_temp.day_stops(1, 7));
  IF r NOT LIKE 'A plan can have up to 6 stops a day%' THEN RAISE EXCEPTION 'D4 a seventh stop in a day: %', r; END IF;
  SELECT count(*) INTO n FROM stops WHERE plan_id = pid; IF n <> 9 THEN RAISE EXCEPTION 'D5 a refused save changed the plan (% stops)', n; END IF;

  -- The longest plan there is.
  SELECT jsonb_agg(e) INTO j FROM generate_series(1, 28) d, jsonb_array_elements(pg_temp.day_stops(d, 6)) e;
  r := pg_temp.save(pid, j); IF r <> 'ok' THEN RAISE EXCEPTION 'D6 28 full days refused: %', r; END IF;
  SELECT count(*) INTO n FROM stops WHERE plan_id = pid; IF n <> 168 THEN RAISE EXCEPTION 'D7 168 stops became %', n; END IF;
  r := pg_temp.save(pid, pg_temp.day_stops(29, 1)); IF r = 'ok' THEN RAISE EXCEPTION 'D8 day 29 accepted'; END IF;

  -- Two full days swap a stop, keeping the stops' ids (guests' answers hang off them).
  r := pg_temp.save(pid, pg_temp.day_stops(1, 6) || pg_temp.day_stops(2, 6)); IF r <> 'ok' THEN RAISE EXCEPTION 'D9 %', r; END IF;
  SELECT array_agg(id ORDER BY sort_order) INTO ids FROM stops WHERE plan_id = pid;
  SELECT jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'address', s.address, 'time', '20:15', 'time_set', true,
    'day', CASE WHEN s.id = ids[1] THEN 2 WHEN s.id = ids[7] THEN 1 ELSE s.day END) ORDER BY s.sort_order) INTO j FROM stops s WHERE s.plan_id = pid;
  r := pg_temp.save(pid, j); IF r <> 'ok' THEN RAISE EXCEPTION 'D10 swapping between full days refused: %', r; END IF;
  SELECT count(*) INTO n FROM stops WHERE id = ANY(ids) AND time_set AND time = '20:15'; IF n <> 12 THEN RAISE EXCEPTION 'D11 stops were replaced, not kept'; END IF;
  -- Moving one into a full day is refused, also when changed directly.
  BEGIN
    UPDATE stops SET day = 1 WHERE id = ids[1];
    SET CONSTRAINTS ALL IMMEDIATE;
    RAISE EXCEPTION 'D12 moved into a full day';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM LIKE 'D12%' THEN RAISE; END IF;
  END;

  r := pg_temp.save(pid, '[]'); IF r = 'ok' THEN RAISE EXCEPTION 'D13 emptied the plan'; END IF;
  -- Another plan's stop can't be pulled in.
  r := pg_temp.save(pid, jsonb_build_array(jsonb_build_object('id', other_stop, 'name', 'Mine now', 'time', '18:00')));
  IF r NOT LIKE 'The event changed%' THEN RAISE EXCEPTION 'D14 took another plan''s stop: %', r; END IF;

  PERFORM set_config('request.jwt.claim.sub', c::text, true);
  r := pg_temp.save(pid, pg_temp.day_stops(1, 2)); IF r <> 'ok' THEN RAISE EXCEPTION 'D15 a co-host was refused: %', r; END IF;
  PERFORM set_config('request.jwt.claim.sub', x::text, true);
  r := pg_temp.save(pid, pg_temp.day_stops(1, 1)); IF r NOT LIKE 'Only the host%' THEN RAISE EXCEPTION 'D16 a stranger saved stops: %', r; END IF;
  BEGIN
    INSERT INTO stops (plan_id, name, address, time) VALUES (pid, 'Sneaky', '', '18:00');
    RAISE EXCEPTION 'D17 a stranger added a stop';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  RESET ROLE;
  IF has_function_privilege('anon', 'public.save_plan_stops(uuid, jsonb)', 'EXECUTE') THEN RAISE EXCEPTION 'D18 signed-out callers can save stops'; END IF;
  RAISE NOTICE 'Event start and days: PASS';
END $$;

ROLLBACK;
