-- Two gaps in how event answers are protected (security check, 16 Dec 2026, ROB-52).
--
-- 1. set_rsvp_decline_reason let anyone holding an RSVP's id add a reason to it,
--    and its reply included that guest's phone key and account id. The key is
--    what change_plan_rsvp and app_has_plan_pass trust, so it allowed changing
--    the guest's answer and opening a private event as them. Nothing in the app
--    calls it (reasons go through submit_plan_rsvp and change_plan_rsvp), so it
--    is removed.
-- 2. submit_stop_rsvp did not check whether the event is private or whether the
--    host removed the guest. It now follows the same rule as submit_plan_rsvp.
--
-- Both run with the owner's rights because guests have no table access; the
-- access check is inside the function. No data is changed.
-- Rollback: supabase/rollback/20261218120000_event_answer_security.rollback.sql

DROP FUNCTION IF EXISTS public.set_rsvp_decline_reason(uuid, text);

CREATE OR REPLACE FUNCTION submit_stop_rsvp(
  p_stop_id uuid,
  p_name text,
  p_status text,
  p_guest_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name text := btrim(p_name);
  v_guest text := NULLIF(btrim(coalesce(p_guest_key, '')), '');
  v_uid uuid := auth.uid();
  v_identity text;
  v_stop stops%ROWTYPE;
  v_plan plans%ROWTYPE;
  v_row stop_rsvps%ROWTYPE;
BEGIN
  IF v_name = '' OR length(v_name) > 80 THEN
    RAISE EXCEPTION 'A name between 1 and 80 characters is required';
  END IF;
  IF p_status NOT IN ('in', 'out') THEN
    RAISE EXCEPTION 'Invalid RSVP status';
  END IF;
  IF v_guest IS NOT NULL AND length(v_guest) > 100 THEN
    RAISE EXCEPTION 'Invalid guest key';
  END IF;
  -- A guest with no key cannot be told apart from any other guest, so refuse
  -- rather than silently falling back to name-keying a new row.
  IF v_uid IS NULL AND v_guest IS NULL THEN
    RAISE EXCEPTION 'A guest key is required';
  END IF;

  SELECT * INTO v_stop FROM stops WHERE id = p_stop_id;
  IF v_stop.id IS NULL THEN
    RAISE EXCEPTION 'Stop not found';
  END IF;

  SELECT * INTO v_plan FROM plans WHERE id = v_stop.plan_id;
  IF v_plan.id IS NULL THEN
    RAISE EXCEPTION 'Plan not found';
  END IF;
  -- Same rule as submit_plan_rsvp: a private event takes answers only from
  -- people who can open it. Guests the host removed cannot.
  IF NOT v_plan.guests_can_invite
     AND NOT public.app_can_view_private_plan(v_plan.id)
     AND NOT public.app_has_plan_pass(v_plan.id, v_guest) THEN
    RAISE EXCEPTION 'This is a private event. Enter the password or sign in with an invite to RSVP.';
  END IF;
  IF COALESCE(v_plan.canceled, false) THEN
    RAISE EXCEPTION 'This plan has been canceled';
  END IF;

  v_identity := stop_rsvp_identity(v_uid, v_guest, v_name);

  UPDATE stop_rsvps
     SET status = p_status,
         name = v_name
   WHERE stop_id = p_stop_id
     AND stop_rsvp_identity(auth_uid, guest_key, name) = v_identity
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    INSERT INTO stop_rsvps (stop_id, plan_id, trip_id, name, status, user_id, auth_uid, guest_key)
    VALUES (p_stop_id, v_stop.plan_id, v_plan.trip_id, v_name, p_status,
            v_plan.user_id, v_uid, v_guest)
    RETURNING * INTO v_row;
  END IF;

  -- user_id is the host's device key and guest_key a phone's secret; never return them.
  RETURN to_jsonb(v_row) - 'user_id' - 'guest_key';
END;
$$;
REVOKE ALL ON FUNCTION submit_stop_rsvp(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION submit_stop_rsvp(uuid, text, text, text) TO anon, authenticated;
