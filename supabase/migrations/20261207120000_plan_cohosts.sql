-- Co-hosts (founder, 7 Dec 2026): a host can let in-app friends edit an event.
--
-- What a co-host can do: see and edit the event's name, date, times and
-- meet-up place, and add, change, reorder and remove its stops. Because the
-- stops, rsvps, stop_rsvps and plan_invites policies all key off "can this
-- caller see the plan", co-hosts can also invite guests and manage RSVPs.
--
-- What only the host can do: delete or cancel the event, add or remove
-- co-hosts, and change ownership fields. A co-host may remove themselves.

CREATE TABLE IF NOT EXISTS public.plan_cohosts (
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  added_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plan_id, user_id)
);
CREATE INDEX IF NOT EXISTS plan_cohosts_user_id_idx ON public.plan_cohosts (user_id);
ALTER TABLE public.plan_cohosts ENABLE ROW LEVEL SECURITY;

-- SECURITY DEFINER so the plans policy can ask "is this caller a co-host"
-- without the plan_cohosts policy asking about plans again (no recursion).
-- Both only ever answer about the calling user.
CREATE OR REPLACE FUNCTION public.app_is_cohost(p_plan uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.plan_cohosts c WHERE c.plan_id = p_plan AND c.user_id = auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.app_is_plan_host(p_plan uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.plans p WHERE p.id = p_plan AND p.owner_id = auth.uid());
$$;

REVOKE ALL ON FUNCTION public.app_is_cohost(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.app_is_plan_host(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_is_cohost(uuid) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_is_plan_host(uuid) TO authenticated;

-- Who is on the list: the host, the co-hosts themselves and fellow co-hosts.
DROP POLICY IF EXISTS select_plan_cohosts ON public.plan_cohosts;
CREATE POLICY select_plan_cohosts ON public.plan_cohosts FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.app_is_plan_host(plan_id) OR public.app_is_cohost(plan_id));

-- Only the host adds co-hosts, and only accepted friends.
DROP POLICY IF EXISTS insert_plan_cohosts ON public.plan_cohosts;
CREATE POLICY insert_plan_cohosts ON public.plan_cohosts FOR INSERT TO authenticated
  WITH CHECK (
    public.app_is_plan_host(plan_id)
    AND added_by = auth.uid()
    AND user_id <> auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.friendships f
      WHERE f.status = 'accepted'
        AND ((f.requester_id = auth.uid() AND f.addressee_id = plan_cohosts.user_id)
          OR (f.addressee_id = auth.uid() AND f.requester_id = plan_cohosts.user_id))
    )
  );

-- The host removes anyone; a co-host can step down.
DROP POLICY IF EXISTS delete_plan_cohosts ON public.plan_cohosts;
CREATE POLICY delete_plan_cohosts ON public.plan_cohosts FOR DELETE TO authenticated
  USING (public.app_is_plan_host(plan_id) OR user_id = auth.uid());

GRANT SELECT, INSERT, DELETE ON public.plan_cohosts TO authenticated;

-- At most five co-hosts per event.
CREATE OR REPLACE FUNCTION public.enforce_cohost_cap()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF (SELECT count(*) FROM public.plan_cohosts WHERE plan_id = NEW.plan_id) >= 5 THEN
    RAISE EXCEPTION 'An event can have up to 5 co-hosts' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_enforce_cohost_cap ON public.plan_cohosts;
CREATE TRIGGER trg_enforce_cohost_cap BEFORE INSERT ON public.plan_cohosts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_cohost_cap();

-- Co-hosts can see and edit the plan. Deleting stays with the host.
DROP POLICY IF EXISTS owner_select_plans ON public.plans;
CREATE POLICY owner_select_plans ON public.plans FOR SELECT TO anon, authenticated
  USING (public.app_is_owner(owner_id, user_id) OR public.app_is_cohost(id));

DROP POLICY IF EXISTS owner_update_plans ON public.plans;
CREATE POLICY owner_update_plans ON public.plans FOR UPDATE TO anon, authenticated
  USING (public.app_is_owner(owner_id, user_id) OR public.app_is_cohost(id))
  WITH CHECK (public.app_is_owner(owner_id, user_id) OR public.app_is_cohost(id));

-- A co-host edits details only: never ownership, cancelling or trip placement.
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
     OR NEW.day_number IS DISTINCT FROM OLD.day_number THEN
    RAISE EXCEPTION 'Only the host can change this' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_cohost_plan_update ON public.plans;
CREATE TRIGGER trg_guard_cohost_plan_update BEFORE UPDATE ON public.plans
  FOR EACH ROW EXECUTE FUNCTION public.guard_cohost_plan_update();
