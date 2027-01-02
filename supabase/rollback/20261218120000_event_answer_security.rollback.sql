-- ROLLBACK for supabase/migrations/20261218120000_event_answer_security.sql
-- Undoes: the private-event check in submit_stop_rsvp; brings set_rsvp_decline_reason back
-- Data effect: none
-- Run only in the reverse order of the release (see supabase/rollback/README.md).
-- Safe to run twice. WARNING: this reopens the stop-answer gap. The decline-reason
-- function comes back WITHOUT handing out the guest's phone key or account id.

CREATE OR REPLACE FUNCTION set_rsvp_decline_reason(
  p_rsvp_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_reason text := left(btrim(coalesce(p_reason, '')), 500);
  v_row rsvps%ROWTYPE;
BEGIN
  IF v_reason = '' THEN
    RAISE EXCEPTION 'A reason is required';
  END IF;

  -- submit_plan_rsvp writes '' (not NULL) when a decline carries no reason,
  -- so "unanswered" means null-or-empty. Normalised below so future rows are
  -- consistently NULL.
  UPDATE rsvps
     SET decline_reason = v_reason
   WHERE id = p_rsvp_id
     AND status = 'declined'
     AND (decline_reason IS NULL OR btrim(decline_reason) = '')
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    -- Covers all of: unknown id, not a decline, already answered.
    RAISE EXCEPTION 'That RSVP cannot accept a reason';
  END IF;

  -- user_id is the host's device key; never hand it back to a guest.
  RETURN to_jsonb(v_row) - 'user_id' - 'guest_key' - 'auth_uid';
END;
$$;
REVOKE ALL ON FUNCTION set_rsvp_decline_reason(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION set_rsvp_decline_reason(uuid, text) TO anon, authenticated;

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

  -- user_id is the host's device key; never return it to a guest.
  RETURN to_jsonb(v_row) - 'user_id';
END;
$$;
REVOKE ALL ON FUNCTION submit_stop_rsvp(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION submit_stop_rsvp(uuid, text, text, text) TO anon, authenticated;
