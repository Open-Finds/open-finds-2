-- Undoes 20261219120000_event_start_and_days.sql.
-- A plan over several days keeps all its stops, but loses which day each one is on. Put the old app back first.
DROP FUNCTION IF EXISTS public.save_plan_stops(uuid, jsonb);
DROP TRIGGER IF EXISTS trg_enforce_stop_day_cap ON public.stops;
CREATE OR REPLACE FUNCTION public.enforce_stop_cap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_count integer;
BEGIN
  IF auth.uid() IS NULL OR current_setting('role', true) = 'service_role'
     OR auth.role() = 'service_role' THEN RETURN NEW; END IF;
  PERFORM 1 FROM plans WHERE id = NEW.plan_id FOR UPDATE;
  SELECT count(*) INTO v_count FROM stops WHERE plan_id = NEW.plan_id;
  IF v_count >= 6 THEN RAISE EXCEPTION 'A plan can have up to 6 stops'; END IF;
  RETURN NEW;
END;
$$;
ALTER TABLE public.stops DROP CONSTRAINT IF EXISTS stops_day_range;
ALTER TABLE public.stops DROP COLUMN IF EXISTS day;
ALTER TABLE public.stops DROP COLUMN IF EXISTS time_set;
ALTER TABLE public.plans DROP COLUMN IF EXISTS start_time;
DELETE FROM public.app_settings WHERE key = 'planner_days';
