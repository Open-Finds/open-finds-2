/*
# Discover: outings (founder, 17 Dec 2026)

A post can now be an outing: a title, photos, a few words, and one to six places, each with an optional tip.

## friend_posts
- title and stops: both set on an outing, neither on an older post about one place. stops is a JSON list checked by
  valid_post_stops(): only the fields named there, with the same limits as the post's own place. The post's own place
  is always the first stop, so older apps show an outing as a post about that place.
- photos: up to 8 (was 4). body: up to 1000 characters (was 500), and may be empty when there are photos.

## report_friend_post(), notify_friend_post()
A report carries the outing's title and tips too. A notification names the outing by its title.

## discover_feed(...)
Same arguments and rules; two more columns (title, stops), which older apps ignore.

Rollback: supabase/rollback/20261224120000_discover_outings.rollback.sql
*/

-- Only reads its argument. Used by the check below, so everyone who can post must be able to run it.
CREATE FUNCTION public.valid_post_stops(p_stops jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE s jsonb;
BEGIN
  IF jsonb_typeof(p_stops) IS DISTINCT FROM 'array' OR jsonb_array_length(p_stops) > 6 OR octet_length(p_stops::text) > 30000 THEN RETURN false; END IF;
  FOR s IN SELECT * FROM jsonb_array_elements(p_stops) LOOP
    IF (jsonb_typeof(s) = 'object'
      AND s - ARRAY['venue_id', 'name', 'address', 'type', 'lat', 'lon', 'tags', 'photo_url', 'note'] = '{}'::jsonb
      AND jsonb_typeof(s->'name') = 'string' AND char_length(btrim(s->>'name')) BETWEEN 1 AND 200 AND char_length(s->>'name') <= 200
      AND jsonb_typeof(s->'address') = 'string' AND char_length(s->>'address') <= 500
      AND jsonb_typeof(s->'type') = 'string' AND char_length(s->>'type') <= 40
      AND COALESCE(jsonb_typeof(s->'lat'), 'null') IN ('number', 'null') AND COALESCE(jsonb_typeof(s->'lon'), 'null') IN ('number', 'null')
      AND COALESCE(jsonb_typeof(s->'note'), 'null') IN ('string', 'null') AND char_length(COALESCE(s->>'note', '')) <= 140
      AND (s->>'photo_url' IS NULL OR s->>'photo_url' ~ '^https://lh[0-9]\.googleusercontent\.com/')
      AND (s->>'venue_id' IS NULL OR s->>'venue_id' ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
      AND jsonb_typeof(s->'tags') = 'array' AND jsonb_array_length(s->'tags') <= 60) IS NOT TRUE THEN RETURN false; END IF;
  END LOOP;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.valid_post_stops(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.valid_post_stops(jsonb) TO authenticated;

ALTER TABLE public.friend_posts
  ADD COLUMN title text CHECK (char_length(btrim(title)) BETWEEN 1 AND 80 AND char_length(title) <= 80),
  ADD COLUMN stops jsonb NOT NULL DEFAULT '[]' CONSTRAINT friend_posts_stops CHECK (public.valid_post_stops(stops)),
  ADD CONSTRAINT friend_posts_outing CHECK (CASE WHEN title IS NULL THEN stops = '[]'
    ELSE (stops->0->>'name' = name AND stops->0->>'address' = address) IS TRUE END),
  DROP CONSTRAINT friend_posts_body_check,
  ADD CONSTRAINT friend_posts_body_check CHECK (char_length(body) <= 1000 AND (char_length(btrim(body)) > 0 OR (title IS NOT NULL AND cardinality(photos) > 0))),
  DROP CONSTRAINT friend_posts_photos,
  ADD CONSTRAINT friend_posts_photos CHECK (
    cardinality(photos) <= 8 AND array_position(photos, NULL) IS NULL
    AND (cardinality(photos) = 0 OR array_to_string(photos, ',') ~ ('^' || user_id::text || '/[0-9a-f-]{36}\.jpg(,' || user_id::text || '/[0-9a-f-]{36}\.jpg)*$')));
GRANT INSERT (title, stops) ON public.friend_posts TO authenticated;

CREATE OR REPLACE FUNCTION public.notify_friend_post() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_type text := TG_ARGV[0];
  v_author uuid;
  v_place text;
  v_name text;
BEGIN
  SELECT p.user_id, COALESCE(p.title, p.name) INTO v_author, v_place FROM public.friend_posts p WHERE p.id = NEW.post_id;
  IF v_author IS NULL OR v_author = NEW.user_id THEN RETURN NULL; END IF;
  -- Liking, unliking and liking again tells them once.
  IF v_type = 'post_like' AND EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = v_author AND n.type = v_type
       AND n.data->>'post_id' = NEW.post_id::text AND n.data->>'from_user_id' = NEW.user_id::text) THEN RETURN NULL; END IF;
  SELECT p.display_name INTO v_name FROM public.profiles p WHERE p.id = NEW.user_id;
  INSERT INTO public.notifications (user_id, type, title, body, data)
  VALUES (v_author, v_type,
    COALESCE(v_name, 'A friend') || CASE v_type WHEN 'post_like' THEN ' liked your post' ELSE ' commented on your post' END,
    CASE v_type WHEN 'post_like' THEN v_place ELSE left(to_jsonb(NEW)->>'body', 140) END,
    jsonb_build_object('type', v_type, 'post_id', NEW.post_id, 'from_user_id', NEW.user_id));
  RETURN NULL;
END $$;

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

-- New columns need a new function.
DROP FUNCTION public.discover_feed(timestamptz, uuid, integer);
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
