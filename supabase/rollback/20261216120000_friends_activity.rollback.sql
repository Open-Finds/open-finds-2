-- Undo 20261216120000_friends_activity. Loses who chose private, what they hid, and visit dates.
-- Put the older app back first: the new Friends page needs friends_activity.
DROP FUNCTION IF EXISTS public.friends_activity(timestamptz, uuid, integer);
CREATE OR REPLACE FUNCTION public.friends_ratings(p_id uuid)
RETURNS TABLE (user_id uuid, display_name text, rating smallint)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH place AS (
    SELECT s.venue_id, lower(btrim(s.name)) AS name, lower(btrim(s.address)) AS address
      FROM public.saved_venues s WHERE s.id = p_id
    UNION ALL
    SELECT v.id, lower(btrim(v.name)), lower(btrim(v.address))
      FROM public.venues v WHERE v.id = p_id
    LIMIT 1
  ), friend AS (
    SELECT CASE WHEN f.requester_id = auth.uid() THEN f.addressee_id ELSE f.requester_id END AS id
      FROM public.friendships f
     WHERE f.status = 'accepted' AND auth.uid() IN (f.requester_id, f.addressee_id)
  )
  SELECT r.id, r.display_name, r.rating
  FROM (
    SELECT DISTINCT ON (friend.id) friend.id, p.display_name::text AS display_name, s.rating
      FROM friend
      JOIN public.saved_venues s ON s.user_id = friend.id::text
      JOIN public.profiles p ON p.id = friend.id
     CROSS JOIN place
     WHERE s.rating IS NOT NULL AND s.rating_shared
       AND (s.venue_id = place.venue_id
         OR (lower(btrim(s.name)) = place.name AND lower(btrim(s.address)) = place.address AND place.address <> ''))
     ORDER BY friend.id, s.created_at DESC
  ) r
  ORDER BY r.rating DESC, r.display_name
  LIMIT 50;
$$;
DROP TRIGGER IF EXISTS saved_venues_set_visited_at ON public.saved_venues;
DROP FUNCTION IF EXISTS public.set_visited_at();
ALTER TABLE public.saved_venues DROP COLUMN IF EXISTS visited_at;
ALTER TABLE public.saved_venues DROP COLUMN IF EXISTS activity_hidden;
DROP TABLE IF EXISTS public.activity_sharing;
