/*
# The Friends page shows what friends save and visit

Founder-approved 15 Dec 2026. Sharing is on by default, with a switch to keep it private; saves and
visits from before today are shared too, once their owner has been told.

## activity_sharing
One row per person, made when they have seen "Friends can now see your saves" (or used the switch).
  no row         not told yet: friends see nothing
  sharing true   accepted friends see their saves and visits
  sharing false  private: no activity, and no ratings on venue pages either
RLS: a person reads and writes only their own row.

## saved_venues.activity_hidden
"Hide" on a single place. Hides its rating from friends too.

## saved_venues.visited_at
When "Mark visited" was pressed, set by a trigger. Visits from before today have no date (it was
never recorded), so the app shows when those places were saved.

## friends_activity(...)
The caller's accepted friends' saves and visits, newest first, a page at a time.
SECURITY DEFINER because nobody can read another person's saved_venues. It never returns notes,
links, collections, free-typed tags (people write private things there) or the saved venue's id:
with that id, anyone could open its page and see the link. `item_id` is a one-way key for the app's
list; `place_id` is the shared venue, when there is one. A rating comes back only when its owner
chose to share it (rating_shared). Read-only and cheap, so no rate limit (repository rule).

## friends_ratings(...)
Same as before, and now also respects the switch and Hide.

Rollback: supabase/rollback/20261216120000_friends_activity.rollback.sql
*/

CREATE TABLE public.activity_sharing (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  sharing boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.activity_sharing ENABLE ROW LEVEL SECURITY;
CREATE POLICY select_own_activity_sharing ON public.activity_sharing FOR SELECT
  TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY insert_own_activity_sharing ON public.activity_sharing FOR INSERT
  TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY update_own_activity_sharing ON public.activity_sharing FOR UPDATE
  TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
REVOKE ALL ON public.activity_sharing FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.activity_sharing TO authenticated;

ALTER TABLE public.saved_venues ADD COLUMN activity_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.saved_venues ADD COLUMN visited_at timestamptz;

CREATE FUNCTION public.set_visited_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NOT NEW.visited THEN NEW.visited_at := NULL;
  ELSIF TG_OP = 'INSERT' OR NOT OLD.visited THEN NEW.visited_at := now();
  ELSE NEW.visited_at := OLD.visited_at;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.set_visited_at() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER saved_venues_set_visited_at BEFORE INSERT OR UPDATE ON public.saved_venues
  FOR EACH ROW EXECUTE FUNCTION public.set_visited_at();

CREATE FUNCTION public.friends_activity(
  p_before timestamptz DEFAULT NULL, p_before_item uuid DEFAULT NULL, p_limit integer DEFAULT 30)
RETURNS TABLE (
  item_id uuid, user_id uuid, display_name text, kind text, happened_at timestamptz, dated boolean,
  place_id uuid, name text, address text, type text, lat double precision, lon double precision,
  tags text[], photo_url text, rating smallint, is_mine boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH friend AS (
    SELECT p.id, p.display_name::text AS display_name
      FROM public.friendships f
      JOIN public.profiles p ON p.id = CASE WHEN f.requester_id = auth.uid() THEN f.addressee_id ELSE f.requester_id END
      JOIN public.activity_sharing a ON a.user_id = p.id AND a.sharing
     WHERE f.status = 'accepted' AND auth.uid() IN (f.requester_id, f.addressee_id)
  ), item AS (
    SELECT md5(s.id::text)::uuid AS item_id, friend.id AS friend_id, friend.display_name, s.*,
           COALESCE(s.visited_at, s.created_at) AS at
      FROM friend
      JOIN public.saved_venues s ON s.user_id = friend.id::text
     WHERE NOT s.activity_hidden
  ), page AS (
    SELECT * FROM item i
     WHERE p_before IS NULL OR i.at < p_before OR (i.at = p_before AND i.item_id < p_before_item)
     ORDER BY i.at DESC, i.item_id DESC
     LIMIT least(greatest(COALESCE(p_limit, 30), 1), 50)
  )
  SELECT i.item_id, i.friend_id, i.display_name,
         CASE WHEN i.visited THEN 'visited' ELSE 'saved' END, i.at, (NOT i.visited OR i.visited_at IS NOT NULL),
         i.venue_id, i.name::text, i.address::text, i.type::text, i.lat::double precision, i.lon::double precision,
         ARRAY(SELECT t FROM unnest(i.tags) t WHERE t ~ '^(category|cuisine|specialty|attribute):[a-z_]+$'),
         CASE WHEN i.photo_url ~ '^https://lh[0-9]\.googleusercontent\.com/' THEN i.photo_url END,
         CASE WHEN i.rating_shared THEN i.rating::smallint END,
         EXISTS (SELECT 1 FROM public.saved_venues m
                  WHERE m.user_id = auth.uid()::text
                    AND (m.venue_id = i.venue_id
                      OR (lower(btrim(m.name)) = lower(btrim(i.name)) AND lower(btrim(m.address)) = lower(btrim(i.address)))))
    FROM page i
   ORDER BY i.at DESC, i.item_id DESC;
$$;
REVOKE ALL ON FUNCTION public.friends_activity(timestamptz, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.friends_activity(timestamptz, uuid, integer) TO authenticated;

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
     WHERE s.rating IS NOT NULL AND s.rating_shared AND NOT s.activity_hidden
       AND NOT EXISTS (SELECT 1 FROM public.activity_sharing a WHERE a.user_id = friend.id AND NOT a.sharing)
       AND (s.venue_id = place.venue_id
         OR (lower(btrim(s.name)) = place.name AND lower(btrim(s.address)) = place.address AND place.address <> ''))
     ORDER BY friend.id, s.created_at DESC
  ) r
  ORDER BY r.rating DESC, r.display_name
  LIMIT 50;
$$;
