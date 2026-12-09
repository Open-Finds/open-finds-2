-- Private event passwords and removing guests (founder, 8 Dec 2026).
--
-- A private event can have a password the host sets. Anyone with the link and
-- the password can open the event and RSVP without an account. In-app invites
-- still get in without it. Only the host sets, reads or changes the password
-- (it is an event code the host shares, so the host can read it back to copy).
-- Nobody else can read it: it lives in a table with no access except through
-- these functions.
--
-- The host or a co-host can remove a guest: their RSVP goes, and so does their
-- access (the phone's pass, or the account's invite). Removing a co-host's
-- RSVP is the host's call only.

CREATE TABLE IF NOT EXISTS public.plan_secrets (
  plan_id uuid PRIMARY KEY REFERENCES public.plans(id) ON DELETE CASCADE,
  password text NOT NULL CHECK (length(password) BETWEEN 4 AND 64),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.plan_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_secrets FROM anon, authenticated;

-- A phone that entered the password. The key is a random secret the phone keeps.
CREATE TABLE IF NOT EXISTS public.plan_guest_passes (
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  guest_key text NOT NULL CHECK (length(guest_key) BETWEEN 20 AND 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (plan_id, guest_key)
);
ALTER TABLE public.plan_guest_passes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_guest_passes FROM anon, authenticated;

-- Wrong passwords, to slow down guessing.
CREATE TABLE IF NOT EXISTS public.plan_unlock_failures (
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  failed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plan_unlock_failures_plan_idx ON public.plan_unlock_failures (plan_id, failed_at);
ALTER TABLE public.plan_unlock_failures ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_unlock_failures FROM anon, authenticated;

-- Accounts the host or a co-host removed. Inviting them again lets them back in.
CREATE TABLE IF NOT EXISTS public.plan_removed_users (
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  removed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plan_id, user_id)
);
ALTER TABLE public.plan_removed_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_removed_users FROM anon, authenticated;

-- Who may open a private event with their account: host, co-host, or invited, unless removed.
CREATE OR REPLACE FUNCTION public.app_can_view_private_plan(p_plan uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.plans p WHERE p.id = p_plan AND public.app_is_owner(p.owner_id, p.user_id))
    OR (auth.uid() IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM public.plan_removed_users x WHERE x.plan_id = p_plan AND x.user_id = auth.uid())
      AND (
        public.app_is_cohost(p_plan)
        OR EXISTS (SELECT 1 FROM public.plan_invites i WHERE i.plan_id = p_plan
                   AND (i.invited_user_id = auth.uid() OR (i.group_id IS NOT NULL AND public.is_friend_group_member(i.group_id))))
        OR EXISTS (SELECT 1 FROM public.rsvps r WHERE r.plan_id = p_plan AND r.auth_uid = auth.uid())
      ));
$$;
REVOKE ALL ON FUNCTION public.app_can_view_private_plan(uuid) FROM PUBLIC;

-- A phone that entered the current password and wasn't removed.
CREATE OR REPLACE FUNCTION public.app_has_plan_pass(p_plan uuid, p_guest_key text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p_guest_key IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.plan_secrets s WHERE s.plan_id = p_plan)
     AND EXISTS (SELECT 1 FROM public.plan_guest_passes g WHERE g.plan_id = p_plan AND g.guest_key = p_guest_key AND g.revoked_at IS NULL);
$$;
REVOKE ALL ON FUNCTION public.app_has_plan_pass(uuid, text) FROM PUBLIC;

-- The host sets, changes or clears the password. Phones that got in with the old
-- password but never RSVP'd lose access; people who RSVP'd keep it.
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
  UPDATE plan_guest_passes g SET revoked_at = now()
   WHERE g.plan_id = p_plan AND g.revoked_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM rsvps r WHERE r.plan_id = p_plan AND r.guest_key = g.guest_key);
END;
$$;
REVOKE ALL ON FUNCTION public.set_plan_password(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_plan_password(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_plan_password(p_plan uuid)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.app_is_plan_host(p_plan) THEN
    RAISE EXCEPTION 'Only the host can see the password' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT password FROM plan_secrets WHERE plan_id = p_plan);
END;
$$;
REVOKE ALL ON FUNCTION public.get_plan_password(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_plan_password(uuid) TO authenticated;

-- Someone with the link types the password. Thirty wrong tries in ten minutes pauses guessing.
CREATE OR REPLACE FUNCTION public.unlock_private_plan(p_plan uuid, p_password text, p_guest_key text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_secret text;
BEGIN
  IF p_guest_key IS NULL OR length(p_guest_key) < 20 OR length(p_guest_key) > 100 THEN
    RAISE EXCEPTION 'Invalid guest key';
  END IF;
  IF (SELECT count(*) FROM plan_unlock_failures WHERE plan_id = p_plan AND failed_at > now() - interval '10 minutes') >= 30 THEN
    RAISE EXCEPTION 'Too many tries. Wait a few minutes, then try again.';
  END IF;
  IF EXISTS (SELECT 1 FROM plan_guest_passes WHERE plan_id = p_plan AND guest_key = p_guest_key AND revoked_at IS NOT NULL) THEN
    RAISE EXCEPTION 'The host removed you from this event.';
  END IF;
  SELECT password INTO v_secret FROM plan_secrets WHERE plan_id = p_plan;
  IF v_secret IS NULL OR v_secret IS DISTINCT FROM btrim(COALESCE(p_password, '')) THEN
    INSERT INTO plan_unlock_failures (plan_id) VALUES (p_plan);
    DELETE FROM plan_unlock_failures WHERE failed_at < now() - interval '1 day';
    RETURN false;
  END IF;
  INSERT INTO plan_guest_passes (plan_id, guest_key) VALUES (p_plan, p_guest_key) ON CONFLICT DO NOTHING;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.unlock_private_plan(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.unlock_private_plan(uuid, text, text) TO anon, authenticated;

-- get_shared_plan now also accepts the phone's pass; a locked event says whether a password would open it.
DROP FUNCTION IF EXISTS public.get_shared_plan(uuid);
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

-- RSVPs to a private event: account access, or the phone's password pass.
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
  IF NOT v_plan.guests_can_invite
     AND NOT public.app_can_view_private_plan(p_plan_id)
     AND NOT public.app_has_plan_pass(p_plan_id, p_guest_key) THEN
    RAISE EXCEPTION 'This is a private event. Enter the password or sign in with an invite to RSVP.';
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

-- The host or a co-host removes a guest from the event.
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
    INSERT INTO plan_removed_users (plan_id, user_id, removed_by) VALUES (v_rsvp.plan_id, v_rsvp.auth_uid, auth.uid())
    ON CONFLICT (plan_id, user_id) DO NOTHING;
    DELETE FROM plan_invites WHERE plan_id = v_rsvp.plan_id AND invited_user_id = v_rsvp.auth_uid;
  END IF;
  IF v_rsvp.guest_key IS NOT NULL THEN
    INSERT INTO plan_guest_passes (plan_id, guest_key, revoked_at) VALUES (v_rsvp.plan_id, v_rsvp.guest_key, now())
    ON CONFLICT (plan_id, guest_key) DO UPDATE SET revoked_at = now();
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.remove_plan_guest(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_plan_guest(uuid) TO authenticated;

-- Inviting someone again in the app lets them back in.
CREATE OR REPLACE FUNCTION public.clear_plan_removal_on_invite()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.invited_user_id IS NOT NULL THEN
    DELETE FROM plan_removed_users WHERE plan_id = NEW.plan_id AND user_id = NEW.invited_user_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.clear_plan_removal_on_invite() FROM PUBLIC;
DROP TRIGGER IF EXISTS trg_clear_plan_removal_on_invite ON public.plan_invites;
CREATE TRIGGER trg_clear_plan_removal_on_invite AFTER INSERT ON public.plan_invites
  FOR EACH ROW EXECUTE FUNCTION public.clear_plan_removal_on_invite();
