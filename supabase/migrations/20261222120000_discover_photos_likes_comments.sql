/*
# Discover: photos, likes and comments on friends' posts; posts no longer depend on the sharing switch

Founder, 17 Dec 2026.

## friend_posts
- photos: up to 4 file names in the private bucket post-photos, always in the author's own folder.
- needs_sharing: true for posts written before today and by older apps, which told people with sharing off that
  nobody would see them: those still follow the switch. The new app sends false: friends always see the post.

## friend_post_likes, friend_post_comments
Accepted friends of the author (and the author) like and comment. RLS: a person reads, adds and removes only their
own likes; a comment is removed by whoever wrote it or by the post's author. Comments are read through
post_comments(), which leaves out people the author is no longer friends with. At most 100 comments in a day.
The author gets a notification in the bell: every comment, and the first like from each person.

## friend_comment_reports
Like friend_post_reports: written only by report_friend_comment(), read by admins.

## Storage: post-photos (private)
People add and remove files in their own folder. A photo is readable by its owner, by whoever can see its post, and
by an admin once the post is reported.

## discover_feed(...)
Same arguments; four more columns (photos, like_count, liked, comment_count), which older apps ignore.
Saves, visits and events still follow the sharing switch.

Rollback: supabase/rollback/20261222120000_discover_photos_likes_comments.rollback.sql
*/

ALTER TABLE public.friend_posts
  ADD COLUMN needs_sharing boolean NOT NULL DEFAULT true,
  ADD COLUMN photos text[] NOT NULL DEFAULT '{}',
  ADD CONSTRAINT friend_posts_photos CHECK (
    cardinality(photos) <= 4 AND array_position(photos, NULL) IS NULL
    AND (cardinality(photos) = 0 OR array_to_string(photos, ',') ~ ('^' || user_id::text || '/[0-9a-f-]{36}\.jpg(,' || user_id::text || '/[0-9a-f-]{36}\.jpg)*$')));
GRANT INSERT (needs_sharing, photos) ON public.friend_posts TO authenticated;
CREATE INDEX friend_posts_photos_idx ON public.friend_posts USING gin (photos);
ALTER TABLE public.friend_post_reports ADD COLUMN photos text[] NOT NULL DEFAULT '{}';

-- Only for the functions below: not callable from the app.
CREATE FUNCTION public.are_friends(a uuid, b uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.friendships f WHERE f.status = 'accepted'
    AND ((f.requester_id = a AND f.addressee_id = b) OR (f.requester_id = b AND f.addressee_id = a)));
$$;
REVOKE ALL ON FUNCTION public.are_friends(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- SECURITY DEFINER: answers only for the person asking, because friends' posts are not readable from the table.
CREATE FUNCTION public.can_see_friend_post(p_post_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.friend_posts p
    WHERE p.id = p_post_id AND (p.user_id = auth.uid() OR (
      public.are_friends(p.user_id, auth.uid())
      AND (NOT p.needs_sharing OR EXISTS (SELECT 1 FROM public.activity_sharing a WHERE a.user_id = p.user_id AND a.sharing))
      AND NOT EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE r.post_id = p.id AND r.reporter_id = auth.uid()))));
$$;
REVOKE ALL ON FUNCTION public.can_see_friend_post(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_see_friend_post(uuid) TO authenticated;

-- Likes
CREATE TABLE public.friend_post_likes (
  post_id uuid NOT NULL REFERENCES public.friend_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX friend_post_likes_user ON public.friend_post_likes (user_id);
ALTER TABLE public.friend_post_likes ENABLE ROW LEVEL SECURITY;
CREATE POLICY select_own_friend_post_likes ON public.friend_post_likes FOR SELECT
  TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY insert_own_friend_post_likes ON public.friend_post_likes FOR INSERT
  TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id AND public.can_see_friend_post(post_id));
CREATE POLICY delete_own_friend_post_likes ON public.friend_post_likes FOR DELETE
  TO authenticated USING ((SELECT auth.uid()) = user_id);
REVOKE ALL ON public.friend_post_likes FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.friend_post_likes TO authenticated;
GRANT INSERT (post_id) ON public.friend_post_likes TO authenticated;

-- Comments
CREATE TABLE public.friend_post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.friend_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 300 AND char_length(body) <= 300),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX friend_post_comments_post ON public.friend_post_comments (post_id, created_at);
CREATE INDEX friend_post_comments_user ON public.friend_post_comments (user_id, created_at);
ALTER TABLE public.friend_post_comments ENABLE ROW LEVEL SECURITY;
-- friend_posts shows a person only their own posts, so the second half means "on my post".
CREATE POLICY select_friend_post_comments ON public.friend_post_comments FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id OR EXISTS (SELECT 1 FROM public.friend_posts p WHERE p.id = post_id AND p.user_id = (SELECT auth.uid())));
CREATE POLICY insert_own_friend_post_comments ON public.friend_post_comments FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id AND public.can_see_friend_post(post_id));
CREATE POLICY delete_friend_post_comments ON public.friend_post_comments FOR DELETE TO authenticated
  USING ((SELECT auth.uid()) = user_id OR EXISTS (SELECT 1 FROM public.friend_posts p WHERE p.id = post_id AND p.user_id = (SELECT auth.uid())));
REVOKE ALL ON public.friend_post_comments FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.friend_post_comments TO authenticated;
GRANT INSERT (post_id, body) ON public.friend_post_comments TO authenticated;

CREATE FUNCTION public.limit_friend_post_comments() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF (SELECT count(*) FROM public.friend_post_comments c WHERE c.user_id = NEW.user_id AND c.created_at > now() - interval '1 day') >= 100 THEN
    RAISE EXCEPTION 'You have commented a lot today. Try again tomorrow.' USING ERRCODE = 'P0001';
  END IF;
  NEW.created_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.limit_friend_post_comments() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER friend_post_comments_limit BEFORE INSERT ON public.friend_post_comments
  FOR EACH ROW EXECUTE FUNCTION public.limit_friend_post_comments();

-- SECURITY DEFINER: writes the bell notification for the post's author, whose rows nobody else can write.
CREATE FUNCTION public.notify_friend_post() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_type text := TG_ARGV[0];
  v_author uuid;
  v_place text;
  v_name text;
BEGIN
  SELECT p.user_id, p.name INTO v_author, v_place FROM public.friend_posts p WHERE p.id = NEW.post_id;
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
REVOKE ALL ON FUNCTION public.notify_friend_post() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER friend_post_likes_notify AFTER INSERT ON public.friend_post_likes
  FOR EACH ROW EXECUTE FUNCTION public.notify_friend_post('post_like');
CREATE TRIGGER friend_post_comments_notify AFTER INSERT ON public.friend_post_comments
  FOR EACH ROW EXECUTE FUNCTION public.notify_friend_post('post_comment');

-- Reported comments
CREATE TABLE public.friend_comment_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id uuid NOT NULL,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  UNIQUE (comment_id, reporter_id)
);
CREATE INDEX friend_comment_reports_reporter ON public.friend_comment_reports (reporter_id);
CREATE INDEX friend_comment_reports_author ON public.friend_comment_reports (author_id);
ALTER TABLE public.friend_comment_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_reads_friend_comment_reports ON public.friend_comment_reports FOR SELECT
  TO authenticated USING ((SELECT public.is_admin()));
REVOKE ALL ON public.friend_comment_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.friend_comment_reports TO authenticated;

-- SECURITY DEFINER: the comments on a post I can see, with names. Newest 200, oldest first.
CREATE FUNCTION public.post_comments(p_post_id uuid)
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
REVOKE ALL ON FUNCTION public.post_comments(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_comments(uuid) TO authenticated;

-- SECURITY DEFINER: reads someone else's comment and writes the report, after checking they can see it.
CREATE FUNCTION public.report_friend_comment(p_comment_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.friend_comment_reports (comment_id, reporter_id, author_id, body)
  SELECT c.id, auth.uid(), c.user_id, c.body FROM public.friend_post_comments c
   WHERE c.id = p_comment_id AND c.user_id <> auth.uid() AND public.can_see_friend_post(c.post_id)
  ON CONFLICT (comment_id, reporter_id) DO NOTHING;
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = p_comment_id AND r.reporter_id = auth.uid()) THEN
    RAISE EXCEPTION 'That comment is no longer there' USING ERRCODE = 'P0002';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.report_friend_comment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_friend_comment(uuid) TO authenticated;

-- SECURITY DEFINER: an admin deletes a reported comment, or marks the reports as looked at.
CREATE FUNCTION public.admin_resolve_comment_report(p_comment_id uuid, p_remove boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF p_remove THEN
    DELETE FROM public.friend_post_comments c WHERE c.id = p_comment_id
      AND EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = c.id);
  END IF;
  UPDATE public.friend_comment_reports SET resolved_at = now() WHERE comment_id = p_comment_id AND resolved_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.admin_resolve_comment_report(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_comment_report(uuid, boolean) TO authenticated;

-- Reporting a post: any post they can see, with its photos.
CREATE OR REPLACE FUNCTION public.report_friend_post(p_post_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.friend_post_reports (post_id, reporter_id, author_id, body, name, photos)
  SELECT p.id, auth.uid(), p.user_id, p.body, p.name, p.photos
    FROM public.friend_posts p
   WHERE p.id = p_post_id AND p.user_id <> auth.uid() AND public.can_see_friend_post(p.id)
  ON CONFLICT (post_id, reporter_id) DO NOTHING;
  IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE r.post_id = p_post_id AND r.reporter_id = auth.uid()) THEN
    RAISE EXCEPTION 'That post is no longer there' USING ERRCODE = 'P0002';
  END IF;
END $$;

-- Photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('post-photos', 'post-photos', false, 2097152, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 2097152, allowed_mime_types = ARRAY['image/jpeg'];

-- SECURITY DEFINER: friends' posts and reports are not readable from their tables.
CREATE FUNCTION public.can_see_post_photo(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.friend_posts p WHERE p.photos @> ARRAY[p_name] AND public.can_see_friend_post(p.id))
      OR (public.is_admin() IS TRUE AND EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE p_name = ANY (r.photos)));
$$;
REVOKE ALL ON FUNCTION public.can_see_post_photo(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_see_post_photo(text) TO authenticated;

DROP POLICY IF EXISTS post_photos_insert ON storage.objects;
CREATE POLICY post_photos_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'post-photos' AND split_part(name, '/', 1) = (SELECT auth.uid())::text);
DROP POLICY IF EXISTS post_photos_delete ON storage.objects;
CREATE POLICY post_photos_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'post-photos' AND split_part(name, '/', 1) = (SELECT auth.uid())::text);
DROP POLICY IF EXISTS post_photos_select ON storage.objects;
CREATE POLICY post_photos_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'post-photos' AND (split_part(name, '/', 1) = (SELECT auth.uid())::text OR public.can_see_post_photo(name)));

-- New columns need a new function.
DROP FUNCTION public.discover_feed(timestamptz, uuid, integer);
CREATE FUNCTION public.discover_feed(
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
    SELECT md5('plan:' || e.id::text)::uuid, friend.id, friend.display_name, 'event', e.created_at, true, NULL, e.title::text, '', 'event',
           NULL, NULL, '{}', NULL, NULL, NULL, e.date::date, false, '{}'
      FROM friend
      JOIN public.plans e ON e.owner_id = friend.id
     WHERE friend.sharing AND e.show_to_friends AND e.guests_can_invite AND NOT e.canceled AND e.status = 'active'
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
REVOKE ALL ON FUNCTION public.discover_feed(timestamptz, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_feed(timestamptz, uuid, integer) TO authenticated;
