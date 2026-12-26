-- Rollback for 20261226120000_photo_comments.sql. Comments on single photos are deleted.
DROP FUNCTION public.photo_comments(uuid);
DELETE FROM public.friend_post_comments WHERE photo_id IS NOT NULL;
DROP TRIGGER friend_post_comments_photo ON public.friend_post_comments;
DROP FUNCTION public.check_comment_photo();
REVOKE INSERT (photo_id) ON public.friend_post_comments FROM authenticated;
ALTER TABLE public.friend_post_comments DROP COLUMN photo_id;
CREATE OR REPLACE FUNCTION public.post_comments(p_post_id uuid)
RETURNS TABLE (id uuid, user_id uuid, display_name text, body text, created_at timestamptz, is_own boolean, can_delete boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM (
    SELECT c.id, c.user_id, COALESCE(u.display_name::text, 'A friend'), c.body, c.created_at,
           c.user_id = auth.uid(), auth.uid() IN (c.user_id, p.user_id)
      FROM public.friend_post_comments c
      JOIN public.friend_posts p ON p.id = c.post_id
      LEFT JOIN public.profiles u ON u.id = c.user_id
     WHERE c.post_id = p_post_id AND public.can_see_friend_post(p_post_id)
       AND (c.user_id = p.user_id OR public.are_friends(p.user_id, c.user_id))
       AND NOT EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = c.id AND r.reporter_id = auth.uid())
     ORDER BY c.created_at DESC, c.id DESC LIMIT 200) newest
   ORDER BY 5, 1;
$$;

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
    SELECT md5('plan:' || e.id::text)::uuid, author.id, author.display_name, 'event', e.created_at, true, NULL, e.title::text, '', 'event',
           NULL, NULL, '{}', NULL, NULL, NULL, e.date::date, author.own, '{}', NULL, '[]'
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
            WHERE c.post_id = i.item_id AND (c.user_id = i.friend_id OR public.are_friends(i.friend_id, c.user_id))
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
              'can_remove', auth.uid() IN (ph.user_id, i.friend_id)) ORDER BY ph.nr)
            FROM public.memory_photos ph LEFT JOIN public.profiles u ON u.id = ph.user_id
           WHERE i.title IS NOT NULL AND ph.post_id = i.item_id AND public.in_memory(i.item_id, i.friend_id, ph.user_id)), '[]'),
         -- An event friends can open (20261224130000): the same rule as opening it.
         i.kind = 'event' AND EXISTS (SELECT 1 FROM public.open_friend_event(i.item_id))
    FROM page i
   ORDER BY i.at DESC, i.item_id DESC;
$$;
