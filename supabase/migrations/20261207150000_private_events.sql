-- Private events need a login, like Facebook's (founder, 7 Dec 2026).
--
-- Public (guests_can_invite = true, the default): anyone with the link can see
-- the event and RSVP without an account, and guests can pass it on.
-- Private: only the host, co-hosts and people invited in the app (directly or
-- through a friend group) can see it or RSVP, and only while signed in. Anyone
-- else with the link learns only that the event is private. Signed-in people
-- who RSVP'd before it went private keep their access.

CREATE OR REPLACE FUNCTION public.app_can_view_private_plan(p_plan uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.plans p WHERE p.id = p_plan AND public.app_is_owner(p.owner_id, p.user_id))
    OR (auth.uid() IS NOT NULL AND (
      public.app_is_cohost(p_plan)
      OR EXISTS (SELECT 1 FROM public.plan_invites i WHERE i.plan_id = p_plan
                 AND (i.invited_user_id = auth.uid() OR (i.group_id IS NOT NULL AND public.is_friend_group_member(i.group_id))))
      OR EXISTS (SELECT 1 FROM public.rsvps r WHERE r.plan_id = p_plan AND r.auth_uid = auth.uid())
    ));
$$;
REVOKE ALL ON FUNCTION public.app_can_view_private_plan(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.get_shared_plan(p_plan_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_row plans%ROWTYPE;
  v_plan jsonb;
  v_stops jsonb;
  v_rsvps jsonb;
BEGIN
  SELECT * INTO v_row FROM plans p WHERE p.id = p_plan_id;
  IF v_row.id IS NULL THEN
    RETURN NULL;
  END IF;
  -- A private event says only that it is private.
  IF NOT v_row.guests_can_invite AND NOT public.app_can_view_private_plan(p_plan_id) THEN
    RETURN jsonb_build_object('private', true);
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

CREATE OR REPLACE FUNCTION public.submit_plan_rsvp(p_plan_id uuid, p_name text, p_status text, p_decline_reason text DEFAULT NULL, p_guest_key text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_name text := btrim(p_name);
  v_plan plans%ROWTYPE;
  v_row rsvps%ROWTYPE;
BEGIN
  IF v_name = '' OR length(v_name) > 80 THEN
    RAISE EXCEPTION 'A name between 1 and 80 characters is required';
  END IF;
  IF p_status NOT IN ('in', 'declined', 'pending') THEN
    RAISE EXCEPTION 'Invalid RSVP status';
  END IF;
  IF p_guest_key IS NOT NULL AND (length(p_guest_key) < 20 OR length(p_guest_key) > 100) THEN
    RAISE EXCEPTION 'Invalid guest key';
  END IF;
  SELECT * INTO v_plan FROM plans WHERE id = p_plan_id;
  IF v_plan.id IS NULL THEN
    RAISE EXCEPTION 'Plan not found';
  END IF;
  IF NOT v_plan.guests_can_invite AND NOT public.app_can_view_private_plan(p_plan_id) THEN
    RAISE EXCEPTION 'This is a private event. Sign in with an invite to RSVP.';
  END IF;
  IF COALESCE(v_plan.canceled, false) THEN
    RAISE EXCEPTION 'This plan has been canceled';
  END IF;
  INSERT INTO rsvps (plan_id, name, status, decline_reason, user_id, auth_uid, guest_key)
  VALUES (p_plan_id, v_name, p_status,
    CASE WHEN p_status = 'declined' THEN left(COALESCE(p_decline_reason, ''), 500) ELSE NULL END,
    v_plan.user_id, auth.uid(), p_guest_key)
  RETURNING * INTO v_row;
  RETURN to_jsonb(v_row) - 'user_id' - 'guest_key';
END;
$$;
