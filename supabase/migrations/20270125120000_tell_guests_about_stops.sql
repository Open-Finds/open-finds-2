-- Guests hear when a plan's places change (founder, 31 Dec 2026).
-- Before, only a new name for the first place was told. Now a place added, taken out, swapped or moved is told too,
-- to everybody who said yes or maybe, but not to whoever changed it.
-- One notice for one round of editing: it remembers the places from before the first change (data.was), says only what
-- is different in the end, waits until nothing has changed for 5 minutes, and goes away if everything is put back.
-- "Still in?" is asked only when the place people go to first is another one.
-- SECURITY DEFINER because it writes other people's notifications; it can only run as a trigger, after row rules
-- have let the person change the stops. Nothing is granted to anybody.

/** The names in p_a that are not in p_b, one for one, in order. */
CREATE OR REPLACE FUNCTION public.places_only_in(p_a jsonb, p_b jsonb)
RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  WITH a AS (SELECT x.e->>'name' AS name, lower(x.e->>'name') AS k, x.n, row_number() OVER (PARTITION BY lower(x.e->>'name') ORDER BY x.n) AS nth
               FROM jsonb_array_elements(p_a) WITH ORDINALITY AS x(e, n)),
       b AS (SELECT lower(y.e->>'name') AS k, count(*) AS c FROM jsonb_array_elements(p_b) AS y(e) GROUP BY 1)
  SELECT COALESCE(array_agg(a.name ORDER BY a.n), '{}') FROM a LEFT JOIN b USING (k) WHERE a.nth > COALESCE(b.c, 0);
$$;

/** "Bar X", "Bar X and Cafe Y", "Bar X, Cafe Y and 2 more". */
CREATE OR REPLACE FUNCTION public.names_in_words(p_names text[])
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE cardinality(p_names) WHEN 0 THEN '' WHEN 1 THEN p_names[1] WHEN 2 THEN p_names[1] || ' and ' || p_names[2]
    ELSE p_names[1] || ', ' || p_names[2] || ' and ' || (cardinality(p_names) - 2) || ' more' END;
$$;

/** What changed between two lists of places, in words; NULL when nothing did. */
CREATE OR REPLACE FUNCTION public.places_changed_words(p_was jsonb, p_now jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE
  v_in text[] := public.places_only_in(p_now, p_was);
  v_out text[] := public.places_only_in(p_was, p_now);
BEGIN
  IF p_was = p_now THEN RETURN NULL; END IF;
  IF cardinality(v_in) = 1 AND cardinality(v_out) = 1 THEN RETURN v_in[1] || ' instead of ' || v_out[1] || '.'; END IF;
  IF cardinality(v_in) + cardinality(v_out) = 0 THEN
    RETURN CASE WHEN lower(p_was::text) = lower(p_now::text) THEN NULL ELSE 'The places are in a new order.' END;
  END IF;
  RETURN concat_ws(' ', 'Added ' || NULLIF(public.names_in_words(v_in), '') || '.', 'Removed ' || NULLIF(public.names_in_words(v_out), '') || '.');
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_places_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  e public.plans;
  n public.notifications;
  v_plans uuid[];
  v_plan uuid;
  v_user uuid;
  v_before jsonb;
  v_now jsonb;
  v_was jsonb;
  v_words text;
  v_first text;
  v_asks boolean;
  v_asked boolean;
  v_status text;
  v_title text;
  v_body text;
  v_data jsonb;
  v_found boolean;
BEGIN
  -- A transition table exists only for its own kind of change, so each has its own query.
  IF TG_OP = 'INSERT' THEN SELECT array_agg(DISTINCT x.plan_id) INTO v_plans FROM new_rows x;
  ELSE SELECT array_agg(DISTINCT x.plan_id) INTO v_plans FROM old_rows x; END IF;

  FOREACH v_plan IN ARRAY COALESCE(v_plans, '{}') LOOP
    SELECT * INTO e FROM public.plans p WHERE p.id = v_plan;
    CONTINUE WHEN e.id IS NULL OR COALESCE(e.canceled, false) OR COALESCE(e.status, 'active') <> 'active' OR e.trip_id IS NOT NULL;
    CONTINUE WHEN e.date <> DATE '2099-12-31' AND COALESCE(e.end_date, e.date) < (now() AT TIME ZONE 'Australia/Sydney')::date;

    -- 'Place to be confirmed' (NO_PLACE in the app) stands for no place yet.
    SELECT COALESCE(jsonb_agg(jsonb_build_object('name', btrim(s.name), 'day', COALESCE(s.day, 1)) ORDER BY COALESCE(s.day, 1), s.sort_order, s.id), '[]')
      INTO v_now FROM public.stops s WHERE s.plan_id = v_plan AND btrim(s.name) NOT IN ('', 'Place to be confirmed');
    IF TG_OP = 'INSERT' THEN
      SELECT COALESCE(jsonb_agg(jsonb_build_object('name', btrim(s.name), 'day', COALESCE(s.day, 1)) ORDER BY COALESCE(s.day, 1), s.sort_order, s.id), '[]')
        INTO v_before FROM public.stops s WHERE s.plan_id = v_plan AND btrim(s.name) NOT IN ('', 'Place to be confirmed')
         AND s.id NOT IN (SELECT x.id FROM new_rows x);
    ELSE
      SELECT COALESCE(jsonb_agg(jsonb_build_object('name', btrim(s.name), 'day', COALESCE(s.day, 1)) ORDER BY COALESCE(s.day, 1), s.sort_order, s.id), '[]')
        INTO v_before FROM (
          SELECT x.id, x.name, x.day, x.sort_order FROM old_rows x WHERE x.plan_id = v_plan
          UNION ALL SELECT c.id, c.name, c.day, c.sort_order FROM public.stops c WHERE c.plan_id = v_plan AND c.id NOT IN (SELECT x.id FROM old_rows x)
        ) s WHERE btrim(s.name) NOT IN ('', 'Place to be confirmed');
    END IF;
    -- A new time, photo or address only.
    CONTINUE WHEN v_before = v_now;

    v_title := COALESCE(NULLIF(btrim(e.title), ''), 'Your event') || ': places changed';
    FOR v_user IN SELECT a.user_id FROM public.plan_audience(v_plan, 'told') a WHERE a.user_id IS DISTINCT FROM auth.uid() LOOP
      -- The notice this round of editing already has. One somebody was already buzzed for is left as it is.
      SELECT * INTO n FROM public.notifications o
       WHERE o.user_id = v_user AND o.group_key = 'places:' || v_plan::text
         AND (o.push_state = 'pending' OR (o.push_state = 'off' AND NOT COALESCE(o.read, false) AND o.created_at > now() - interval '10 minutes'))
       ORDER BY o.created_at DESC LIMIT 1;
      v_found := FOUND;
      v_was := CASE WHEN v_found THEN COALESCE(n.data->'was', v_before) ELSE v_before END;
      v_asked := v_found AND COALESCE((n.data->>'asked')::boolean, false);
      v_words := public.places_changed_words(v_was, v_now);
      SELECT r.status::text INTO v_status FROM public.rsvps r WHERE r.plan_id = v_plan AND r.auth_uid = v_user ORDER BY r.created_at DESC LIMIT 1;

      -- With somewhere to meet first, that is where people go.
      v_first := v_now->0->>'name';
      v_asks := v_words IS NOT NULL AND NULLIF(btrim(e.location), '') IS NULL AND v_first IS NOT NULL
        AND jsonb_array_length(v_was) > 0 AND lower(v_first) IS DISTINCT FROM lower(v_was->0->>'name');

      PERFORM set_config('unsaved.reconfirm', 'on', true);
      IF v_asks AND NOT v_asked THEN
        UPDATE public.rsvps r SET confirm_needed = true
         WHERE r.plan_id = v_plan AND r.auth_uid = v_user AND r.status = 'in' AND NOT COALESCE(r.is_host, false) AND NOT r.confirm_needed;
        v_asked := FOUND;
      ELSIF v_asked AND NOT v_asks THEN
        -- Put back: no need to answer again, unless the day, time or meeting place changed since.
        UPDATE public.rsvps r SET confirm_needed = false
         WHERE r.plan_id = v_plan AND r.auth_uid = v_user AND r.confirm_needed
           AND NOT EXISTS (SELECT 1 FROM public.notifications m WHERE m.user_id = v_user AND m.group_key = 'plan:' || v_plan::text AND m.created_at >= n.created_at);
        v_asked := false;
      END IF;
      PERFORM set_config('unsaved.reconfirm', 'off', true);

      IF v_words IS NULL THEN
        IF v_found THEN DELETE FROM public.notifications WHERE id = n.id; END IF;
        CONTINUE;
      END IF;
      v_body := v_words
        || CASE WHEN v_asks THEN ' Now starting at ' || v_first || '.' ELSE '' END
        || CASE WHEN v_asks AND v_status = 'in' THEN ' Still in?' WHEN v_asks AND v_status = 'maybe' THEN ' Can you make it?' ELSE '' END;
      v_data := jsonb_build_object('type', 'plan_changed', 'plan_id', v_plan, 'url', '/#/plan/' || v_plan::text, 'was', v_was, 'asked', v_asked);
      IF v_found THEN
        UPDATE public.notifications SET title = v_title, body = v_body, data = v_data, read = false, created_at = now(), push_after = now() + interval '5 minutes' WHERE id = n.id;
      ELSE
        INSERT INTO public.notifications (user_id, type, title, body, data, group_key, push_after)
        VALUES (v_user, 'plan_changed', v_title, v_body, v_data, 'places:' || v_plan::text, now() + interval '5 minutes');
      END IF;
    END LOOP;
  END LOOP;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.places_only_in(jsonb, jsonb), public.names_in_words(text[]), public.places_changed_words(jsonb, jsonb), public.notify_places_change()
  FROM PUBLIC, anon, authenticated;

-- The new one says this too; both would be two notices for one change.
DROP TRIGGER IF EXISTS trg_notify_first_stop_change ON public.stops;

DROP TRIGGER IF EXISTS trg_notify_places_added ON public.stops;
CREATE TRIGGER trg_notify_places_added AFTER INSERT ON public.stops
  REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_places_change();
DROP TRIGGER IF EXISTS trg_notify_places_moved ON public.stops;
CREATE TRIGGER trg_notify_places_moved AFTER UPDATE ON public.stops
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_places_change();
DROP TRIGGER IF EXISTS trg_notify_places_removed ON public.stops;
CREATE TRIGGER trg_notify_places_removed AFTER DELETE ON public.stops
  REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_places_change();
