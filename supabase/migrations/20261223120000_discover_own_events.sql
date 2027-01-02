/*
# Discover: my own events show to me too (founder, 17 Dec 2026)

Someone who made an event could not tell whether friends saw it. It now shows as "You made a plan", under the same
rules as for friends: public, not cancelled, "Show friends in Discover" on, and the sharing switch on.
Only the event part of discover_feed changes; arguments, columns and access stay as they were.

Rollback: supabase/rollback/20261223120000_discover_own_events.rollback.sql
*/

CREATE OR REPLACE FUNCTION public.discover_feed(
  p_before timestamptz DEFAULT NULL, p_before_item uuid DEFAULT NULL, p_limit integer DEFAULT 30)
RETURNS TABLE (
  item_id uuid, user_id uuid, display_name text, kind text, happened_at timestamptz, dated boolean,
  place_id uuid, name text, address text, type text, lat double precision, lon double precision,
  tags text[], photo_url text, rating smallint, is_mine boolean, body text, event_date date, is_own boolean,
  photos text[], like_count integer, liked boolean, comment_count integer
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
           NULL::text AS body, NULL::date AS event_date, false AS own, '{}'::text[] AS photos
      FROM friend
      JOIN public.saved_venues s ON s.user_id = friend.id::text
     WHERE friend.sharing AND NOT s.activity_hidden
    UNION ALL
    SELECT p.id, author.id, author.display_name, 'post', p.created_at, true, p.venue_id, p.name, p.address, p.type, p.lat, p.lon,
           p.tags, p.photo_url, p.rating, p.body, NULL, author.own, p.photos
      FROM author
      JOIN public.friend_posts p ON p.user_id = author.id
     WHERE (author.sharing OR NOT p.needs_sharing)
       AND NOT EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE r.post_id = p.id AND r.reporter_id = auth.uid())
    UNION ALL
    -- My own too, but only while friends can see it: there means shared.
    SELECT md5('plan:' || e.id::text)::uuid, author.id, author.display_name, 'event', e.created_at, true, NULL, e.title::text, '', 'event',
           NULL, NULL, '{}', NULL, NULL, NULL, e.date::date, author.own, '{}'
      FROM author
      JOIN public.plans e ON e.owner_id = author.id
     WHERE EXISTS (SELECT 1 FROM public.activity_sharing a WHERE a.user_id = author.id AND a.sharing) AND e.show_to_friends AND e.guests_can_invite AND NOT e.canceled AND e.status = 'active'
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
         i.body, i.event_date, i.own, i.photos,
         -- The same people whose comments show: the author and their friends of today.
         CASE WHEN i.kind = 'post' THEN (SELECT count(*)::integer FROM public.friend_post_likes l
            WHERE l.post_id = i.item_id AND (l.user_id = i.friend_id OR public.are_friends(i.friend_id, l.user_id))) ELSE 0 END,
         i.kind = 'post' AND EXISTS (SELECT 1 FROM public.friend_post_likes l WHERE l.post_id = i.item_id AND l.user_id = auth.uid()),
         CASE WHEN i.kind = 'post' THEN (SELECT count(*)::integer FROM public.friend_post_comments c
            WHERE c.post_id = i.item_id AND (c.user_id = i.friend_id OR public.are_friends(i.friend_id, c.user_id))
              AND NOT EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = c.id AND r.reporter_id = auth.uid())) ELSE 0 END
    FROM page i
   ORDER BY i.at DESC, i.item_id DESC;
$$;
