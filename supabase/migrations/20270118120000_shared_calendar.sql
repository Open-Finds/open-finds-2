/*
# A calendar for friends and family (founder, 28 Dec 2026)

## New tables (RLS on, each person reads and writes only their own rows)
- plan_reminders: when one person is reminded of one plan. No row: their usual (notification_settings.event_reminders).
- calendar_labels: one colour for a whole kind (pink for every birthday), and names for a person's own colours ("Family").
- birthdays: people a person added, and their own reminder and note for a friend's birthday (friend_id).
- own_birthday: a person's own birthday. Friends see the day and month only when it is shared, and the year only when it was given.

## Changed
- friend_posts.album_day, album_day_end: the day an album is from, set by whoever made it. Before: the photos' day, else the day it was made.
- rsvps can say 'maybe' (submit_plan_rsvp, change_plan_rsvp).
- Reminders follow each person's choice: a week before, the day before, two hours before, or none.

## Functions
SECURITY DEFINER where a closed table or another person's row is read; each takes the person from auth.uid().
- my_birthdays(), my_plan_answers(), set_album_day(), album_facts() (three more columns; older apps ignore them)
- reminders_for(), queue_calendar_reminders(): the scheduled job only. It has no caller input and writes only to the people concerned.

Rollback: supabase/rollback/20270118120000_shared_calendar.rollback.sql
*/

-- ── Own reminders ────────────────────────────────────────────────────────────
ALTER TABLE public.notification_settings ADD COLUMN event_reminders text[] NOT NULL DEFAULT ARRAY['day', '2h']
  CHECK (event_reminders <@ ARRAY['week', 'day', '2h'] AND cardinality(event_reminders) <= 3);

CREATE TABLE public.plan_reminders (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  remind text[] NOT NULL CHECK (remind <@ ARRAY['week', 'day', '2h'] AND cardinality(remind) <= 3),
  PRIMARY KEY (user_id, plan_id)
);
CREATE INDEX plan_reminders_plan ON public.plan_reminders (plan_id);

-- ── Colours by kind, and names for own colours ───────────────────────────────
CREATE TABLE public.calendar_labels (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  key text NOT NULL,
  color text,
  name text,
  PRIMARY KEY (user_id, key),
  CONSTRAINT calendar_labels_kind_or_name CHECK (
    (key IN ('host', 'guest', 'trip', 'birthday') AND name IS NULL AND color IS NOT NULL
      AND color IN ('pink', 'red', 'yellow', 'green', 'navy', 'sky', 'brown', 'grey'))
    OR (key IN ('pink', 'red', 'yellow', 'green', 'navy', 'sky', 'brown', 'grey') AND color IS NULL AND name IS NOT NULL
      AND char_length(btrim(name)) BETWEEN 1 AND 20 AND char_length(name) <= 20))
);

-- ── Birthdays ────────────────────────────────────────────────────────────────
CREATE FUNCTION public.valid_birthday(p_day integer, p_month integer, p_year integer) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT COALESCE(p_month BETWEEN 1 AND 12 AND p_day BETWEEN 1 AND CASE WHEN p_month IN (4, 6, 9, 11) THEN 30 WHEN p_month = 2 THEN
      CASE WHEN p_year IS NULL OR (p_year % 4 = 0 AND (p_year % 100 <> 0 OR p_year % 400 = 0)) THEN 29 ELSE 28 END ELSE 31 END, false)
    AND (p_year IS NULL OR p_year BETWEEN 1900 AND 2100);
$$;

CREATE TABLE public.birthdays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Set: my own reminder and note for a friend who shares their birthday. Their name and day come from them.
  friend_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  name text CHECK (char_length(btrim(name)) BETWEEN 1 AND 60 AND char_length(name) <= 60),
  day smallint, month smallint, year smallint,
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 500),
  remind text[] NOT NULL DEFAULT ARRAY['week', 'same'] CHECK (remind <@ ARRAY['week', 'day', 'same'] AND cardinality(remind) <= 3),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, friend_id),
  CONSTRAINT birthdays_mine_or_friend CHECK (
    (friend_id IS NULL AND name IS NOT NULL AND public.valid_birthday(day, month, year))
    OR (friend_id IS NOT NULL AND name IS NULL AND day IS NULL AND month IS NULL AND year IS NULL))
);
CREATE INDEX birthdays_friend ON public.birthdays (friend_id) WHERE friend_id IS NOT NULL;

CREATE TABLE public.own_birthday (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  day smallint NOT NULL, month smallint NOT NULL, year smallint,
  shared boolean NOT NULL DEFAULT false,
  CONSTRAINT own_birthday_real CHECK (public.valid_birthday(day, month, year))
);

-- ── Everyone's own rows only ─────────────────────────────────────────────────
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['plan_reminders', 'calendar_labels', 'birthdays', 'own_birthday'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()))', t || '_own', t);
  END LOOP;
END $$;

/** The birthdays on one person's calendar: the people they added, and friends who share theirs. */
CREATE FUNCTION public.birthdays_of(p_user uuid)
RETURNS TABLE (id uuid, friend_id uuid, name text, day smallint, month smallint, year smallint, note text, remind text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT b.id, NULL::uuid, b.name, b.day, b.month, b.year, b.note, b.remind
    FROM public.birthdays b WHERE b.user_id = p_user AND b.friend_id IS NULL
  UNION ALL
  SELECT o.user_id, o.user_id, COALESCE(p.display_name::text, 'A friend'), o.day, o.month, o.year, COALESCE(b.note, ''), COALESCE(b.remind, ARRAY['week', 'same'])
    FROM public.own_birthday o
    LEFT JOIN public.profiles p ON p.id = o.user_id
    LEFT JOIN public.birthdays b ON b.user_id = p_user AND b.friend_id = o.user_id
   WHERE o.shared AND o.user_id <> p_user AND public.are_friends(p_user, o.user_id);
$$;
CREATE FUNCTION public.my_birthdays()
RETURNS TABLE (id uuid, friend_id uuid, name text, day smallint, month smallint, year smallint, note text, remind text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$ SELECT * FROM public.birthdays_of(auth.uid()) $$;

-- ── My answers, by plan: the shared view leaves out whose account an answer is ─
CREATE FUNCTION public.my_plan_answers() RETURNS TABLE (plan_id uuid, status text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT DISTINCT ON (r.plan_id) r.plan_id, r.status::text FROM public.rsvps r
   WHERE r.auth_uid = auth.uid() AND auth.uid() IS NOT NULL ORDER BY r.plan_id, r.created_at DESC;
$$;

-- ── "Maybe", and reminders that follow each person's choice ──────────────────
-- Small changes to long functions, made in place. It stops if a function is not what it expects.
CREATE FUNCTION public.reminders_for(p_user uuid, p_plan uuid) RETURNS text[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE((SELECT r.remind FROM public.plan_reminders r WHERE r.user_id = p_user AND r.plan_id = p_plan),
                  (SELECT s.event_reminders FROM public.notification_settings s WHERE s.user_id = p_user), ARRAY['day', '2h']);
$$;

DO $$
DECLARE
  c record; v_def text; v_new text;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('public.submit_plan_rsvp(uuid,text,text,text,text)', '(''in'', ''declined'', ''pending'')', '(''in'', ''declined'', ''pending'', ''maybe'')'),
    ('public.change_plan_rsvp(uuid,text,text,text)', '(''in'', ''declined'')', '(''in'', ''declined'', ''maybe'')'),
    ('public.notification_category(text)', '''decide_date'')', '''decide_date'', ''event_week'', ''birthday'')'),
    -- "Maybe" is asked once more, two days before, like no answer.
    ('public.queue_event_reminders()', 'r.auth_uid = i.user_id)', 'r.auth_uid = i.user_id AND r.status <> ''maybe'')'),
    ('public.queue_event_reminders()', 'WHERE e.date = v_today + 1 AND', 'WHERE ''day'' = ANY (public.reminders_for(a.user_id, e.id)) AND e.date = v_today + 1 AND'),
    ('public.queue_event_reminders()', 'WHERE e.date = v_today AND e.start_time', 'WHERE ''2h'' = ANY (public.reminders_for(a.user_id, e.id)) AND e.date = v_today AND e.start_time')
  ) AS x(fn, was, becomes) LOOP
    v_def := pg_get_functiondef(c.fn::regprocedure);
    v_new := replace(v_def, c.was, c.becomes);
    IF v_new = v_def THEN RAISE EXCEPTION 'Unexpected text in %', c.fn; END IF;
    EXECUTE v_new;
  END LOOP;
END $$;

/** A week before a plan, and birthdays. Trusted scheduled job, like queue_event_reminders: no caller input, and each is sent once. */
CREATE FUNCTION public.queue_calendar_reminders() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_now timestamp := now() AT TIME ZONE 'Australia/Sydney';
  v_today date := v_now::date;
  v_count integer := 0; v_n integer;
BEGIN
  IF v_now::time < TIME '09:00' OR v_now::time >= TIME '21:00' THEN RETURN 0; END IF;

  INSERT INTO public.notifications (user_id, type, title, body, data)
  SELECT a.user_id, 'event_week', 'In a week: ' || COALESCE(NULLIF(btrim(e.title), ''), 'your event'), public.plan_when(e.date, e.start_time) || '.',
         jsonb_build_object('type', 'event_week', 'plan_id', e.id, 'day', e.date, 'url', '/#/plan/' || e.id::text)
    FROM public.plans e CROSS JOIN LATERAL public.plan_audience(e.id, 'coming') a
   WHERE e.date = v_today + 7 AND NOT e.canceled AND COALESCE(e.status, 'active') = 'active' AND e.trip_id IS NULL
     AND 'week' = ANY (public.reminders_for(a.user_id, e.id))
     AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = a.user_id AND n.type = 'event_week' AND n.data->>'plan_id' = e.id::text AND n.data->>'day' = e.date::text);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_count := v_count + v_n;

  -- 29 February is kept on the 28th in other years.
  INSERT INTO public.notifications (user_id, type, title, body, data)
  SELECT w.user_id, 'birthday',
         CASE l.lead WHEN 'same' THEN 'It''s ' || b.name || '''s birthday today' WHEN 'day' THEN b.name || '''s birthday is tomorrow' ELSE b.name || '''s birthday is in a week' END,
         CASE l.lead WHEN 'same' THEN 'Say happy birthday.' ELSE to_char(l.on_day, 'Dy FMDD Mon') || '. Plan something?' END,
         jsonb_build_object('type', 'birthday', 'birthday', b.id, 'day', l.on_day, 'lead', l.lead, 'url', '/#/events')
    FROM (SELECT x.user_id FROM public.birthdays x
          UNION SELECT CASE WHEN f.requester_id = o.user_id THEN f.addressee_id ELSE f.requester_id END
            FROM public.own_birthday o JOIN public.friendships f ON f.status = 'accepted' AND o.user_id IN (f.requester_id, f.addressee_id) WHERE o.shared) w
   CROSS JOIN LATERAL public.birthdays_of(w.user_id) b
   CROSS JOIN (VALUES ('same', v_today), ('day', v_today + 1), ('week', v_today + 7)) AS l(lead, on_day)
   WHERE l.lead = ANY (b.remind)
     AND ((b.month = extract(month FROM l.on_day) AND b.day = extract(day FROM l.on_day))
       OR (b.month = 2 AND b.day = 29 AND extract(month FROM l.on_day) = 2 AND extract(day FROM l.on_day) = 28 AND extract(month FROM l.on_day + 1) = 3))
     AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = w.user_id AND n.type = 'birthday'
       AND n.data->>'birthday' = b.id::text AND n.data->>'day' = l.on_day::text AND n.data->>'lead' = l.lead);
  GET DIAGNOSTICS v_n = ROW_COUNT; v_count := v_count + v_n;
  RETURN v_count;
END $$;

-- ── The day an album is from ─────────────────────────────────────────────────
ALTER TABLE public.friend_posts ADD COLUMN album_day date, ADD COLUMN album_day_end date,
  ADD CONSTRAINT friend_posts_album_days CHECK ((album_day IS NULL AND album_day_end IS NULL)
    OR (album_day >= '1990-01-01' AND (album_day_end IS NULL OR (album_day_end > album_day AND album_day_end < album_day + 60))));

DROP FUNCTION public.album_facts();
CREATE FUNCTION public.album_facts() RETURNS TABLE (post_id uuid, day timestamptz, plan_id uuid, day_end date, day_set date, dated boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id,
         -- Noon in Sydney, so it is the same day on a phone some hours away. Else the middle photo's day: one old photo added later doesn't move the album.
         COALESCE((p.album_day + TIME '12:00') AT TIME ZONE 'Australia/Sydney', t.taken, p.created_at), p.plan_id, p.album_day_end, p.album_day, t.taken IS NOT NULL
    FROM public.friend_posts p
    CROSS JOIN LATERAL (SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY ph.taken_at) AS taken FROM public.memory_photos ph WHERE ph.post_id = p.id AND ph.taken_at IS NOT NULL) t
   WHERE p.title IS NOT NULL AND (p.user_id = auth.uid() OR p.id IN (SELECT m.post_id FROM public.memory_members m WHERE m.user_id = auth.uid()))
     AND public.in_memory(p.id, p.user_id, auth.uid())
   ORDER BY p.created_at DESC LIMIT 500;
$$;

/** Whoever made the album says when it was. No day: back to the photos' own. */
CREATE FUNCTION public.set_album_day(p_post_id uuid, p_day date, p_day_end date DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- A day more: the phone may be ahead of Sydney.
  IF COALESCE(p_day_end, p_day) > (now() AT TIME ZONE 'Australia/Sydney')::date + 1 THEN
    RAISE EXCEPTION 'Choose a day that has been.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.friend_posts SET album_day = p_day, album_day_end = CASE WHEN p_day_end > p_day THEN p_day_end END
   WHERE id = p_post_id AND user_id = auth.uid() AND title IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Only the host can change the day.' USING ERRCODE = '42501'; END IF;
END $$;

REVOKE ALL ON FUNCTION public.birthdays_of(uuid), public.reminders_for(uuid, uuid), public.queue_calendar_reminders() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.my_birthdays(), public.my_plan_answers(), public.album_facts(), public.set_album_day(uuid, date, date), public.valid_birthday(integer, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_birthdays(), public.my_plan_answers(), public.album_facts(), public.set_album_day(uuid, date, date), public.valid_birthday(integer, integer, integer) TO authenticated;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('calendar-reminders', '5-59/10 * * * *', 'SELECT public.queue_calendar_reminders()');
  END IF;
END $$;
