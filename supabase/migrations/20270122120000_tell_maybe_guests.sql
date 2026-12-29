-- Who hears when a plan changes (founder, 30 Dec 2026).
-- 1. Somebody who said "maybe" was never told that a plan had moved, and could turn up at the old time.
-- 2. A place to meet first that is added or changed is told too, with the time.
-- 3. An all-day plan said "12am" (it is stored as starting at 00:00).
-- 4. An album is called an album, never a "memory" or a "post".
-- Nothing is granted that wasn't before: the same functions, run by the same triggers.

/** "Sat 3 Jan, 7pm"; "Sat 3 Jan" for all day; "Date to be decided" for no date. */
CREATE OR REPLACE FUNCTION public.plan_when(p_date date, p_time time)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE WHEN p_date IS NULL OR p_date = DATE '2099-12-31' THEN 'Date to be decided'
    ELSE to_char(p_date, 'Dy FMDD Mon') || COALESCE(', ' || lower(replace(to_char(NULLIF(p_time, TIME '00:00'), 'FMHH12:MIAM'), ':00', '')), '') END;
$$;

-- 'told': 'coming' and everybody who said maybe. 'coming' itself stays as it is: the reminders use it.
CREATE OR REPLACE FUNCTION public.plan_audience(p_plan uuid, p_who text)
RETURNS TABLE (user_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH latest AS (
    SELECT DISTINCT ON (r.auth_uid) r.auth_uid, r.status
      FROM public.rsvps r WHERE r.plan_id = p_plan AND r.auth_uid IS NOT NULL
     ORDER BY r.auth_uid, r.created_at DESC
  ), everyone AS (
    SELECT e.owner_id AS id FROM public.plans e WHERE e.id = p_plan AND e.owner_id IS NOT NULL
    UNION SELECT c.user_id FROM public.plan_cohosts c WHERE c.plan_id = p_plan
    UNION SELECT l.auth_uid FROM latest l WHERE l.status = 'in' OR (p_who IN ('told', 'invited') AND l.status = 'maybe')
    UNION SELECT i.invited_user_id FROM public.plan_invites i WHERE p_who = 'invited' AND i.plan_id = p_plan AND i.invited_user_id IS NOT NULL
    UNION SELECT m.user_id FROM public.plan_invites i JOIN public.friend_group_members m ON m.group_id = i.group_id
     WHERE p_who = 'invited' AND i.plan_id = p_plan AND i.group_id IS NOT NULL
  )
  SELECT e.id FROM everyone e
   WHERE e.id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM latest l WHERE l.auth_uid = e.id AND l.status = 'declined');
$$;
REVOKE ALL ON FUNCTION public.plan_audience(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_plan(p_plan uuid, p_type text, p_title text, p_body text, p_who text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_key text := 'plan:' || p_plan::text;
  v_data jsonb := jsonb_build_object('type', p_type, 'plan_id', p_plan, 'url', '/#/plan/' || p_plan::text);
  v_user uuid;
  v_body text;
BEGIN
  FOR v_user IN SELECT a.user_id FROM public.plan_audience(p_plan, p_who) a WHERE a.user_id IS DISTINCT FROM v_actor LOOP
    -- Somebody who only said maybe is not "still in".
    v_body := CASE WHEN (SELECT r.status::text FROM public.rsvps r WHERE r.plan_id = p_plan AND r.auth_uid = v_user ORDER BY r.created_at DESC LIMIT 1) = 'maybe'
      THEN replace(p_body, 'Still in?', 'Can you make it?') ELSE p_body END;
    UPDATE public.notifications n
       SET type = p_type, title = p_title, body = v_body, data = v_data, read = false, created_at = now(),
           push_after = now() + interval '2 minutes'
     WHERE n.user_id = v_user AND n.group_key = v_key AND n.push_state = 'pending';
    IF NOT FOUND THEN
      INSERT INTO public.notifications (user_id, type, title, body, data, group_key, push_after)
      VALUES (v_user, p_type, p_title, v_body, v_data, v_key, now() + interval '2 minutes');
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.notify_plan(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.notify_plan_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_title text := COALESCE(NULLIF(btrim(NEW.title), ''), 'Your event');
  v_when text := public.plan_when(NEW.date, NEW.start_time);
  v_today date := (now() AT TIME ZONE 'Australia/Sydney')::date;
  v_reconfirm boolean := false;
  -- The place to meet first, when it is new or another one.
  v_place text := NULLIF(btrim(NEW.location), '');
  v_new_place boolean := v_place IS NOT NULL AND lower(v_place) IS DISTINCT FROM lower(NULLIF(btrim(OLD.location), ''));
  v_meet text := CASE WHEN v_new_place THEN ' Meet at ' || v_place || '.' ELSE '' END;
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
    PERFORM public.notify_plan(NEW.id, 'plan_date_set', 'Date set: ' || v_title, v_when || '.' || v_meet || ' Still in?', 'invited');
    v_reconfirm := true;
  ELSIF NEW.date <> DATE '2099-12-31' AND (NEW.date IS DISTINCT FROM OLD.date OR NEW.start_time IS DISTINCT FROM OLD.start_time) THEN
    PERFORM public.notify_plan(NEW.id, 'plan_changed',
      v_title || CASE WHEN NEW.date = OLD.date AND COALESCE(OLD.start_time, TIME '00:00') = TIME '00:00' THEN ' has a time' ELSE ' moved' END,
      'Now ' || v_when || '.' || v_meet || ' Still in?', 'told');
    v_reconfirm := true;
  ELSIF v_new_place AND NULLIF(btrim(OLD.location), '') IS NOT NULL THEN
    PERFORM public.notify_plan(NEW.id, 'plan_changed', v_title || ' has a new place to meet', 'Meet at ' || v_place || '. Still in?', 'told');
    v_reconfirm := true;
  ELSIF v_new_place THEN
    -- Only more to know: nobody has to answer again.
    PERFORM public.notify_plan(NEW.id, 'plan_changed', 'Where to meet: ' || v_title, 'Meet at ' || v_place || '.', 'told');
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

-- Small changes to longer functions, made in place. It stops if a function is not what it expects.
DO $$
DECLARE
  c record; v_def text; v_new text;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('public.notify_first_stop_change()', '. Still in?'', ''coming'')', '. Still in?'', ''told'')'),
    ('public.set_memory_people(uuid,uuid[])', ' added you to a memory', ' added you to an album'),
    ('public.set_memory_people(uuid,uuid[])', 'A memory holds', 'An album holds'),
    ('public.add_memory_place(uuid,jsonb)', 'A memory holds', 'An album holds'),
    ('public.add_memory_photos(uuid,text[])', 'A memory holds', 'An album holds'),
    ('public.add_memory_photos(uuid,text[])', 'videos to a memory', 'videos to an album'),
    ('public.move_album_photos(uuid[],uuid)', 'A memory holds', 'An album holds'),
    ('public.move_album_photos(uuid[],uuid)', 'videos to a memory', 'videos to an album'),
    -- Only something with a name is an album; one place on its own is still a post.
    ('public.notify_friend_post()', ''' liked your post''', ''' liked your '' || CASE WHEN EXISTS (SELECT 1 FROM public.friend_posts q WHERE q.id = NEW.post_id AND q.title IS NOT NULL) THEN ''album'' ELSE ''post'' END'),
    ('public.notify_friend_post()', ''' commented on your post''', ''' commented on your '' || CASE WHEN EXISTS (SELECT 1 FROM public.friend_posts q WHERE q.id = NEW.post_id AND q.title IS NOT NULL) THEN ''album'' ELSE ''post'' END')
  ) AS x(fn, was, becomes) LOOP
    v_def := pg_get_functiondef(c.fn::regprocedure);
    v_new := replace(v_def, c.was, c.becomes);
    IF v_new = v_def THEN RAISE EXCEPTION 'Unexpected text in %', c.fn; END IF;
    EXECUTE v_new;
  END LOOP;
END $$;

-- The ones already in people's lists.
UPDATE public.notifications SET title = replace(title, ' added you to a memory', ' added you to an album') WHERE type = 'memory_added' AND title LIKE '% added you to a memory';
