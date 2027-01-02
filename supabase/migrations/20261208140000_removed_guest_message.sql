-- A guest the host removed who tries to change their answer is told so, instead of
-- "could not be changed" (founder phone test, 8 Dec). Removing a guest deletes their
-- RSVP, so a missing row means they were removed. Otherwise unchanged.
CREATE OR REPLACE FUNCTION public.change_plan_rsvp(p_rsvp_id uuid, p_guest_key text, p_status text, p_decline_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_row rsvps%ROWTYPE;
BEGIN
  IF p_status NOT IN ('in', 'declined') THEN
    RAISE EXCEPTION 'Invalid RSVP status';
  END IF;
  UPDATE rsvps r
     SET status = p_status,
         decline_reason = CASE WHEN p_status = 'declined' THEN left(COALESCE(p_decline_reason, ''), 500) ELSE NULL END
   WHERE r.id = p_rsvp_id
     AND NOT r.is_host
     AND ((p_guest_key IS NOT NULL AND r.guest_key = p_guest_key) OR (auth.uid() IS NOT NULL AND r.auth_uid = auth.uid()))
     AND EXISTS (SELECT 1 FROM plans p WHERE p.id = r.plan_id AND NOT COALESCE(p.canceled, false))
  RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM rsvps WHERE id = p_rsvp_id) THEN
      RAISE EXCEPTION 'The host removed you from this event.' USING ERRCODE = 'P0002', HINT = 'removed';
    END IF;
    RAISE EXCEPTION 'This answer could not be changed';
  END IF;
  RETURN to_jsonb(v_row) - 'user_id' - 'guest_key';
END;
$$;
REVOKE ALL ON FUNCTION public.change_plan_rsvp(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_plan_rsvp(uuid, text, text, text) TO anon, authenticated;
