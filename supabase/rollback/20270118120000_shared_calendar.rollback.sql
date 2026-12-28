-- Undo 20270118120000_shared_calendar.sql. Birthdays, own reminders, colour names and album days people set are lost.
BEGIN;
DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'calendar-reminders'; END IF; END $$;
DO $$
DECLARE c record;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('public.submit_plan_rsvp(uuid,text,text,text,text)', ', ''maybe'')', ')'),
    ('public.change_plan_rsvp(uuid,text,text,text)', ', ''maybe'')', ')'),
    ('public.notification_category(text)', ', ''event_week'', ''birthday'')', ')'),
    ('public.queue_event_reminders()', ' AND r.status <> ''maybe'')', ')'),
    ('public.queue_event_reminders()', '''day'' = ANY (public.reminders_for(a.user_id, e.id)) AND ', ''),
    ('public.queue_event_reminders()', '''2h'' = ANY (public.reminders_for(a.user_id, e.id)) AND ', '')
  ) AS x(fn, was, becomes) LOOP
    EXECUTE replace(pg_get_functiondef(c.fn::regprocedure), c.was, c.becomes);
  END LOOP;
END $$;
UPDATE public.rsvps SET status = 'pending' WHERE status = 'maybe';
DROP FUNCTION public.queue_calendar_reminders(), public.reminders_for(uuid, uuid), public.my_birthdays(), public.birthdays_of(uuid), public.my_plan_answers(), public.set_album_day(uuid, date, date), public.album_facts();
CREATE FUNCTION public.album_facts() RETURNS TABLE (post_id uuid, day timestamptz, plan_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id, COALESCE((SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY ph.taken_at) FROM public.memory_photos ph WHERE ph.post_id = p.id AND ph.taken_at IS NOT NULL), p.created_at), p.plan_id
    FROM public.friend_posts p
   WHERE p.title IS NOT NULL AND (p.user_id = auth.uid() OR p.id IN (SELECT m.post_id FROM public.memory_members m WHERE m.user_id = auth.uid()))
     AND public.in_memory(p.id, p.user_id, auth.uid())
   ORDER BY p.created_at DESC LIMIT 500;
$$;
REVOKE ALL ON FUNCTION public.album_facts() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.album_facts() TO authenticated;
ALTER TABLE public.friend_posts DROP CONSTRAINT friend_posts_album_days, DROP COLUMN album_day, DROP COLUMN album_day_end;
ALTER TABLE public.notification_settings DROP COLUMN event_reminders;
DROP TABLE public.plan_reminders, public.calendar_labels, public.birthdays, public.own_birthday;
DROP FUNCTION public.valid_birthday(integer, integer, integer);
COMMIT;
