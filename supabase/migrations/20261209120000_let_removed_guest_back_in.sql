-- "Let back in" for removed guests (founder, 9 Dec 2026).
--
-- The host or a co-host sees who was removed from a private event and can let
-- one person back in:
--   * a guest who used the password (no account) can open the event again
--     with the CURRENT password, on the same phone;
--   * a guest with an account is invited again in the app.
-- Only that one person comes back; changing the password lets nobody back in.
-- Removed entries get their own id, so the host never sees a phone's secret key.

ALTER TABLE public.plan_guest_passes
  ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS removed_name text,
  ADD COLUMN IF NOT EXISTS removed_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS plan_guest_passes_id_key ON public.plan_guest_passes (id);

ALTER TABLE public.plan_removed_users
  ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS removed_name text;
CREATE UNIQUE INDEX IF NOT EXISTS plan_removed_users_id_key ON public.plan_removed_users (id);

-- Same as before, plus the guest's name, so the host knows who they removed.
CREATE OR REPLACE FUNCTION public.remove_plan_guest(p_rsvp_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_rsvp rsvps%ROWTYPE;
  v_is_host boolean;
BEGIN
  SELECT * INTO v_rsvp FROM rsvps WHERE id = p_rsvp_id;
  IF v_rsvp.id IS NULL THEN
    RAISE EXCEPTION 'That guest is no longer on this event';
  END IF;
  v_is_host := public.app_is_plan_host(v_rsvp.plan_id);
  IF NOT v_is_host AND NOT public.app_is_cohost(v_rsvp.plan_id) THEN
    RAISE EXCEPTION 'Only the host or a co-host can remove guests' USING ERRCODE = '42501';
  END IF;
  IF v_rsvp.is_host THEN
    RAISE EXCEPTION 'The host cannot be removed';
  END IF;
  IF v_rsvp.auth_uid IS NOT NULL AND v_rsvp.auth_uid = auth.uid() THEN
    RAISE EXCEPTION 'You cannot remove yourself here';
  END IF;
  IF v_rsvp.auth_uid IS NOT NULL AND EXISTS (SELECT 1 FROM plan_cohosts c WHERE c.plan_id = v_rsvp.plan_id AND c.user_id = v_rsvp.auth_uid) THEN
    IF NOT v_is_host THEN
      RAISE EXCEPTION 'Only the host can remove a co-host' USING ERRCODE = '42501';
    END IF;
    DELETE FROM plan_cohosts WHERE plan_id = v_rsvp.plan_id AND user_id = v_rsvp.auth_uid;
  END IF;
  DELETE FROM rsvps WHERE id = v_rsvp.id;
  IF v_rsvp.auth_uid IS NOT NULL THEN
    INSERT INTO plan_removed_users (plan_id, user_id, removed_by, removed_name)
    VALUES (v_rsvp.plan_id, v_rsvp.auth_uid, auth.uid(), v_rsvp.name)
    ON CONFLICT (plan_id, user_id) DO UPDATE SET removed_name = EXCLUDED.removed_name, removed_by = EXCLUDED.removed_by, created_at = now();
    DELETE FROM plan_invites WHERE plan_id = v_rsvp.plan_id AND invited_user_id = v_rsvp.auth_uid;
  END IF;
  IF v_rsvp.guest_key IS NOT NULL THEN
    INSERT INTO plan_guest_passes (plan_id, guest_key, revoked_at, removed_name, removed_user_id)
    VALUES (v_rsvp.plan_id, v_rsvp.guest_key, now(), v_rsvp.name, v_rsvp.auth_uid)
    ON CONFLICT (plan_id, guest_key) DO UPDATE
      SET revoked_at = now(), removed_name = EXCLUDED.removed_name, removed_user_id = EXCLUDED.removed_user_id;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.remove_plan_guest(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_plan_guest(uuid) TO authenticated;

-- Host or co-host: who was removed from this event. One row per person.
CREATE OR REPLACE FUNCTION public.list_removed_guests(p_plan uuid)
RETURNS TABLE (id uuid, name text, removed_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.app_is_plan_host(p_plan) AND NOT public.app_is_cohost(p_plan) THEN
    RAISE EXCEPTION 'Only the host or a co-host can see removed guests' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
    SELECT u.id, COALESCE(NULLIF(btrim(u.removed_name), ''), 'A guest'), u.created_at
      FROM plan_removed_users u WHERE u.plan_id = p_plan
    UNION ALL
    SELECT g.id, COALESCE(NULLIF(btrim(g.removed_name), ''), 'A guest'), g.revoked_at
      FROM plan_guest_passes g
     WHERE g.plan_id = p_plan AND g.revoked_at IS NOT NULL
       -- An account guest is listed once, by their account.
       AND (g.removed_user_id IS NULL OR NOT EXISTS (
             SELECT 1 FROM plan_removed_users u WHERE u.plan_id = p_plan AND u.user_id = g.removed_user_id))
    ORDER BY 3 DESC;
END;
$$;
REVOKE ALL ON FUNCTION public.list_removed_guests(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_removed_guests(uuid) TO authenticated;

-- Host or co-host: let one removed person back in. Returns 'password' (they can
-- use the current password again) or 'account' (they are invited again).
CREATE OR REPLACE FUNCTION public.let_guest_back_in(p_id uuid)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user plan_removed_users%ROWTYPE;
  v_pass plan_guest_passes%ROWTYPE;
BEGIN
  SELECT * INTO v_user FROM plan_removed_users WHERE id = p_id;
  IF v_user.plan_id IS NOT NULL THEN
    IF NOT public.app_is_plan_host(v_user.plan_id) AND NOT public.app_is_cohost(v_user.plan_id) THEN
      RAISE EXCEPTION 'Only the host or a co-host can let guests back in' USING ERRCODE = '42501';
    END IF;
    DELETE FROM plan_removed_users WHERE id = p_id;
    DELETE FROM plan_guest_passes WHERE plan_id = v_user.plan_id AND removed_user_id = v_user.user_id AND revoked_at IS NOT NULL;
    INSERT INTO plan_invites (plan_id, invited_user_id, invited_by)
    SELECT v_user.plan_id, v_user.user_id, auth.uid()
     WHERE NOT EXISTS (SELECT 1 FROM plan_invites i WHERE i.plan_id = v_user.plan_id AND i.invited_user_id = v_user.user_id);
    RETURN 'account';
  END IF;
  SELECT * INTO v_pass FROM plan_guest_passes WHERE id = p_id AND revoked_at IS NOT NULL;
  IF v_pass.plan_id IS NULL THEN
    RAISE EXCEPTION 'That guest is not on the removed list any more';
  END IF;
  IF NOT public.app_is_plan_host(v_pass.plan_id) AND NOT public.app_is_cohost(v_pass.plan_id) THEN
    RAISE EXCEPTION 'Only the host or a co-host can let guests back in' USING ERRCODE = '42501';
  END IF;
  -- Their phone can enter the current password again.
  DELETE FROM plan_guest_passes WHERE id = p_id;
  RETURN 'password';
END;
$$;
REVOKE ALL ON FUNCTION public.let_guest_back_in(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.let_guest_back_in(uuid) TO authenticated;
