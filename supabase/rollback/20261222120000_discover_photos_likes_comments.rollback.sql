-- Rollback for 20261222120000_discover_photos_likes_comments.sql. Likes, comments and their reports are deleted, and
-- posts lose their photos. The private bucket post-photos stays: empty and delete it from the dashboard.
-- Posts written by people whose sharing is off go back to being hidden.
DROP FUNCTION IF EXISTS public.discover_feed(timestamptz, uuid, integer);
DROP POLICY IF EXISTS post_photos_select ON storage.objects;
DROP POLICY IF EXISTS post_photos_insert ON storage.objects;
DROP POLICY IF EXISTS post_photos_delete ON storage.objects;
DROP FUNCTION IF EXISTS public.can_see_post_photo(text);
DROP FUNCTION IF EXISTS public.post_comments(uuid);
DROP FUNCTION IF EXISTS public.report_friend_comment(uuid);
DROP FUNCTION IF EXISTS public.admin_resolve_comment_report(uuid, boolean);
DROP TABLE IF EXISTS public.friend_comment_reports;
DROP TABLE IF EXISTS public.friend_post_comments;
DROP TABLE IF EXISTS public.friend_post_likes;
DROP FUNCTION IF EXISTS public.notify_friend_post();
DROP FUNCTION IF EXISTS public.limit_friend_post_comments();
CREATE OR REPLACE FUNCTION public.report_friend_post(p_post_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.friend_post_reports (post_id, reporter_id, author_id, body, name)
  SELECT p.id, auth.uid(), p.user_id, p.body, p.name
    FROM public.friend_posts p
    JOIN public.activity_sharing a ON a.user_id = p.user_id AND a.sharing
   WHERE p.id = p_post_id AND p.user_id <> auth.uid()
     AND EXISTS (SELECT 1 FROM public.friendships f WHERE f.status = 'accepted'
                  AND ((f.requester_id = auth.uid() AND f.addressee_id = p.user_id)
                    OR (f.addressee_id = auth.uid() AND f.requester_id = p.user_id)))
  ON CONFLICT (post_id, reporter_id) DO NOTHING;
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE r.post_id = p_post_id AND r.reporter_id = auth.uid()) THEN
    RAISE EXCEPTION 'That post is no longer there' USING ERRCODE = 'P0002';
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.can_see_friend_post(uuid);
DROP FUNCTION IF EXISTS public.are_friends(uuid, uuid);
ALTER TABLE public.friend_post_reports DROP COLUMN IF EXISTS photos;
ALTER TABLE public.friend_posts DROP CONSTRAINT IF EXISTS friend_posts_photos;
ALTER TABLE public.friend_posts DROP COLUMN IF EXISTS photos, DROP COLUMN IF EXISTS needs_sharing;
CREATE FUNCTION public.discover_feed(
  p_before timestamptz DEFAULT NULL, p_before_item uuid DEFAULT NULL, p_limit integer DEFAULT 30)
RETURNS TABLE (
  item_id uuid, user_id uuid, display_name text, kind text, happened_at timestamptz, dated boolean,
  place_id uuid, name text, address text, type text, lat double precision, lon double precision,
  tags text[], photo_url text, rating smallint, is_mine boolean, body text, event_date date, is_own boolean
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
  ), author AS (
    SELECT id, display_name, false AS own FROM friend
    UNION ALL
    SELECT p.id, p.display_name::text, true FROM public.profiles p WHERE p.id = auth.uid()
  ), item AS (
    SELECT md5(s.id::text)::uuid AS item_id, friend.id AS friend_id, friend.display_name,
           CASE WHEN s.visited THEN 'visited' ELSE 'saved' END AS kind, COALESCE(s.visited_at, s.created_at) AS at,
           (NOT s.visited OR s.visited_at IS NOT NULL) AS dated, s.venue_id, s.name::text AS name, s.address::text AS address,
           s.type::text AS type, s.lat::double precision AS lat, s.lon::double precision AS lon, s.tags,
           s.photo_url::text AS photo_url, CASE WHEN s.rating_shared THEN s.rating::smallint END AS rating,
           NULL::text AS body, NULL::date AS event_date, false AS own
      FROM friend
      JOIN public.saved_venues s ON s.user_id = friend.id::text
     WHERE NOT s.activity_hidden
    UNION ALL
    SELECT p.id, author.id, author.display_name, 'post', p.created_at, true, p.venue_id, p.name, p.address, p.type, p.lat, p.lon,
           p.tags, p.photo_url, p.rating, p.body, NULL, author.own
      FROM author
      JOIN public.friend_posts p ON p.user_id = author.id
     WHERE NOT EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE r.post_id = p.id AND r.reporter_id = auth.uid())
    UNION ALL
    SELECT md5('plan:' || e.id::text)::uuid, friend.id, friend.display_name, 'event', e.created_at, true, NULL, e.title::text, '', 'event',
           NULL, NULL, '{}', NULL, NULL, NULL, e.date::date, false
      FROM friend
      JOIN public.plans e ON e.owner_id = friend.id
     WHERE e.show_to_friends AND e.guests_can_invite AND NOT e.canceled AND e.status = 'active'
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
         i.body, i.event_date, i.own
    FROM page i
   ORDER BY i.at DESC, i.item_id DESC;
$$;
REVOKE ALL ON FUNCTION public.discover_feed(timestamptz, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_feed(timestamptz, uuid, integer) TO authenticated;
