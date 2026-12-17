-- Event passwords: at least 6 characters (founder, 9 Dec 2026). A 4-character
-- password could be guessed in a day or two at the guessing limit. Passwords
-- already saved keep working; the table still allows 4 so they stay valid.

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
    IF length(v_password) < 6 OR length(v_password) > 64 THEN
      RAISE EXCEPTION 'Use a password of 6 to 64 characters';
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
