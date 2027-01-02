/*
# Blank stop times, and plans over several days (ROB-54, ROB-42; founder, 17 Dec 2026)

## plans.start_time
When the event starts. It used to be read from the first stop's time, which no longer works once
stops can have no time. NULL on events made before this: those still use their first stop.

## stops.time_set
false = nobody chose a time, so the app shows none. stops.time still holds the event's start then,
because apps already on people's phones read it and crash on an empty one (as with "Decide later").
Existing stops keep the time they have (true).

## stops.day
Which day of the plan the stop is on, 1 to 28. Not the same as plans.day_number (the old Trips).

## Six stops a day
enforce_stop_cap counted the whole plan; it now counts the stop's day. A plan made before this has
everything on day 1, so its limit is unchanged. Moving a stop to another day is checked at the end
of the change, so two full days can swap stops.

## save_plan_stops(...)
Saves a whole itinerary in one go: all of it or none of it. SECURITY INVOKER: the caller's own row
rules decide whether they may edit the plan (host or co-host). Read-only lookups need no rate limit;
this writes at most 168 rows of the caller's own plan.

Rollback: supabase/rollback/20261219120000_event_start_and_days.rollback.sql
*/

ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS start_time time;
ALTER TABLE public.stops ADD COLUMN IF NOT EXISTS time_set boolean NOT NULL DEFAULT true;
ALTER TABLE public.stops ADD COLUMN IF NOT EXISTS day smallint NOT NULL DEFAULT 1;
ALTER TABLE public.stops DROP CONSTRAINT IF EXISTS stops_day_range;
ALTER TABLE public.stops ADD CONSTRAINT stops_day_range CHECK (day BETWEEN 1 AND 28);

CREATE OR REPLACE FUNCTION public.enforce_stop_cap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_count integer;
BEGIN
  IF auth.uid() IS NULL OR current_setting('role', true) = 'service_role'
     OR auth.role() = 'service_role' THEN RETURN NEW; END IF;
  -- Serialize concurrent changes to one event; a race cannot exceed six a day.
  PERFORM 1 FROM plans WHERE id = NEW.plan_id FOR UPDATE;
  SELECT count(*) INTO v_count FROM stops
   WHERE plan_id = NEW.plan_id AND day = NEW.day AND id <> NEW.id;
  IF v_count >= 6 THEN RAISE EXCEPTION 'A plan can have up to 6 stops a day'; END IF;
  RETURN NEW;
END;
$$;

-- AFTER and deferred: checked once the whole change is in.
DROP TRIGGER IF EXISTS trg_enforce_stop_day_cap ON public.stops;
CREATE CONSTRAINT TRIGGER trg_enforce_stop_day_cap
  AFTER UPDATE OF day, plan_id ON public.stops
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.enforce_stop_cap();

CREATE OR REPLACE FUNCTION public.save_plan_stops(p_plan_id uuid, p_stops jsonb)
RETURNS SETOF public.stops
LANGUAGE plpgsql SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_total int;
  v_kept int;
  v_rows int;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to edit this plan'; END IF;
  IF p_stops IS NULL OR jsonb_typeof(p_stops) <> 'array' THEN RAISE EXCEPTION 'A list of stops is required'; END IF;
  v_total := jsonb_array_length(p_stops);
  IF v_total < 1 THEN RAISE EXCEPTION 'A plan keeps at least one stop'; END IF;
  IF v_total > 168 THEN RAISE EXCEPTION 'That is too many stops for one plan'; END IF;

  -- Changes nothing, but row rules apply: no row means this isn't theirs to edit.
  UPDATE plans SET title = title WHERE id = p_plan_id;
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  IF v_rows = 0 THEN RAISE EXCEPTION 'Only the host or a co-host can edit this plan'; END IF;

  SELECT count(*) INTO v_kept FROM jsonb_array_elements(p_stops) e WHERE nullif(e->>'id', '') IS NOT NULL;
  IF v_kept <> (SELECT count(*) FROM stops s WHERE s.plan_id = p_plan_id
      AND s.id IN (SELECT (e->>'id')::uuid FROM jsonb_array_elements(p_stops) e WHERE nullif(e->>'id', '') IS NOT NULL)) THEN
    RAISE EXCEPTION 'The event changed. Reopen it before editing.';
  END IF;

  DELETE FROM stops s WHERE s.plan_id = p_plan_id
    AND s.id NOT IN (SELECT (e->>'id')::uuid FROM jsonb_array_elements(p_stops) e WHERE nullif(e->>'id', '') IS NOT NULL);

  UPDATE stops s SET name = x.e->>'name', address = COALESCE(x.e->>'address', ''), time = x.e->>'time',
         time_set = COALESCE((x.e->>'time_set')::boolean, true), day = COALESCE((x.e->>'day')::smallint, 1), sort_order = x.n - 1
    FROM jsonb_array_elements(p_stops) WITH ORDINALITY AS x(e, n)
   WHERE nullif(x.e->>'id', '') IS NOT NULL AND s.id = (x.e->>'id')::uuid AND s.plan_id = p_plan_id;
  SET CONSTRAINTS trg_enforce_stop_day_cap IMMEDIATE;
  SET CONSTRAINTS trg_enforce_stop_day_cap DEFERRED;

  INSERT INTO stops (plan_id, user_id, name, address, time, time_set, day, sort_order, vibe_link, venue_partner_id)
  SELECT p_plan_id, auth.uid()::text, x.e->>'name', COALESCE(x.e->>'address', ''), x.e->>'time',
         COALESCE((x.e->>'time_set')::boolean, true), COALESCE((x.e->>'day')::smallint, 1), x.n - 1,
         x.e->>'vibe_link', nullif(x.e->>'venue_partner_id', '')::uuid
    FROM jsonb_array_elements(p_stops) WITH ORDINALITY AS x(e, n)
   WHERE nullif(x.e->>'id', '') IS NULL;

  RETURN QUERY SELECT * FROM stops s WHERE s.plan_id = p_plan_id ORDER BY s.sort_order;
END;
$$;
REVOKE ALL ON FUNCTION public.save_plan_stops(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_plan_stops(uuid, jsonb) TO authenticated;

-- Tells the app this database has days and blank times.
INSERT INTO public.app_settings (key, value) VALUES ('planner_days', 'true'::jsonb)
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
