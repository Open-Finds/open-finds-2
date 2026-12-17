-- Private event security fixes (9 Dec 2026, from the password security test).
--
-- 1. Changing the password used to mark phones that had entered the old one
--    (and never answered) as "revoked", the same mark a removed guest gets.
--    When that person then typed the NEW password they were told "The host
--    removed you from this event". Now their pass is deleted instead, so the
--    old password stops working but the new one lets them in. Removed guests
--    keep the revoked mark and stay out.
-- 2. A trip link showed every day, including private days. Now a private day
--    (and its stops and answers) only appears for people who can see it.

CREATE OR REPLACE FUNCTION public.set_plan_password(p_plan uuid, p_password text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_password text := btrim(COALESCE(p_password, ''));
BEGIN
  IF NOT public.app_is_plan_host(p_plan) THEN
    RAISE EXCEPTION 'Only the host can set the password' USING ERRCODE = '42501';
  END IF;
  IF v_password = '' THEN
    DELETE FROM plan_secrets WHERE plan_id = p_plan;
  ELSE
    IF length(v_password) < 4 OR length(v_password) > 64 THEN
      RAISE EXCEPTION 'Use a password of 4 to 64 characters';
    END IF;
    INSERT INTO plan_secrets (plan_id, password) VALUES (p_plan, v_password)
    ON CONFLICT (plan_id) DO UPDATE SET password = EXCLUDED.password, updated_at = now();
  END IF;
  -- Phones that got in with the old password but never answered must enter the
  -- new one. Deleted, not revoked: revoked means "removed by the host".
  DELETE FROM plan_guest_passes g
   WHERE g.plan_id = p_plan AND g.revoked_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM rsvps r WHERE r.plan_id = p_plan AND r.guest_key = g.guest_key);
END;
$$;
REVOKE ALL ON FUNCTION public.set_plan_password(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_plan_password(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_shared_trip(p_trip_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_trip jsonb;
  v_visible uuid[];
  v_days jsonb;
  v_stops jsonb;
  v_stop_rsvps jsonb;
BEGIN
  SELECT to_jsonb(t) - 'user_id' - 'owner_id' INTO v_trip FROM trips t WHERE t.id = p_trip_id;
  IF v_trip IS NULL THEN
    RETURN NULL;
  END IF;

  -- Days this caller may see: public days, and private days they are host,
  -- co-host or invited to.
  SELECT COALESCE(array_agg(p.id), '{}') INTO v_visible FROM plans p
   WHERE p.trip_id = p_trip_id
     AND (p.guests_can_invite OR public.app_can_view_private_plan(p.id));

  SELECT COALESCE(jsonb_agg((to_jsonb(p) - 'user_id' - 'owner_id') ORDER BY p.day_number), '[]'::jsonb)
    INTO v_days FROM plans p WHERE p.id = ANY (v_visible);

  SELECT COALESCE(jsonb_agg((to_jsonb(s) - 'user_id') ORDER BY s.sort_order), '[]'::jsonb)
    INTO v_stops FROM stops s WHERE s.plan_id = ANY (v_visible);

  SELECT COALESCE(jsonb_agg(
      jsonb_build_object('id', sr.id, 'stop_id', sr.stop_id, 'plan_id', sr.plan_id,
                         'trip_id', sr.trip_id, 'name', sr.name, 'status', sr.status,
                         'created_at', sr.created_at)
      ORDER BY sr.created_at), '[]'::jsonb)
    INTO v_stop_rsvps FROM stop_rsvps sr
   WHERE sr.trip_id = p_trip_id AND sr.plan_id = ANY (v_visible);

  RETURN jsonb_build_object('trip', v_trip, 'days', v_days, 'stops', v_stops, 'stop_rsvps', v_stop_rsvps);
END;
$$;
