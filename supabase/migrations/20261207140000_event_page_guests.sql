-- One event page for everyone (founder, 7 Dec 2026). Guests see the Event
-- summary page and RSVP on it; the separate invite and "you're in" pages go.
--
-- 1. Public or private: when private, only the host and co-hosts can invite.
--    The host decides; co-hosts cannot change it.
-- 2. Changing an answer: the device that answered keeps a secret guest key, so
--    it can change its own RSVP later instead of adding a second one. Keys are
--    never returned by get_shared_plan.
-- 3. In-app invites: co-hosts can invite, and so can guests of a public event
--    (people who were invited in the app or who RSVP'd while signed in).

ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS guests_can_invite boolean NOT NULL DEFAULT true;
ALTER TABLE public.rsvps ADD COLUMN IF NOT EXISTS guest_key text;

-- Co-hosts edit details only; public/private stays with the host.
CREATE OR REPLACE FUNCTION public.guard_cohost_plan_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF public.app_is_owner(OLD.owner_id, OLD.user_id) THEN
    RETURN NEW;
  END IF;
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.canceled IS DISTINCT FROM OLD.canceled
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.host_name IS DISTINCT FROM OLD.host_name
     OR NEW.share_link IS DISTINCT FROM OLD.share_link
     OR NEW.trip_id IS DISTINCT FROM OLD.trip_id
     OR NEW.day_number IS DISTINCT FROM OLD.day_number
     OR NEW.guests_can_invite IS DISTINCT FROM OLD.guests_can_invite THEN
    RAISE EXCEPTION 'Only the host can change this' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

-- submit_plan_rsvp gains an optional guest key (named arguments keep old callers working).
DROP FUNCTION IF EXISTS public.submit_plan_rsvp(uuid, text, text, text);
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
REVOKE ALL ON FUNCTION public.submit_plan_rsvp(uuid, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_plan_rsvp(uuid, text, text, text, text) TO anon, authenticated;

-- Change your own answer: the device's guest key, or the signed-in account that answered.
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
    RAISE EXCEPTION 'This answer could not be changed';
  END IF;
  RETURN to_jsonb(v_row) - 'user_id' - 'guest_key';
END;
$$;
REVOKE ALL ON FUNCTION public.change_plan_rsvp(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_plan_rsvp(uuid, text, text, text) TO anon, authenticated;

-- A guest of a public event who is in the app: invited to it, or RSVP'd while signed in.
CREATE OR REPLACE FUNCTION public.app_guest_can_invite(p_plan uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = p_plan AND p.guests_can_invite AND NOT COALESCE(p.canceled, false))
     AND (EXISTS (SELECT 1 FROM public.plan_invites i WHERE i.plan_id = p_plan AND i.invited_user_id = auth.uid())
       OR EXISTS (SELECT 1 FROM public.rsvps r WHERE r.plan_id = p_plan AND r.auth_uid = auth.uid()));
$$;
REVOKE ALL ON FUNCTION public.app_guest_can_invite(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_guest_can_invite(uuid) TO authenticated;

DROP POLICY IF EXISTS insert_plan_invites ON public.plan_invites;
CREATE POLICY insert_plan_invites ON public.plan_invites FOR INSERT TO authenticated
  WITH CHECK (
    invited_by = auth.uid()
    AND (
      EXISTS (SELECT 1 FROM public.plans plan WHERE plan.id = plan_invites.plan_id AND public.app_is_owner(plan.owner_id, plan.user_id))
      OR public.app_is_cohost(plan_id)
      OR public.app_guest_can_invite(plan_id)
    )
  );
