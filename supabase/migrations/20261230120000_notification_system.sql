-- The notification plan approved on 20 Dec 2026: buzz the phone only when it
-- helps someone act; everything else stays in the bell.
--
-- 1. notification_settings: one main switch and five groups per person.
-- 2. notifications.push_state: rows in a pushed group are queued ('pending');
--    the notification-dispatch function sends them, respecting the switches,
--    quiet hours (10pm-8am Sydney) and grouping.
-- 3. Plan changes: date set, moved, new place, cancelled. Guests who said
--    they're in are asked to confirm again (rsvps.confirm_needed), and the
--    event goes back to the top of friends' Discover, at most once a day.
-- 4. Reminders, queued every 10 minutes by pg_cron (queue_event_reminders).

-- ── 1. Switches ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notification_settings (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  push_on boolean NOT NULL DEFAULT true,
  plans boolean NOT NULL DEFAULT true,
  reminders boolean NOT NULL DEFAULT true,
  friends boolean NOT NULL DEFAULT true,
  ai_save boolean NOT NULL DEFAULT true,
  suggestions boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.notification_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "own_notification_settings_select" ON public.notification_settings;
CREATE POLICY "own_notification_settings_select" ON public.notification_settings FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "own_notification_settings_insert" ON public.notification_settings;
CREATE POLICY "own_notification_settings_insert" ON public.notification_settings FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "own_notification_settings_update" ON public.notification_settings;
CREATE POLICY "own_notification_settings_update" ON public.notification_settings FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
REVOKE ALL ON public.notification_settings FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.notification_settings TO authenticated;

-- ── 2. The push queue ────────────────────────────────────────────────────────
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS push_state text;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS push_after timestamptz;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS group_key text;
DO $$ BEGIN
  ALTER TABLE public.notifications ADD CONSTRAINT notifications_push_state_check CHECK (push_state IN ('pending', 'sent', 'off', 'skipped'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_notifications_push_pending ON public.notifications (push_after) WHERE push_state = 'pending';
CREATE INDEX IF NOT EXISTS idx_notifications_user_type ON public.notifications (user_id, type, created_at DESC);

-- Which switch a notification belongs to. NULL: bell only, never pushed.
CREATE OR REPLACE FUNCTION public.notification_category(p_type text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN p_type IN ('plan_invite', 'plan_date_set', 'plan_changed', 'plan_canceled', 'rsvp', 'join_request', 'cohost_added') THEN 'plans'
    WHEN p_type IN ('event_tomorrow', 'event_soon', 'rsvp_nudge', 'review_reminder', 'event_rate', 'decide_date') THEN 'reminders'
    WHEN p_type IN ('friend_request', 'friend_accepted', 'post_comment', 'photo_comment', 'memory_photos', 'memory_added', 'collection_shared') THEN 'friends'
    WHEN p_type IN ('weekend_nudge') THEN 'suggestions'
    ELSE NULL
  END;
$$;

CREATE OR REPLACE FUNCTION public.queue_notification_push()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.push_state IS NULL AND public.notification_category(NEW.type) IS NOT NULL THEN
    NEW.push_state := 'pending';
    NEW.push_after := COALESCE(NEW.push_after, now());
    -- Several answers close together become one "3 people replied".
    IF NEW.type = 'rsvp' AND NEW.data ? 'plan_id' THEN
      NEW.group_key := COALESCE(NEW.group_key, 'rsvp:' || (NEW.data->>'plan_id'));
      NEW.push_after := greatest(NEW.push_after, now() + interval '2 minutes');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_queue_notification_push ON public.notifications;
CREATE TRIGGER trg_queue_notification_push BEFORE INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.queue_notification_push();

-- ── 3. Plan changes ──────────────────────────────────────────────────────────
ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS bumped_at timestamptz;
ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS bump_label text;
ALTER TABLE public.rsvps ADD COLUMN IF NOT EXISTS confirm_needed boolean NOT NULL DEFAULT false;

-- Answering again (change_plan_rsvp) clears "please confirm"; only the plan
-- change below sets it, and it says so with a transaction-local flag.
CREATE OR REPLACE FUNCTION public.clear_rsvp_confirm()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF COALESCE(current_setting('unsaved.reconfirm', true), '') <> 'on' THEN
    NEW.confirm_needed := false;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_clear_rsvp_confirm ON public.rsvps;
CREATE TRIGGER trg_clear_rsvp_confirm BEFORE UPDATE ON public.rsvps
  FOR EACH ROW EXECUTE FUNCTION public.clear_rsvp_confirm();

/** "Sat 3 Jan, 7pm" in Sydney's words; "Date to be decided" for no date. */
CREATE OR REPLACE FUNCTION public.plan_when(p_date date, p_time time)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_date IS NULL OR p_date = DATE '2099-12-31' THEN 'Date to be decided'
    ELSE to_char(p_date, 'Dy FMDD Mon') || COALESCE(', ' || lower(replace(to_char(p_time, 'FMHH12:MIAM'), ':00', '')), '') END;
$$;

-- Who hears about a plan. 'coming': the host, co-hosts and signed-in guests
-- whose latest answer is "in". 'invited': those plus everyone invited (directly
-- or through a group) who has not said no.
CREATE OR REPLACE FUNCTION public.plan_audience(p_plan uuid, p_who text)
RETURNS TABLE (user_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH latest AS (
    SELECT DISTINCT ON (r.auth_uid) r.auth_uid, r.status
      FROM public.rsvps r WHERE r.plan_id = p_plan AND r.auth_uid IS NOT NULL
     ORDER BY r.auth_uid, r.created_at DESC
  ), everyone AS (
    SELECT e.owner_id AS id FROM public.plans e WHERE e.id = p_plan AND e.owner_id IS NOT NULL
    UNION SELECT c.user_id FROM public.plan_cohosts c WHERE c.plan_id = p_plan
    UNION SELECT l.auth_uid FROM latest l WHERE l.status = 'in'
    UNION SELECT i.invited_user_id FROM public.plan_invites i WHERE p_who = 'invited' AND i.plan_id = p_plan AND i.invited_user_id IS NOT NULL
    UNION SELECT m.user_id FROM public.plan_invites i JOIN public.friend_group_members m ON m.group_id = i.group_id
     WHERE p_who = 'invited' AND i.plan_id = p_plan AND i.group_id IS NOT NULL
  )
  SELECT e.id FROM everyone e
   WHERE e.id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM latest l WHERE l.auth_uid = e.id AND l.status = 'declined');
$$;
REVOKE ALL ON FUNCTION public.plan_audience(uuid, text) FROM PUBLIC, anon, authenticated;

-- One notice per person per plan while it waits to be pushed: a date change
-- followed by a time change a minute later is one buzz, saying the latest.
CREATE OR REPLACE FUNCTION public.notify_plan(p_plan uuid, p_type text, p_title text, p_body text, p_who text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'plan:' || p_plan::text;
  v_data jsonb := jsonb_build_object('type', p_type, 'plan_id', p_plan, 'url', '/#/plan/' || p_plan::text);
  v_user uuid;
BEGIN
  FOR v_user IN SELECT a.user_id FROM public.plan_audience(p_plan, p_who) a WHERE a.user_id IS DISTINCT FROM v_actor LOOP
    UPDATE public.notifications n
       SET type = p_type, title = p_title, body = p_body, data = v_data, read = false, created_at = now(),
           push_after = now() + interval '2 minutes'
     WHERE n.user_id = v_user AND n.group_key = v_key AND n.push_state = 'pending';
    IF NOT FOUND THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, group_key, push_after)
      VALUES (v_user, p_type, p_title, p_body, v_data, v_key, now() + interval '2 minutes');
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_plan(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;

-- Before the change is saved: put a moved or newly dated event back at the
-- top of friends' Discover with a label, at most once a day.
CREATE OR REPLACE FUNCTION public.bump_changed_plan()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_label text;
BEGIN
  IF NEW.canceled THEN RETURN NEW; END IF;
  IF OLD.date = DATE '2099-12-31' AND NEW.date <> DATE '2099-12-31' THEN
    v_label := 'Date set: ' || public.plan_when(NEW.date, NEW.start_time);
  ELSIF NEW.date <> DATE '2099-12-31' AND (NEW.date IS DISTINCT FROM OLD.date OR NEW.start_time IS DISTINCT FROM OLD.start_time) THEN
    v_label := 'Moved to ' || public.plan_when(NEW.date, NEW.start_time);
  ELSE
    RETURN NEW;
  END IF;
  NEW.bump_label := v_label;
  IF OLD.bumped_at IS NULL OR OLD.bumped_at < now() - interval '1 day' THEN
    NEW.bumped_at := now();
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS zz_bump_changed_plan ON public.plans;
CREATE TRIGGER zz_bump_changed_plan BEFORE UPDATE OF date, start_time ON public.plans
  FOR EACH ROW EXECUTE FUNCTION public.bump_changed_plan();

-- After the change is saved: tell the people it affects.
CREATE OR REPLACE FUNCTION public.notify_plan_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_title text := COALESCE(NULLIF(btrim(NEW.title), ''), 'Your event');
  v_when text := public.plan_when(NEW.date, NEW.start_time);
  v_today date := (now() AT TIME ZONE 'Australia/Sydney')::date;
  v_reconfirm boolean := false;
BEGIN
  IF COALESCE(NEW.status, 'active') <> 'active' OR NEW.trip_id IS NOT NULL THEN RETURN NULL; END IF;
  IF NOT COALESCE(OLD.canceled, false) AND COALESCE(NEW.canceled, false) THEN
    IF NEW.date = DATE '2099-12-31' OR NEW.date >= v_today THEN
      PERFORM public.notify_plan(NEW.id, 'plan_canceled', v_title || ' is cancelled', 'The host cancelled it.', 'invited');
    END IF;
    RETURN NULL;
  END IF;
  IF COALESCE(NEW.canceled, false) OR (NEW.date <> DATE '2099-12-31' AND COALESCE(NEW.end_date, NEW.date) < v_today) THEN RETURN NULL; END IF;

  IF OLD.date = DATE '2099-12-31' AND NEW.date <> DATE '2099-12-31' THEN
    PERFORM public.notify_plan(NEW.id, 'plan_date_set', 'Date set: ' || v_title, v_when || '. Still in?', 'invited');
    v_reconfirm := true;
  ELSIF NEW.date <> DATE '2099-12-31' AND (NEW.date IS DISTINCT FROM OLD.date OR NEW.start_time IS DISTINCT FROM OLD.start_time) THEN
    PERFORM public.notify_plan(NEW.id, 'plan_changed', v_title || ' moved', 'Now ' || v_when || '. Still in?', 'coming');
    v_reconfirm := true;
  ELSIF NULLIF(btrim(NEW.location), '') IS NOT NULL AND NULLIF(btrim(OLD.location), '') IS NOT NULL
        AND lower(btrim(NEW.location)) <> lower(btrim(OLD.location)) THEN
    PERFORM public.notify_plan(NEW.id, 'plan_changed', v_title || ' has a new place', 'Now at ' || btrim(NEW.location) || '. Still in?', 'coming');
    v_reconfirm := true;
  END IF;

  IF v_reconfirm THEN
    PERFORM set_config('unsaved.reconfirm', 'on', true);
    UPDATE public.rsvps r SET confirm_needed = true
     WHERE r.plan_id = NEW.id AND r.status = 'in' AND NOT COALESCE(r.is_host, false)
       AND r.auth_uid IS DISTINCT FROM auth.uid();
    PERFORM set_config('unsaved.reconfirm', 'off', true);
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_notify_plan_change ON public.plans;
CREATE TRIGGER trg_notify_plan_change AFTER UPDATE OF date, start_time, location, canceled ON public.plans
  FOR EACH ROW EXECUTE FUNCTION public.notify_plan_change();

-- The first place of the night changing is a new place too.
CREATE OR REPLACE FUNCTION public.notify_first_stop_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  e public.plans;
  v_today date := (now() AT TIME ZONE 'Australia/Sydney')::date;
BEGIN
  IF lower(btrim(COALESCE(NEW.name, ''))) = lower(btrim(COALESCE(OLD.name, ''))) OR NULLIF(btrim(OLD.name), '') IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO e FROM public.plans p WHERE p.id = NEW.plan_id;
  IF e.id IS NULL OR e.canceled OR COALESCE(e.status, 'active') <> 'active' OR e.trip_id IS NOT NULL THEN RETURN NULL; END IF;
  IF e.date <> DATE '2099-12-31' AND COALESCE(e.end_date, e.date) < v_today THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM public.stops s WHERE s.plan_id = NEW.plan_id AND s.id <> NEW.id
              AND (COALESCE(s.day, 1), s.sort_order) < (COALESCE(NEW.day, 1), NEW.sort_order)) THEN RETURN NULL; END IF;
  PERFORM public.notify_plan(e.id, 'plan_changed', COALESCE(NULLIF(btrim(e.title), ''), 'Your event') || ' has a new place',
    'Now starting at ' || btrim(NEW.name) || '. Still in?', 'coming');
  PERFORM set_config('unsaved.reconfirm', 'on', true);
  UPDATE public.rsvps r SET confirm_needed = true
   WHERE r.plan_id = e.id AND r.status = 'in' AND NOT COALESCE(r.is_host, false) AND r.auth_uid IS DISTINCT FROM auth.uid();
  PERFORM set_config('unsaved.reconfirm', 'off', true);
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_notify_first_stop_change ON public.stops;
CREATE TRIGGER trg_notify_first_stop_change AFTER UPDATE OF name ON public.stops
  FOR EACH ROW EXECUTE FUNCTION public.notify_first_stop_change();

-- Being made a co-host.
CREATE OR REPLACE FUNCTION public.notify_cohost_added()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_title text;
  v_name text;
BEGIN
  IF NEW.user_id = auth.uid() THEN RETURN NULL; END IF;
  SELECT COALESCE(NULLIF(btrim(p.title), ''), 'an event') INTO v_title FROM public.plans p WHERE p.id = NEW.plan_id;
  SELECT u.display_name INTO v_name FROM public.profiles u WHERE u.id = auth.uid();
  INSERT INTO public.notifications (user_id, type, title, body, data)
  VALUES (NEW.user_id, 'cohost_added', COALESCE(v_name, 'The host') || ' made you a co-host', 'You can now edit ' || v_title || '.',
          jsonb_build_object('type', 'cohost_added', 'plan_id', NEW.plan_id, 'url', '/#/plan/' || NEW.plan_id::text || '/dashboard'));
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_notify_cohost_added ON public.plan_cohosts;
CREATE TRIGGER trg_notify_cohost_added AFTER INSERT ON public.plan_cohosts
  FOR EACH ROW EXECUTE FUNCTION public.notify_cohost_added();

-- ── 4. Reminders ─────────────────────────────────────────────────────────────
-- Run by pg_cron every 10 minutes. Trusted scheduled job: no caller input,
-- SECURITY DEFINER because it reads every event; it only writes notifications
-- for the people each event already concerns. Each reminder is sent once.
CREATE OR REPLACE FUNCTION public.queue_event_reminders()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_now timestamp := now() AT TIME ZONE 'Australia/Sydney';
  v_today date := (now() AT TIME ZONE 'Australia/Sydney')::date;
  v_count integer := 0;
  v_n integer;
BEGIN
  -- The day before, from 6pm.
  IF v_now::time >= TIME '18:00' THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    SELECT a.user_id, 'event_tomorrow', 'Tomorrow: ' || COALESCE(NULLIF(btrim(e.title), ''), 'your event'),
           public.plan_when(e.date, e.start_time) || COALESCE(' at ' || f.name, '') || '.',
           jsonb_build_object('type', 'event_tomorrow', 'plan_id', e.id, 'url', '/#/plan/' || e.id::text)
      FROM public.plans e
      CROSS JOIN LATERAL public.plan_audience(e.id, 'coming') a
      LEFT JOIN LATERAL (SELECT s.name FROM public.stops s WHERE s.plan_id = e.id ORDER BY COALESCE(s.day, 1), s.sort_order LIMIT 1) f ON true
     WHERE e.date = v_today + 1 AND NOT e.canceled AND COALESCE(e.status, 'active') = 'active' AND e.trip_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = a.user_id AND n.type = 'event_tomorrow' AND n.data->>'plan_id' = e.id::text);
    GET DIAGNOSTICS v_n = ROW_COUNT; v_count := v_count + v_n;
  END IF;

  -- About two hours before it starts, with directions on the event page. Allowed in quiet hours.
  INSERT INTO public.notifications (user_id, type, title, body, data)
  SELECT a.user_id, 'event_soon', COALESCE(NULLIF(btrim(e.title), ''), 'Your event') || ' starts soon',
         'Starts at ' || lower(replace(to_char(e.start_time, 'FMHH12:MIAM'), ':00', '')) || COALESCE(' at ' || f.name, '') || '. Tap for directions.',
         jsonb_build_object('type', 'event_soon', 'plan_id', e.id, 'url', '/#/plan/' || e.id::text, 'urgent', true)
    FROM public.plans e
    CROSS JOIN LATERAL public.plan_audience(e.id, 'coming') a
    LEFT JOIN LATERAL (SELECT s.name FROM public.stops s WHERE s.plan_id = e.id ORDER BY COALESCE(s.day, 1), s.sort_order LIMIT 1) f ON true
   WHERE e.date = v_today AND e.start_time IS NOT NULL AND NOT e.canceled AND COALESCE(e.status, 'active') = 'active' AND e.trip_id IS NULL
     AND (v_today + e.start_time) > v_now AND (v_today + e.start_time) <= v_now + interval '2 hours'
     AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = a.user_id AND n.type = 'event_soon' AND n.data->>'plan_id' = e.id::text);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_count := v_count + v_n;

  -- Two days before, once, to invited people who haven't answered.
  IF v_now::time >= TIME '10:00' THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    SELECT i.user_id, 'rsvp_nudge', 'Are you in? ' || COALESCE(NULLIF(btrim(e.title), ''), 'An event'),
           public.plan_when(e.date, e.start_time) || '. Let the host know.',
           jsonb_build_object('type', 'rsvp_nudge', 'plan_id', e.id, 'url', '/#/plan/' || e.id::text)
      FROM public.plans e
      CROSS JOIN LATERAL (
        SELECT pi.invited_user_id AS user_id FROM public.plan_invites pi WHERE pi.plan_id = e.id AND pi.invited_user_id IS NOT NULL
        UNION SELECT m.user_id FROM public.plan_invites pi JOIN public.friend_group_members m ON m.group_id = pi.group_id WHERE pi.plan_id = e.id
      ) i
     WHERE e.date = v_today + 2 AND NOT e.canceled AND COALESCE(e.status, 'active') = 'active' AND e.trip_id IS NULL
       AND i.user_id IS DISTINCT FROM e.owner_id
       AND NOT EXISTS (SELECT 1 FROM public.plan_cohosts c WHERE c.plan_id = e.id AND c.user_id = i.user_id)
       AND NOT EXISTS (SELECT 1 FROM public.rsvps r WHERE r.plan_id = e.id AND r.auth_uid = i.user_id)
       AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = i.user_id AND n.type = 'rsvp_nudge' AND n.data->>'plan_id' = e.id::text);
    GET DIAGNOSTICS v_n = ROW_COUNT; v_count := v_count + v_n;

    -- A week of "Decide later": nudge the host once.
    INSERT INTO public.notifications (user_id, type, title, body, data)
    SELECT e.owner_id, 'decide_date', 'Ready to pick a date?', COALESCE(NULLIF(btrim(e.title), ''), 'Your event') || ' still has no date. Set one and everyone hears.',
           jsonb_build_object('type', 'decide_date', 'plan_id', e.id, 'url', '/#/plan/' || e.id::text || '/dashboard')
      FROM public.plans e
     WHERE e.date = DATE '2099-12-31' AND e.owner_id IS NOT NULL AND NOT e.canceled AND COALESCE(e.status, 'active') = 'active' AND e.trip_id IS NULL
       AND e.created_at < now() - interval '7 days'
       AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = e.owner_id AND n.type = 'decide_date' AND n.data->>'plan_id' = e.id::text);
    GET DIAGNOSTICS v_n = ROW_COUNT; v_count := v_count + v_n;
  END IF;

  -- The morning after: how was it? (Sponsored nights already get review_reminder.)
  IF v_now::time >= TIME '09:00' AND v_now::time < TIME '21:00' THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    SELECT a.user_id, 'event_rate', 'How was ' || COALESCE(NULLIF(btrim(e.title), ''), 'last night') || '?', 'Rate the places so your friends know where to go.',
           jsonb_build_object('type', 'event_rate', 'plan_id', e.id, 'url', '/#/plan/' || e.id::text)
      FROM public.plans e
      CROSS JOIN LATERAL public.plan_audience(e.id, 'coming') a
     WHERE COALESCE(e.end_date, e.date) = v_today - 1 AND NOT e.canceled AND COALESCE(e.status, 'active') = 'active' AND e.trip_id IS NULL
       AND EXISTS (SELECT 1 FROM public.stops s WHERE s.plan_id = e.id)
       AND NOT EXISTS (SELECT 1 FROM public.stops s WHERE s.plan_id = e.id AND s.venue_partner_id IS NOT NULL)
       AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = a.user_id AND n.type = 'event_rate' AND n.data->>'plan_id' = e.id::text);
    GET DIAGNOSTICS v_n = ROW_COUNT; v_count := v_count + v_n;
  END IF;

  -- Friday afternoon, for people who switched Suggestions on: their saved spots.
  IF extract(isodow FROM v_today) = 5 AND v_now::time >= TIME '16:00' AND v_now::time < TIME '20:00' THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    SELECT st.user_id, 'weekend_nudge', 'Free this weekend?', 'You have ' || c.n || ' saved spots waiting. Pick one?',
           jsonb_build_object('type', 'weekend_nudge', 'url', '/#/venues')
      FROM public.notification_settings st
      CROSS JOIN LATERAL (SELECT count(*) AS n FROM public.saved_venues s WHERE s.user_id = st.user_id::text AND NOT COALESCE(s.visited, false)) c
     WHERE st.suggestions AND st.push_on AND c.n >= 3
       AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = st.user_id AND n.type = 'weekend_nudge' AND n.created_at > now() - interval '6 days');
    GET DIAGNOSTICS v_n = ROW_COUNT; v_count := v_count + v_n;
  END IF;

  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.queue_event_reminders() FROM PUBLIC, anon, authenticated;

-- ── 5. A comment on someone's photo in a shared memory reaches them too ─────
-- (notify_friend_post already tells the memory's maker as 'post_comment'.)
CREATE OR REPLACE FUNCTION public.notify_photo_comment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_owner uuid;
  v_author uuid;
  v_name text;
BEGIN
  IF NEW.photo_id IS NULL THEN RETURN NULL; END IF;
  SELECT ph.user_id INTO v_owner FROM public.memory_photos ph WHERE ph.id = NEW.photo_id;
  SELECT p.user_id INTO v_author FROM public.friend_posts p WHERE p.id = NEW.post_id;
  IF v_owner IS NULL OR v_owner = NEW.user_id OR v_owner = v_author THEN RETURN NULL; END IF;
  SELECT u.display_name INTO v_name FROM public.profiles u WHERE u.id = NEW.user_id;
  INSERT INTO public.notifications (user_id, type, title, body, data)
  VALUES (v_owner, 'photo_comment', COALESCE(v_name, 'A friend') || ' commented on your photo', left(NEW.body, 140),
          jsonb_build_object('type', 'photo_comment', 'post_id', NEW.post_id, 'photo_id', NEW.photo_id, 'from_user_id', NEW.user_id, 'url', '/#/discover'));
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS trg_notify_photo_comment ON public.friend_post_comments;
CREATE TRIGGER trg_notify_photo_comment AFTER INSERT ON public.friend_post_comments
  FOR EACH ROW EXECUTE FUNCTION public.notify_photo_comment();

-- ── 6. Discover: an updated event comes back to the top, labelled ──────────
-- Same as 20261226120000 except the event row's time and body.
CREATE OR REPLACE FUNCTION public.discover_rows(p_mine boolean, p_before timestamptz, p_before_item uuid, p_limit integer)
RETURNS TABLE (
  item_id uuid, user_id uuid, display_name text, kind text, happened_at timestamptz, dated boolean,
  place_id uuid, name text, address text, type text, lat double precision, lon double precision,
  tags text[], photo_url text, rating smallint, is_mine boolean, body text, event_date date, is_own boolean,
  photos text[], like_count integer, liked boolean, comment_count integer,
  title text, stops jsonb, shared boolean, is_member boolean, people jsonb, album jsonb, can_open boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH friend AS (
    SELECT p.id, p.display_name::text AS display_name, COALESCE(a.sharing, false) AS sharing
      FROM public.friendships f
      JOIN public.profiles p ON p.id = CASE WHEN f.requester_id = auth.uid() THEN f.addressee_id ELSE f.requester_id END
      LEFT JOIN public.activity_sharing a ON a.user_id = p.id
     WHERE f.status = 'accepted' AND auth.uid() IN (f.requester_id, f.addressee_id)
  ), author AS (
    SELECT id, display_name, sharing, false AS own FROM friend
    UNION ALL
    SELECT p.id, p.display_name::text, true, true FROM public.profiles p WHERE p.id = auth.uid()
  ), item AS (
    SELECT md5(s.id::text)::uuid AS item_id, friend.id AS friend_id, friend.display_name,
           CASE WHEN s.visited THEN 'visited' ELSE 'saved' END AS kind, COALESCE(s.visited_at, s.created_at) AS at,
           (NOT s.visited OR s.visited_at IS NOT NULL) AS dated, s.venue_id, s.name::text AS name, s.address::text AS address,
           s.type::text AS type, s.lat::double precision AS lat, s.lon::double precision AS lon, s.tags,
           s.photo_url::text AS photo_url, CASE WHEN s.rating_shared THEN s.rating::smallint END AS rating,
           NULL::text AS body, NULL::date AS event_date, false AS own, '{}'::text[] AS photos,
           NULL::text AS title, '[]'::jsonb AS stops
      FROM friend
      JOIN public.saved_venues s ON s.user_id = friend.id::text
     WHERE NOT p_mine AND friend.sharing AND NOT s.activity_hidden
    UNION ALL
    SELECT p.id, author.id, author.display_name, 'post', p.created_at, true, p.venue_id, p.name, p.address, p.type, p.lat, p.lon,
           p.tags, p.photo_url, p.rating, p.body, NULL, author.own, p.photos, p.title, p.stops
      FROM author
      JOIN public.friend_posts p ON p.user_id = author.id
      CROSS JOIN LATERAL (SELECT public.in_memory(p.id, p.user_id, auth.uid()) AND NOT author.own AS member) me
     -- Mine: what I made or am in. Everyone's: what is shown to friends, and what I was added to.
     WHERE CASE WHEN p_mine THEN author.own OR me.member ELSE me.member OR (p.shared AND (author.sharing OR NOT p.needs_sharing)) END
       AND NOT EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE r.post_id = p.id AND r.reporter_id = auth.uid())
    UNION ALL
    -- My own too, but only while friends can see it: there means shared.
    -- A date set or moved puts it back on top with a label (bump_changed_plan, at most once a day).
    SELECT md5('plan:' || e.id::text)::uuid, author.id, author.display_name, 'event', greatest(e.created_at, COALESCE(e.bumped_at, e.created_at)), true, NULL, e.title::text, '', 'event',
           NULL, NULL, '{}', NULL, NULL, CASE WHEN e.bumped_at IS NOT NULL THEN e.bump_label END, e.date::date, author.own, '{}', NULL, '[]'
      FROM author
      JOIN public.plans e ON e.owner_id = author.id
     WHERE NOT p_mine AND EXISTS (SELECT 1 FROM public.activity_sharing a WHERE a.user_id = author.id AND a.sharing) AND e.show_to_friends AND e.guests_can_invite AND NOT e.canceled AND e.status = 'active'
  ), page AS (
    SELECT * FROM item i
     WHERE p_before IS NULL OR i.at < p_before OR (i.at = p_before AND i.item_id < p_before_item)
     ORDER BY i.at DESC, i.item_id DESC
     LIMIT least(greatest(COALESCE(p_limit, 30), 1), 50)
  )
  SELECT i.item_id, i.friend_id, i.display_name, i.kind, i.at, i.dated, i.venue_id, i.name, i.address, i.type, i.lat, i.lon,
         ARRAY(SELECT t FROM unnest(i.tags) t WHERE t ~ '^(category|cuisine|specialty|attribute):[a-z_]+$'),
         CASE WHEN i.photo_url ~ '^https://lh[0-9]\.googleusercontent\.com/' THEN i.photo_url END,
         i.rating,
         i.kind <> 'event' AND EXISTS (SELECT 1 FROM public.saved_venues m
                  WHERE m.user_id = auth.uid()::text
                    AND (m.venue_id = i.venue_id
                      OR (lower(btrim(m.name)) = lower(btrim(i.name)) AND lower(btrim(m.address)) = lower(btrim(i.address))))),
         i.body, i.event_date, i.own,
         -- Photos only, for older apps: album has the videos too.
         i.photos || ARRAY(SELECT ph.photo FROM public.memory_photos ph WHERE ph.photo LIKE '%.jpg' AND i.title IS NOT NULL AND ph.post_id = i.item_id AND public.in_memory(i.item_id, i.friend_id, ph.user_id) ORDER BY ph.nr),
         -- The same people whose comments show: the author and their friends of today.
         CASE WHEN i.kind = 'post' THEN (SELECT count(*)::integer FROM public.friend_post_likes l
            WHERE l.post_id = i.item_id AND (l.user_id = i.friend_id OR public.are_friends(i.friend_id, l.user_id))) ELSE 0 END,
         i.kind = 'post' AND EXISTS (SELECT 1 FROM public.friend_post_likes l WHERE l.post_id = i.item_id AND l.user_id = auth.uid()),
         CASE WHEN i.kind = 'post' THEN (SELECT count(*)::integer FROM public.friend_post_comments c
            WHERE c.post_id = i.item_id AND c.photo_id IS NULL AND (c.user_id = i.friend_id OR public.are_friends(i.friend_id, c.user_id))
              AND NOT EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = c.id AND r.reporter_id = auth.uid())) ELSE 0 END,
         i.title,
         -- Each place with the same care as the main one: known tags only, Google photos only, and whether I have it.
         COALESCE((SELECT jsonb_agg(jsonb_build_object(
              'id', s.id, 'can_remove', auth.uid() IN (s.user_id, i.friend_id),
              'place_id', (SELECT v.id FROM public.venues v WHERE v.id = (s.stop->>'venue_id')::uuid),
              'name', s.stop->>'name', 'address', s.stop->>'address', 'type', s.stop->>'type',
              'lat', s.stop->'lat', 'lon', s.stop->'lon', 'note', s.stop->>'note', 'photo_url', s.stop->>'photo_url',
              'tags', (SELECT COALESCE(jsonb_agg(t), '[]') FROM jsonb_array_elements_text(s.stop->'tags') t WHERE t ~ '^(category|cuisine|specialty|attribute):[a-z_]+$'),
              'is_mine', EXISTS (SELECT 1 FROM public.saved_venues m WHERE m.user_id = auth.uid()::text
                AND (m.venue_id = (s.stop->>'venue_id')::uuid
                  OR (lower(btrim(m.name)) = lower(btrim(s.stop->>'name')) AND lower(btrim(m.address)) = lower(btrim(s.stop->>'address')))))
            ) ORDER BY s.nr) FROM (SELECT mp.id, mp.user_id, mp.place AS stop, mp.nr FROM public.memory_places mp WHERE i.title IS NOT NULL AND mp.post_id = i.item_id) s), '[]'),
         i.kind = 'post' AND EXISTS (SELECT 1 FROM public.friend_posts p WHERE p.id = i.item_id AND p.shared),
         i.kind = 'post' AND NOT i.own AND public.in_memory(i.item_id, i.friend_id, auth.uid()),
         -- Whoever is in it besides its maker, while they are still the maker's friend.
         COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.user_id, 'name', COALESCE(u.display_name::text, 'A friend')) ORDER BY m.created_at, m.user_id)
            FROM public.memory_members m LEFT JOIN public.profiles u ON u.id = m.user_id
           WHERE i.title IS NOT NULL AND m.post_id = i.item_id AND public.are_friends(i.friend_id, m.user_id)), '[]'),
         COALESCE((SELECT jsonb_agg(jsonb_build_object('id', ph.id, 'photo', ph.photo, 'by', CASE WHEN ph.user_id = auth.uid() THEN 'You' ELSE COALESCE(u.display_name::text, 'A friend') END,
              'can_remove', auth.uid() IN (ph.user_id, i.friend_id),
              -- Comments on this one photo (20261226120000), counted like the album's.
              'comments', (SELECT count(*) FROM public.friend_post_comments c WHERE c.photo_id = ph.id AND (c.user_id = i.friend_id OR public.are_friends(i.friend_id, c.user_id))
                AND NOT EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = c.id AND r.reporter_id = auth.uid()))) ORDER BY ph.nr)
            FROM public.memory_photos ph LEFT JOIN public.profiles u ON u.id = ph.user_id
           WHERE i.title IS NOT NULL AND ph.post_id = i.item_id AND public.in_memory(i.item_id, i.friend_id, ph.user_id)), '[]'),
         -- An event friends can open (20261224130000): the same rule as opening it.
         i.kind = 'event' AND EXISTS (SELECT 1 FROM public.open_friend_event(i.item_id))
    FROM page i
   ORDER BY i.at DESC, i.item_id DESC;
$$;

-- ── 8. Guests see "Still in?" too: the shared event page carries the flag ───
-- Same as 20261208120000 plus confirm_needed on each answer.
CREATE OR REPLACE FUNCTION public.get_shared_plan(p_plan_id uuid, p_guest_key text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
                         'is_host', r.is_host, 'confirm_needed', r.confirm_needed)
      ORDER BY r.is_host DESC, r.created_at
    ), '[]'::jsonb)
    INTO v_rsvps FROM rsvps r WHERE r.plan_id = p_plan_id;
  RETURN jsonb_build_object('plan', v_plan, 'stops', v_stops, 'rsvps', v_rsvps);
END;
$function$;

-- ── 7. Schedules (only where pg_cron is already set up: the live project) ────
-- Reminders are queued in SQL every 10 minutes; the dispatcher sends whatever
-- is due every minute. The dispatcher proves itself with CRON_SECRET, like
-- review-reminders (20261014120000).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('event-reminders', 'notification-dispatch');
    PERFORM cron.schedule('event-reminders', '*/10 * * * *', 'SELECT public.queue_event_reminders()');
    PERFORM cron.schedule('notification-dispatch', '* * * * *', $job$
      SELECT net.http_post(
        url := 'https://wfrlkifdlgmlbffumglt.supabase.co/functions/v1/notification-dispatch',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-cron-secret', (SELECT value FROM public.app_secrets WHERE key = 'CRON_SECRET')),
        body := '{}'::jsonb)
      WHERE EXISTS (SELECT 1 FROM public.notifications WHERE push_state = 'pending' AND push_after <= now());
    $job$);
  ELSE
    RAISE NOTICE 'pg_cron / pg_net not set up here: reminders and the dispatcher are not scheduled';
  END IF;
END $$;
