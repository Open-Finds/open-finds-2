/*
# A photo on open events in Discover (founder, 26 Dec 2026)

friend_event_photos(items): one picture for each open event I may open, under friend_event's own conditions (open_friend_event).
- The host, and anyone already let in: the event's own photo, if it has one.
- Other friends: never that photo. Its address has the event's id in it, and the id opens all of the event. They get the
  Google photo of the first place that has one, a place friend_event already names for them.

SECURITY DEFINER because plans and stops are closed to friends; it takes no user id, only auth.uid(), and writes nothing.
Adds one function. No data changes.

Rollback: supabase/rollback/20270112120000_friend_event_photos.rollback.sql
*/

CREATE FUNCTION public.friend_event_photos(p_items uuid[]) RETURNS TABLE (item_id uuid, photo_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT i.id, x.photo
    FROM (SELECT DISTINCT u.id FROM unnest(p_items[1:30]) AS u(id)) i
   CROSS JOIN LATERAL public.open_friend_event(i.id) e
   CROSS JOIN LATERAL (SELECT COALESCE(
     CASE WHEN public.app_can_view_private_plan(e.id) THEN e.cover_url END,
     (SELECT s.photo_url FROM public.stops s
       WHERE s.plan_id = e.id AND s.photo_url ~ '^https://lh[0-9]\.googleusercontent\.com/'
       ORDER BY s.day, s.sort_order LIMIT 1)) AS photo) x
   WHERE x.photo IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.friend_event_photos(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.friend_event_photos(uuid[]) TO authenticated;
