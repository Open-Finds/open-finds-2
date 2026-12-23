/*
# Memories: albums friends fill together (founder, 17 Dec 2026)

An outing becomes a memory: its maker adds friends, and everyone in it adds photos and places. It is seen by the
people in it, and by all the maker's friends only when the maker says so (friend_posts.shared).

## Tables
- memory_members: friends added by the maker. Being in it lasts only while the two are friends.
- memory_photos: each photo or video with who added it, always from that person's own folder. Up to 50 in a memory,
  of which 5 videos from each person. The app takes videos of up to 30 seconds; the bucket, files of up to 50 MB.
- memory_places: each place with who added it, checked by valid_post_stops(). Up to 12 in a memory.
RLS is on with no policies and no grants: everything goes through the functions below, which use auth.uid().

## friend_posts
- shared: true for everything posted before today, which people were told their friends would see.
- photos and stops stay as the way build 39 sends an outing; split_memory() moves them to the tables above.

## Functions
create_memory, update_memory, set_memory_people (maker only); add_memory_photos, add_memory_place (anyone in it);
remove_memory_item (whoever added it, or the maker); leave_memory (takes my photos out); my_memories (made by me or
I am in it). discover_feed keeps its arguments and gains shared, is_member, people, album and can_open (events).
Someone taken out of a memory no longer sees it, and their photos are hidden, not deleted: adding them back shows them.

Rollback: supabase/rollback/20261225120000_memories.rollback.sql
*/

ALTER TABLE public.friend_posts
  ADD COLUMN shared boolean NOT NULL DEFAULT true,
  DROP CONSTRAINT friend_posts_outing,
  ADD CONSTRAINT friend_posts_outing CHECK (title IS NOT NULL OR stops = '[]'),
  DROP CONSTRAINT friend_posts_body_check,
  ADD CONSTRAINT friend_posts_body_check CHECK (char_length(body) <= 1000 AND (char_length(btrim(body)) > 0 OR title IS NOT NULL));

CREATE TABLE public.memory_members (
  post_id uuid NOT NULL REFERENCES public.friend_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX memory_members_user ON public.memory_members (user_id);
CREATE TABLE public.memory_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nr bigint GENERATED ALWAYS AS IDENTITY,
  post_id uuid NOT NULL REFERENCES public.friend_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  photo text NOT NULL UNIQUE CHECK (photo ~ ('^' || user_id::text || '/[0-9a-f-]{36}\.(jpg|mp4|mov|webm)$')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX memory_photos_post ON public.memory_photos (post_id, nr);
CREATE INDEX memory_photos_user ON public.memory_photos (user_id, created_at);
CREATE TABLE public.memory_places (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nr bigint GENERATED ALWAYS AS IDENTITY,
  post_id uuid NOT NULL REFERENCES public.friend_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  place jsonb NOT NULL CHECK (public.valid_post_stops(jsonb_build_array(place))),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX memory_places_post ON public.memory_places (post_id, nr);
CREATE INDEX memory_places_user ON public.memory_places (user_id);
ALTER TABLE public.memory_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memory_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memory_places ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.memory_members, public.memory_photos, public.memory_places FROM PUBLIC, anon, authenticated;

UPDATE storage.buckets SET file_size_limit = 52428800, allowed_mime_types = ARRAY['image/jpeg', 'video/mp4', 'video/quicktime', 'video/webm'] WHERE id = 'post-photos';

-- Only for the functions below: not callable from the app.
CREATE FUNCTION public.in_memory(p_post_id uuid, p_author uuid, p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_user = p_author OR (EXISTS (SELECT 1 FROM public.memory_members m WHERE m.post_id = p_post_id AND m.user_id = p_user)
    AND public.are_friends(p_author, p_user));
$$;
REVOKE ALL ON FUNCTION public.in_memory(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.split_memory() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.memory_photos (post_id, user_id, photo) SELECT NEW.id, NEW.user_id, x FROM unnest(NEW.photos) WITH ORDINALITY u(x, n) ORDER BY n ON CONFLICT DO NOTHING;
  INSERT INTO public.memory_places (post_id, user_id, place) SELECT NEW.id, NEW.user_id, x FROM jsonb_array_elements(NEW.stops) WITH ORDINALITY u(x, n) ORDER BY n;
  UPDATE public.friend_posts SET photos = '{}', stops = '[]' WHERE id = NEW.id;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.split_memory() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER friend_posts_split AFTER INSERT ON public.friend_posts
  FOR EACH ROW WHEN (NEW.title IS NOT NULL AND (NEW.stops <> '[]' OR NEW.photos <> '{}')) EXECUTE FUNCTION public.split_memory();

-- Outings shared before today.
INSERT INTO public.memory_photos (post_id, user_id, photo) SELECT p.id, p.user_id, u.x FROM public.friend_posts p, unnest(p.photos) WITH ORDINALITY u(x, n) WHERE p.title IS NOT NULL ORDER BY p.created_at, u.n ON CONFLICT DO NOTHING;
INSERT INTO public.memory_places (post_id, user_id, place) SELECT p.id, p.user_id, u.x FROM public.friend_posts p, jsonb_array_elements(p.stops) WITH ORDINALITY u(x, n) WHERE p.title IS NOT NULL ORDER BY p.created_at, u.n;
UPDATE public.friend_posts SET photos = '{}', stops = '[]' WHERE title IS NOT NULL;

-- Likes, comments, reports and photos all ask this one question.
CREATE OR REPLACE FUNCTION public.can_see_friend_post(p_post_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.friend_posts p
    WHERE p.id = p_post_id AND (p.user_id = auth.uid() OR (
      (public.in_memory(p.id, p.user_id, auth.uid()) OR (p.shared AND public.are_friends(p.user_id, auth.uid())
        AND (NOT p.needs_sharing OR EXISTS (SELECT 1 FROM public.activity_sharing a WHERE a.user_id = p.user_id AND a.sharing))))
      AND NOT EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE r.post_id = p.id AND r.reporter_id = auth.uid()))));
$$;

CREATE OR REPLACE FUNCTION public.can_see_post_photo(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.friend_posts p WHERE p.photos @> ARRAY[p_name] AND public.can_see_friend_post(p.id))
      OR EXISTS (SELECT 1 FROM public.memory_photos ph JOIN public.friend_posts p ON p.id = ph.post_id
                  WHERE ph.photo = p_name AND public.in_memory(p.id, p.user_id, ph.user_id) AND public.can_see_friend_post(p.id))
      OR (public.is_admin() IS TRUE AND EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE p_name = ANY (r.photos)));
$$;

-- The memory, locked, when the person asking is in it (or made it). Raises otherwise.
CREATE FUNCTION public.open_memory(p_post_id uuid, p_maker_only boolean) RETURNS public.friend_posts
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts;
BEGIN
  SELECT * INTO p FROM public.friend_posts x WHERE x.id = p_post_id AND x.title IS NOT NULL FOR UPDATE;
  IF auth.uid() IS NULL OR p.id IS NULL OR (CASE WHEN p_maker_only THEN p.user_id = auth.uid() ELSE public.in_memory(p.id, p.user_id, auth.uid()) END) IS NOT TRUE THEN
    RAISE EXCEPTION 'That memory is no longer there' USING ERRCODE = 'P0002';
  END IF;
  RETURN p;
END $$;
REVOKE ALL ON FUNCTION public.open_memory(uuid, boolean) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.add_memory_photos(p_post_id uuid, p_photos text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts := public.open_memory(p_post_id, false); v_name text;
BEGIN
  IF COALESCE(cardinality(p_photos), 0) = 0 THEN RETURN; END IF;
  IF (SELECT count(*) FROM public.memory_photos ph WHERE ph.post_id = p.id) + cardinality(p_photos) > 50 THEN
    RAISE EXCEPTION 'A memory holds up to 50 photos and videos.' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM public.memory_photos ph WHERE ph.post_id = p.id AND ph.user_id = auth.uid() AND ph.photo NOT LIKE '%.jpg')
     + (SELECT count(*) FROM unnest(p_photos) x WHERE x NOT LIKE '%.jpg') > 5 THEN
    RAISE EXCEPTION 'You can add up to 5 videos to a memory.' USING ERRCODE = 'P0001';
  END IF;
  IF (SELECT count(*) FROM public.memory_photos ph WHERE ph.user_id = auth.uid() AND ph.created_at > now() - interval '1 day') + cardinality(p_photos) > 150 THEN
    RAISE EXCEPTION 'You have added a lot of photos today. Try again tomorrow.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.memory_photos (post_id, user_id, photo) SELECT p.id, auth.uid(), x FROM unnest(p_photos) WITH ORDINALITY u(x, n) ORDER BY n;
  SELECT u.display_name INTO v_name FROM public.profiles u WHERE u.id = auth.uid();
  -- Everyone else in it, once a day for each person adding.
  INSERT INTO public.notifications (user_id, type, title, body, data)
  SELECT w.id, 'memory_photos', COALESCE(v_name, 'A friend') || CASE WHEN EXISTS (SELECT 1 FROM unnest(p_photos) x WHERE x NOT LIKE '%.jpg') THEN ' added photos and videos' ELSE ' added photos' END, p.title, jsonb_build_object('type', 'memory_photos', 'post_id', p.id, 'from_user_id', auth.uid())
    FROM (SELECT p.user_id AS id UNION SELECT m.user_id FROM public.memory_members m WHERE m.post_id = p.id) w
   WHERE w.id <> auth.uid() AND public.in_memory(p.id, p.user_id, w.id)
     AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = w.id AND n.type = 'memory_photos' AND n.created_at > now() - interval '1 day'
       AND n.data->>'post_id' = p.id::text AND n.data->>'from_user_id' = auth.uid()::text);
END $$;

CREATE FUNCTION public.add_memory_place(p_post_id uuid, p_place jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts := public.open_memory(p_post_id, false);
BEGIN
  IF EXISTS (SELECT 1 FROM public.memory_places x WHERE x.post_id = p.id AND lower(btrim(x.place->>'name')) = lower(btrim(p_place->>'name'))
       AND lower(btrim(x.place->>'address')) = lower(btrim(p_place->>'address'))) THEN RETURN; END IF;
  IF (SELECT count(*) FROM public.memory_places x WHERE x.post_id = p.id) >= 12 THEN
    RAISE EXCEPTION 'A memory holds up to 12 places.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.memory_places (post_id, user_id, place) VALUES (p.id, auth.uid(), p_place);
END $$;

-- The list as it should be now: adds who is new, takes out who is missing.
CREATE FUNCTION public.set_memory_people(p_post_id uuid, p_people uuid[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts := public.open_memory(p_post_id, true); v_name text;
BEGIN
  IF cardinality(p_people) > 20 THEN RAISE EXCEPTION 'A memory holds up to 20 friends.' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_people) x WHERE NOT public.are_friends(auth.uid(), x)) THEN
    RAISE EXCEPTION 'You can only add friends.' USING ERRCODE = 'P0001';
  END IF;
  DELETE FROM public.memory_members m WHERE m.post_id = p.id AND NOT m.user_id = ANY (COALESCE(p_people, '{}'));
  SELECT u.display_name INTO v_name FROM public.profiles u WHERE u.id = auth.uid();
  WITH new AS (INSERT INTO public.memory_members (post_id, user_id) SELECT DISTINCT p.id, x FROM unnest(p_people) x ON CONFLICT DO NOTHING RETURNING user_id)
  INSERT INTO public.notifications (user_id, type, title, body, data)
  SELECT new.user_id, 'memory_added', COALESCE(v_name, 'A friend') || ' added you to a memory', p.title, jsonb_build_object('type', 'memory_added', 'post_id', p.id, 'from_user_id', auth.uid())
    FROM new WHERE NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = new.user_id AND n.type = 'memory_added' AND n.data->>'post_id' = p.id::text);
END $$;

CREATE FUNCTION public.create_memory(p_title text, p_body text, p_shared boolean, p_photos text[], p_places jsonb, p_people uuid[]) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid; v_place jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  -- name, address and type are the post's own place, for older apps: the first one, or the memory's name.
  INSERT INTO public.friend_posts (user_id, title, body, shared, needs_sharing, name, address, type)
  VALUES (auth.uid(), btrim(p_title), btrim(COALESCE(p_body, '')), COALESCE(p_shared, false), false,
    COALESCE(p_places->0->>'name', btrim(p_title)), COALESCE(p_places->0->>'address', ''), COALESCE(p_places->0->>'type', 'activity'))
  RETURNING id INTO v_id;
  PERFORM public.add_memory_photos(v_id, p_photos);
  FOR v_place IN SELECT x FROM jsonb_array_elements(COALESCE(p_places, '[]')) WITH ORDINALITY u(x, n) ORDER BY n LOOP PERFORM public.add_memory_place(v_id, v_place); END LOOP;
  PERFORM public.set_memory_people(v_id, COALESCE(p_people, '{}'));
  RETURN v_id;
END $$;

CREATE FUNCTION public.update_memory(p_post_id uuid, p_title text, p_body text, p_shared boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts := public.open_memory(p_post_id, true);
BEGIN
  UPDATE public.friend_posts x SET title = btrim(p_title), body = btrim(COALESCE(p_body, '')), shared = COALESCE(p_shared, false) WHERE x.id = p.id;
END $$;

CREATE FUNCTION public.remove_memory_item(p_item_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.memory_photos x USING public.friend_posts p WHERE x.id = p_item_id AND p.id = x.post_id AND auth.uid() IN (x.user_id, p.user_id);
  IF FOUND THEN RETURN; END IF;
  DELETE FROM public.memory_places x USING public.friend_posts p WHERE x.id = p_item_id AND p.id = x.post_id AND auth.uid() IN (x.user_id, p.user_id);
  IF NOT FOUND THEN RAISE EXCEPTION 'That is no longer there' USING ERRCODE = 'P0002'; END IF;
END $$;

-- Takes my photos with me. Returns their names, so the app can delete the files.
CREATE FUNCTION public.leave_memory(p_post_id uuid) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_photos text[];
BEGIN
  DELETE FROM public.memory_members m WHERE m.post_id = p_post_id AND m.user_id = auth.uid();
  IF NOT FOUND THEN RETURN '{}'; END IF;
  WITH gone AS (DELETE FROM public.memory_photos x WHERE x.post_id = p_post_id AND x.user_id = auth.uid() RETURNING x.photo)
  SELECT COALESCE(array_agg(photo), '{}') INTO v_photos FROM gone;
  RETURN v_photos;
END $$;

REVOKE ALL ON FUNCTION public.add_memory_photos(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_memory_photos(uuid, text[]) TO authenticated;
REVOKE ALL ON FUNCTION public.add_memory_place(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_memory_place(uuid, jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.set_memory_people(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_memory_people(uuid, uuid[]) TO authenticated;
REVOKE ALL ON FUNCTION public.create_memory(text, text, boolean, text[], jsonb, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_memory(text, text, boolean, text[], jsonb, uuid[]) TO authenticated;
REVOKE ALL ON FUNCTION public.update_memory(uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_memory(uuid, text, text, boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.remove_memory_item(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remove_memory_item(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.leave_memory(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.leave_memory(uuid) TO authenticated;

-- A report keeps everything the memory showed.
CREATE OR REPLACE FUNCTION public.report_friend_post(p_post_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.friend_post_reports (post_id, reporter_id, author_id, body, name, photos)
  SELECT p.id, auth.uid(), p.user_id,
         concat_ws(E'\n', NULLIF(p.body, ''), (SELECT string_agg((s->>'name') || COALESCE(': ' || (s->>'note'), ''), E'\n') FROM (SELECT x.place AS s FROM public.memory_places x WHERE x.post_id = p.id ORDER BY x.nr) places)),
         COALESCE(p.title, p.name),
         p.photos || ARRAY(SELECT ph.photo FROM public.memory_photos ph WHERE ph.post_id = p.id AND public.in_memory(p.id, p.user_id, ph.user_id) ORDER BY ph.nr)
    FROM public.friend_posts p
   WHERE p.id = p_post_id AND p.user_id <> auth.uid() AND public.can_see_friend_post(p.id)
  ON CONFLICT (post_id, reporter_id) DO NOTHING;
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE r.post_id = p_post_id AND r.reporter_id = auth.uid()) THEN
    RAISE EXCEPTION 'That post is no longer there' USING ERRCODE = 'P0002';
  END IF;
END $$;

-- Both lists come from here. Not callable from the app.
DROP FUNCTION public.discover_feed(timestamptz, uuid, integer);
CREATE FUNCTION public.discover_rows(p_mine boolean, p_before timestamptz, p_before_item uuid, p_limit integer)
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
REVOKE ALL ON FUNCTION public.discover_rows(boolean, timestamptz, uuid, integer) FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.discover_feed(
  p_before timestamptz DEFAULT NULL, p_before_item uuid DEFAULT NULL, p_limit integer DEFAULT 30)
RETURNS TABLE (
  item_id uuid, user_id uuid, display_name text, kind text, happened_at timestamptz, dated boolean,
  place_id uuid, name text, address text, type text, lat double precision, lon double precision,
  tags text[], photo_url text, rating smallint, is_mine boolean, body text, event_date date, is_own boolean,
  photos text[], like_count integer, liked boolean, comment_count integer,
  title text, stops jsonb, shared boolean, is_member boolean, people jsonb, album jsonb, can_open boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$ SELECT * FROM public.discover_rows(false, p_before, p_before_item, p_limit); $$;
REVOKE ALL ON FUNCTION public.discover_feed(timestamptz, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_feed(timestamptz, uuid, integer) TO authenticated;
CREATE FUNCTION public.my_memories(
  p_before timestamptz DEFAULT NULL, p_before_item uuid DEFAULT NULL, p_limit integer DEFAULT 30)
RETURNS TABLE (
  item_id uuid, user_id uuid, display_name text, kind text, happened_at timestamptz, dated boolean,
  place_id uuid, name text, address text, type text, lat double precision, lon double precision,
  tags text[], photo_url text, rating smallint, is_mine boolean, body text, event_date date, is_own boolean,
  photos text[], like_count integer, liked boolean, comment_count integer,
  title text, stops jsonb, shared boolean, is_member boolean, people jsonb, album jsonb, can_open boolean
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$ SELECT * FROM public.discover_rows(true, p_before, p_before_item, p_limit); $$;
REVOKE ALL ON FUNCTION public.my_memories(timestamptz, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_memories(timestamptz, uuid, integer) TO authenticated;
