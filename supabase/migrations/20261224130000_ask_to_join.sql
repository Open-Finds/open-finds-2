/*
# Friends open a public event from Discover and ask to join (founder, 17 Dec 2026)

Until now friends saw only an event's name and day, which is what hosts were told when they turned it on.

## plans.open_to_friends
Off for every event made so far, so nothing already shown says more than its host agreed to. Only the host changes it.
It counts only while the event is public, shown in Discover, and not canceled.

## plan_join_requests
One per person and event. RLS on, no policies and no grants: only the functions below, which use auth.uid().

## Functions
- friend_event(item): name, day, times, places and how many are going. Never the event's own id (its link opens all of
  it and lets anyone answer), the guests' names, the meeting point or the event info, until they are let in.
- ask_to_join(item): tells the host and co-hosts once. Someone removed from the event can't ask.
- join_requests(plan), answer_join_request(plan, user, yes): host and co-hosts. Yes is an ordinary invitation. No is
  quiet: the person still reads that they have asked.

Rollback: supabase/rollback/20261224130000_ask_to_join.rollback.sql
*/

ALTER TABLE public.plans ADD COLUMN open_to_friends boolean NOT NULL DEFAULT false;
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
     OR NEW.guests_can_invite IS DISTINCT FROM OLD.guests_can_invite
     OR NEW.show_to_friends IS DISTINCT FROM OLD.show_to_friends
     OR NEW.open_to_friends IS DISTINCT FROM OLD.open_to_friends THEN
    RAISE EXCEPTION 'Only the host can change this' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TABLE public.plan_join_requests (
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  declined_at timestamptz,
  PRIMARY KEY (plan_id, user_id)
);
CREATE INDEX plan_join_requests_user ON public.plan_join_requests (user_id);
ALTER TABLE public.plan_join_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_join_requests FROM PUBLIC, anon, authenticated;

-- The event behind a Discover entry, when I may open it: mine, or a friend's under every condition above.
CREATE FUNCTION public.open_friend_event(p_item uuid) RETURNS SETOF public.plans
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT e.* FROM public.plans e
   WHERE auth.uid() IS NOT NULL AND md5('plan:' || e.id::text)::uuid = p_item
     AND e.show_to_friends AND e.guests_can_invite AND NOT e.canceled AND e.status = 'active'
     AND (e.owner_id = auth.uid() OR (e.open_to_friends AND public.are_friends(e.owner_id, auth.uid())
       AND EXISTS (SELECT 1 FROM public.activity_sharing a WHERE a.user_id = e.owner_id AND a.sharing)
       AND NOT EXISTS (SELECT 1 FROM public.plan_removed_users x WHERE x.plan_id = e.id AND x.user_id = auth.uid())));
$$;
REVOKE ALL ON FUNCTION public.open_friend_event(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.friend_event(p_item uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('title', e.title, 'date', e.date, 'end_date', e.end_date, 'start_time', e.start_time, 'end_time', e.end_time, 'host_name', e.host_name,
    'stops', COALESCE((SELECT jsonb_agg(jsonb_build_object('name', s.name, 'address', s.address, 'time', CASE WHEN s.time_set THEN s.time END, 'day', s.day) ORDER BY s.day, s.sort_order)
                         FROM public.stops s WHERE s.plan_id = e.id), '[]'),
    'going', (SELECT count(*) FROM public.rsvps r WHERE r.plan_id = e.id AND r.status = 'in'),
    'asked', EXISTS (SELECT 1 FROM public.plan_join_requests j WHERE j.plan_id = e.id AND j.user_id = auth.uid()),
    'plan_id', CASE WHEN public.app_can_view_private_plan(e.id) THEN e.id END)
    FROM public.open_friend_event(p_item) e;
$$;

CREATE FUNCTION public.ask_to_join(p_item uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE e public.plans; v_name text;
BEGIN
  SELECT * INTO e FROM public.open_friend_event(p_item);
  IF e.id IS NULL THEN RAISE EXCEPTION 'That event is no longer open' USING ERRCODE = 'P0002'; END IF;
  IF public.app_can_view_private_plan(e.id) THEN RETURN; END IF;
  INSERT INTO public.plan_join_requests (plan_id, user_id) VALUES (e.id, auth.uid()) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT u.display_name INTO v_name FROM public.profiles u WHERE u.id = auth.uid();
  INSERT INTO public.notifications (user_id, type, title, body, data)
  SELECT w.id, 'join_request', COALESCE(v_name, 'A friend') || ' asked to join', e.title, jsonb_build_object('type', 'join_request', 'plan_id', e.id, 'from_user_id', auth.uid())
    FROM (SELECT e.owner_id AS id UNION SELECT c.user_id FROM public.plan_cohosts c WHERE c.plan_id = e.id) w;
END $$;

CREATE FUNCTION public.join_requests(p_plan uuid) RETURNS TABLE (user_id uuid, name text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT j.user_id, COALESCE(u.display_name::text, 'A friend'), j.created_at
    FROM public.plan_join_requests j LEFT JOIN public.profiles u ON u.id = j.user_id
   WHERE j.plan_id = p_plan AND j.declined_at IS NULL AND (public.app_is_plan_host(p_plan) OR public.app_is_cohost(p_plan))
     AND NOT EXISTS (SELECT 1 FROM public.plan_invites i WHERE i.plan_id = p_plan AND i.invited_user_id = j.user_id)
     AND NOT EXISTS (SELECT 1 FROM public.plan_removed_users x WHERE x.plan_id = p_plan AND x.user_id = j.user_id)
   ORDER BY j.created_at, j.user_id;
$$;

CREATE FUNCTION public.answer_join_request(p_plan uuid, p_user uuid, p_yes boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_title text;
BEGIN
  IF (public.app_is_plan_host(p_plan) OR public.app_is_cohost(p_plan)) IS NOT TRUE THEN
    RAISE EXCEPTION 'Only the host or a co-host can answer' USING ERRCODE = '42501';
  END IF;
  -- Locked, so two hosts answering at once invite the person once.
  PERFORM 1 FROM public.plan_join_requests j WHERE j.plan_id = p_plan AND j.user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'That request is no longer there' USING ERRCODE = 'P0002'; END IF;
  IF p_yes IS NOT TRUE THEN
    UPDATE public.plan_join_requests j SET declined_at = now() WHERE j.plan_id = p_plan AND j.user_id = p_user;
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM public.plan_invites i WHERE i.plan_id = p_plan AND i.invited_user_id = p_user) THEN RETURN; END IF;
  INSERT INTO public.plan_invites (plan_id, invited_user_id, invited_by) VALUES (p_plan, p_user, auth.uid());
  SELECT e.title INTO v_title FROM public.plans e WHERE e.id = p_plan;
  INSERT INTO public.notifications (user_id, type, title, body, data)
  VALUES (p_user, 'plan_invite', 'You''re in', 'You can now open ' || v_title || ' and say you''re coming.', jsonb_build_object('type', 'plan_invite', 'plan_id', p_plan, 'from_user_id', auth.uid()));
END $$;

REVOKE ALL ON FUNCTION public.friend_event(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.friend_event(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.ask_to_join(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ask_to_join(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.join_requests(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_requests(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.answer_join_request(uuid, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.answer_join_request(uuid, uuid, boolean) TO authenticated;
