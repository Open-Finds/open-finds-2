-- Rollback for 20261225120000_memories.sql. Memories go back to being outings of whoever made them: private ones, and
-- ones without a place, are deleted (an outing cannot be either), and so is everything other people added.
DROP FUNCTION public.discover_feed(timestamptz, uuid, integer), public.my_memories(timestamptz, uuid, integer);
DROP FUNCTION public.discover_rows(boolean, timestamptz, uuid, integer);
DROP TRIGGER friend_posts_split ON public.friend_posts;
DROP FUNCTION public.split_memory();
DROP FUNCTION public.leave_memory(uuid);
DROP FUNCTION public.remove_memory_item(uuid);
DROP FUNCTION public.update_memory(uuid, text, text, boolean);
DROP FUNCTION public.create_memory(text, text, boolean, text[], jsonb, uuid[]);
DROP FUNCTION public.set_memory_people(uuid, uuid[]);
DROP FUNCTION public.add_memory_place(uuid, jsonb);
DROP FUNCTION public.add_memory_photos(uuid, text[]);
DROP FUNCTION public.open_memory(uuid, boolean);
DELETE FROM public.friend_posts p WHERE p.title IS NOT NULL AND (NOT p.shared OR NOT EXISTS (SELECT 1 FROM public.memory_places x WHERE x.post_id = p.id AND x.user_id = p.user_id));
UPDATE public.friend_posts p SET
  photos = ARRAY(SELECT x.photo FROM public.memory_photos x WHERE x.post_id = p.id AND x.user_id = p.user_id AND x.photo LIKE '%.jpg' ORDER BY x.nr LIMIT 8),
  stops = (SELECT jsonb_agg(s.place ORDER BY s.nr) FROM (SELECT x.place, x.nr FROM public.memory_places x WHERE x.post_id = p.id AND x.user_id = p.user_id ORDER BY x.nr LIMIT 6) s)
 WHERE p.title IS NOT NULL;
UPDATE public.friend_posts SET name = stops->0->>'name', address = stops->0->>'address', type = stops->0->>'type' WHERE title IS NOT NULL;
UPDATE public.friend_posts SET body = title WHERE title IS NOT NULL AND btrim(body) = '' AND photos = '{}';
CREATE OR REPLACE FUNCTION public.can_see_friend_post(p_post_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.friend_posts p
    WHERE p.id = p_post_id AND (p.user_id = auth.uid() OR (
      public.are_friends(p.user_id, auth.uid())
      AND (NOT p.needs_sharing OR EXISTS (SELECT 1 FROM public.activity_sharing a WHERE a.user_id = p.user_id AND a.sharing))
      AND NOT EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE r.post_id = p.id AND r.reporter_id = auth.uid()))));
$$;
CREATE OR REPLACE FUNCTION public.can_see_post_photo(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.friend_posts p WHERE p.photos @> ARRAY[p_name] AND public.can_see_friend_post(p.id))
      OR (public.is_admin() IS TRUE AND EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE p_name = ANY (r.photos)));
$$;
DROP FUNCTION public.in_memory(uuid, uuid, uuid);
UPDATE storage.buckets SET file_size_limit = 2097152, allowed_mime_types = ARRAY['image/jpeg'] WHERE id = 'post-photos';
DROP TABLE public.memory_members, public.memory_photos, public.memory_places;
ALTER TABLE public.friend_posts DROP COLUMN shared,
  DROP CONSTRAINT friend_posts_outing,
  ADD CONSTRAINT friend_posts_outing CHECK (CASE WHEN title IS NULL THEN stops = '[]'
    ELSE (stops->0->>'name' = name AND stops->0->>'address' = address) IS TRUE END),
  DROP CONSTRAINT friend_posts_body_check,
  ADD CONSTRAINT friend_posts_body_check CHECK (char_length(body) <= 1000 AND (char_length(btrim(body)) > 0 OR (title IS NOT NULL AND cardinality(photos) > 0)));
CREATE OR REPLACE FUNCTION public.report_friend_post(p_post_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.friend_post_reports (post_id, reporter_id, author_id, body, name, photos)
  SELECT p.id, auth.uid(), p.user_id,
         concat_ws(E'\n', NULLIF(p.body, ''), (SELECT string_agg((s->>'name') || COALESCE(': ' || (s->>'note'), ''), E'\n') FROM jsonb_array_elements(p.stops) s)),
         COALESCE(p.title, p.name), p.photos
    FROM public.friend_posts p
   WHERE p.id = p_post_id AND p.user_id <> auth.uid() AND public.can_see_friend_post(p.id)
  ON CONFLICT (post_id, reporter_id) DO NOTHING;
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE r.post_id = p_post_id AND r.reporter_id = auth.uid()) THEN
    RAISE EXCEPTION 'That post is no longer there' USING ERRCODE = 'P0002';
  END IF;
END $$;
CREATE FUNCTION public.discover_feed(
  p_before timestamptz DEFAULT NULL, p_before_item uuid DEFAULT NULL, p_limit integer DEFAULT 30)
RETURNS TABLE (
  item_id uuid, user_id uuid, display_name text, kind text, happened_at timestamptz, dated boolean,
  place_id uuid, name text, address text, type text, lat double precision, lon double precision,
  tags text[], photo_url text, rating smallint, is_mine boolean, body text, event_date date, is_own boolean,
  photos text[], like_count integer, liked boolean, comment_count integer,
  title text, stops jsonb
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
     WHERE friend.sharing AND NOT s.activity_hidden
    UNION ALL
    SELECT p.id, author.id, author.display_name, 'post', p.created_at, true, p.venue_id, p.name, p.address, p.type, p.lat, p.lon,
           p.tags, p.photo_url, p.rating, p.body, NULL, author.own, p.photos, p.title, p.stops
      FROM author
      JOIN public.friend_posts p ON p.user_id = author.id
     WHERE (author.sharing OR NOT p.needs_sharing)
       AND NOT EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE r.post_id = p.id AND r.reporter_id = auth.uid())
    UNION ALL
    -- My own too, but only while friends can see it: there means shared.
    SELECT md5('plan:' || e.id::text)::uuid, author.id, author.display_name, 'event', e.created_at, true, NULL, e.title::text, '', 'event',
           NULL, NULL, '{}', NULL, NULL, NULL, e.date::date, author.own, '{}', NULL, '[]'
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
              AND NOT EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = c.id AND r.reporter_id = auth.uid())) ELSE 0 END,
         i.title,
         -- Each place with the same care as the main one: known tags only, Google photos only, and whether I have it.
         COALESCE((SELECT jsonb_agg(jsonb_build_object(
              'place_id', (SELECT v.id FROM public.venues v WHERE v.id = (s.stop->>'venue_id')::uuid),
              'name', s.stop->>'name', 'address', s.stop->>'address', 'type', s.stop->>'type',
              'lat', s.stop->'lat', 'lon', s.stop->'lon', 'note', s.stop->>'note', 'photo_url', s.stop->>'photo_url',
              'tags', (SELECT COALESCE(jsonb_agg(t), '[]') FROM jsonb_array_elements_text(s.stop->'tags') t WHERE t ~ '^(category|cuisine|specialty|attribute):[a-z_]+$'),
              'is_mine', EXISTS (SELECT 1 FROM public.saved_venues m WHERE m.user_id = auth.uid()::text
                AND (m.venue_id = (s.stop->>'venue_id')::uuid
                  OR (lower(btrim(m.name)) = lower(btrim(s.stop->>'name')) AND lower(btrim(m.address)) = lower(btrim(s.stop->>'address')))))
            ) ORDER BY s.nr) FROM jsonb_array_elements(i.stops) WITH ORDINALITY s(stop, nr)), '[]')
    FROM page i
   ORDER BY i.at DESC, i.item_id DESC;
$$;
REVOKE ALL ON FUNCTION public.discover_feed(timestamptz, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_feed(timestamptz, uuid, integer) TO authenticated;
