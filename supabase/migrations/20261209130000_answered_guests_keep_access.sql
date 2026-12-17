-- Guests who already answered keep access (founder, 9 Dec 2026).
--
-- Before: a guest without an account who answered while the event was public
-- was locked out when the host made it private, and every password guest was
-- locked out when the host cleared the password. Now the phone that answered
-- (its RSVP carries this phone's secret key) keeps seeing the event, password or
-- not. A guest the host removed stays out: removing deletes their RSVP and
-- marks their key as removed.
CREATE OR REPLACE FUNCTION public.app_has_plan_pass(p_plan uuid, p_guest_key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p_guest_key IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.plan_guest_passes g
                      WHERE g.plan_id = p_plan AND g.guest_key = p_guest_key AND g.revoked_at IS NOT NULL)
     AND (
       -- Entered the current password on this phone.
       (EXISTS (SELECT 1 FROM public.plan_secrets s WHERE s.plan_id = p_plan)
        AND EXISTS (SELECT 1 FROM public.plan_guest_passes g
                     WHERE g.plan_id = p_plan AND g.guest_key = p_guest_key AND g.revoked_at IS NULL))
       -- Or answered from this phone.
       OR EXISTS (SELECT 1 FROM public.rsvps r WHERE r.plan_id = p_plan AND r.guest_key = p_guest_key)
     );
$$;
REVOKE ALL ON FUNCTION public.app_has_plan_pass(uuid, text) FROM PUBLIC;
