-- Calendar rework (founder, 9 Dec).
-- 1. Events can have no venues (a shared calendar for friends or a partner), so an
--    event keeps its own start time. Until now it was the first stop's time.
-- 2. Anyone can take an event off their own calendar (plan_hidden). It stays for everyone else.
-- 3. A host can delete any event. When it was still coming up (not past, not already
--    cancelled), people who answered it and its co-hosts get an in-app notification.
--    Anyone opening the link afterwards is told it is no longer available.

-- 1. Start time ──────────────────────────────────────────────────────────────
ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS start_time time;
-- Existing events take their first stop's time, so every event has one.
-- stops.time is text; only well-formed times are copied.
UPDATE public.plans p SET start_time = s.time::time
  FROM (SELECT DISTINCT ON (plan_id) plan_id, time FROM public.stops
         WHERE time ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
         ORDER BY plan_id, sort_order, time) s
 WHERE s.plan_id = p.id AND p.start_time IS NULL;

-- 2. Hidden from my calendar ─────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.plan_hidden (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, plan_id)
);
CREATE INDEX IF NOT EXISTS plan_hidden_plan_id_idx ON public.plan_hidden (plan_id);
ALTER TABLE public.plan_hidden ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS plan_hidden_select_own ON public.plan_hidden;
CREATE POLICY plan_hidden_select_own ON public.plan_hidden FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS plan_hidden_insert_own ON public.plan_hidden;
CREATE POLICY plan_hidden_insert_own ON public.plan_hidden FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS plan_hidden_delete_own ON public.plan_hidden;
CREATE POLICY plan_hidden_delete_own ON public.plan_hidden FOR DELETE TO authenticated USING (user_id = auth.uid());
GRANT SELECT, INSERT, DELETE ON public.plan_hidden TO authenticated;

-- 3. Deleting an event ───────────────────────────────────────────────────────
-- What is left of a deleted event: its name for the "no longer available" page, and who
-- was told, so the push function can only push to them. No policies: read through
-- the functions below only.
CREATE TABLE IF NOT EXISTS public.deleted_plans (
  plan_id uuid PRIMARY KEY,
  title text NOT NULL,
  date date,
  owner_id uuid NOT NULL,
  notified uuid[] NOT NULL DEFAULT '{}',
  deleted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.deleted_plans ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.deleted_plans FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.delete_plan_and_notify(p_plan uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row plans%ROWTYPE;
  v_people uuid[];
  v_when text;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Sign in to delete an event.'; END IF;
  SELECT * INTO v_row FROM plans WHERE id = p_plan FOR UPDATE;
  IF v_row.id IS NULL THEN RETURN 0; END IF;
  IF v_row.owner_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Only the host can delete this event.' USING ERRCODE = '42501';
  END IF;
  -- Everyone with an account who answered (coming or not), and the co-hosts. A past or
  -- already-cancelled event tells no one: there is nothing left for them to change.
  SELECT COALESCE(array_agg(DISTINCT u), '{}') INTO v_people FROM (
    SELECT r.auth_uid AS u FROM rsvps r WHERE r.plan_id = p_plan AND NOT r.is_host AND r.auth_uid IS NOT NULL
    UNION SELECT c.user_id FROM plan_cohosts c WHERE c.plan_id = p_plan
  ) x WHERE u IS NOT NULL AND u <> v_uid
    AND NOT COALESCE(v_row.canceled, false)
    AND v_row.date >= (now() AT TIME ZONE 'Australia/Sydney')::date;
  v_when := to_char(v_row.date, 'FMDD Mon');
  INSERT INTO notifications (user_id, type, title, body, data)
  SELECT u, 'plan_deleted', 'Event called off',
         '"' || v_row.title || '" on ' || v_when || ' was deleted by the host.',
         jsonb_build_object('type', 'plan_deleted', 'plan_id', p_plan)
    FROM unnest(v_people) AS u;
  INSERT INTO deleted_plans (plan_id, title, date, owner_id, notified)
  VALUES (p_plan, v_row.title, v_row.date, v_uid, v_people)
  ON CONFLICT (plan_id) DO UPDATE SET notified = EXCLUDED.notified, deleted_at = now();
  DELETE FROM plans WHERE id = p_plan;
  RETURN COALESCE(array_length(v_people, 1), 0);
END;
$$;
REVOKE ALL ON FUNCTION public.delete_plan_and_notify(uuid) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.delete_plan_and_notify(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_plan_and_notify(uuid) TO authenticated;

-- The share link of a deleted event says so, instead of "not found".
CREATE OR REPLACE FUNCTION public.get_shared_plan(p_plan_id uuid, p_guest_key text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_row plans%ROWTYPE;
  v_plan jsonb;
  v_stops jsonb;
  v_rsvps jsonb;
BEGIN
  SELECT * INTO v_row FROM plans p WHERE p.id = p_plan_id;
  IF v_row.id IS NULL THEN
    IF EXISTS (SELECT 1 FROM deleted_plans d WHERE d.plan_id = p_plan_id) THEN
      RETURN jsonb_build_object('deleted', true);
    END IF;
    RETURN NULL;
  END IF;
  IF NOT v_row.guests_can_invite
     AND NOT public.app_can_view_private_plan(p_plan_id)
     AND NOT public.app_has_plan_pass(p_plan_id, p_guest_key) THEN
    RETURN jsonb_build_object('private', true,
      'has_password', EXISTS (SELECT 1 FROM plan_secrets s WHERE s.plan_id = p_plan_id));
  END IF;
  v_plan := to_jsonb(v_row) - 'user_id' - 'owner_id';
  SELECT COALESCE(jsonb_agg((to_jsonb(s) - 'user_id') ORDER BY s.sort_order), '[]'::jsonb)
    INTO v_stops FROM stops s WHERE s.plan_id = p_plan_id;
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object('id', r.id, 'plan_id', r.plan_id, 'name', r.name,
                         'status', r.status, 'created_at', r.created_at,
                         'is_host', r.is_host)
      ORDER BY r.is_host DESC, r.created_at
    ), '[]'::jsonb)
    INTO v_rsvps FROM rsvps r WHERE r.plan_id = p_plan_id;
  RETURN jsonb_build_object('plan', v_plan, 'stops', v_stops, 'rsvps', v_rsvps);
END;
$$;
REVOKE ALL ON FUNCTION public.get_shared_plan(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_plan(uuid, text) TO anon, authenticated;
