/*
# Discover: friends' posts, saves, visits and new events in one list (ROB-45)

Founder-approved 17 Dec 2026: friends only, newest first.

## friend_posts
A few words about a place (up to 500 characters), with an optional rating. The place is a copy of its
name and address, so the post stays the same when the saved venue is edited or deleted.
RLS: a person reads, adds and deletes only their own. Friends read them through discover_feed.
At most 30 in a day, by a trigger.

## friend_post_reports
"Report" on a friend's post. The post disappears for the person who reported it, and the admin sees it
(with a copy of the words, in case it is deleted). Written only by report_friend_post().
RLS: admins read. Nobody else, the reported person included.

## plans.show_to_friends
Whether friends see in Discover that this event was made: its name and day only, never the place, the
guests or a link. False for every event made before today and by older apps. Private events never show.
Only the host can change it (guard_cohost_plan_update).

## discover_feed(...)
Like friends_activity (kept for older apps), plus posts and events, plus my own posts. Accepted friends
who share their activity only. SECURITY DEFINER because nobody can read another person's rows. It never
returns notes, links, collections, free-typed tags, saved venue ids or event ids.

Rollback: supabase/rollback/20261220120000_discover_feed.rollback.sql
*/

CREATE TABLE public.friend_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 500),
  rating smallint CHECK (rating BETWEEN 1 AND 5),
  venue_id uuid REFERENCES public.venues(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 200),
  address text NOT NULL CHECK (char_length(address) <= 500),
  type text NOT NULL CHECK (char_length(type) <= 40),
  lat double precision, lon double precision,
  tags text[] NOT NULL DEFAULT '{}' CHECK (cardinality(tags) <= 60),
  photo_url text CHECK (photo_url ~ '^https://lh[0-9]\.googleusercontent\.com/'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX friend_posts_user_created ON public.friend_posts (user_id, created_at DESC);
CREATE INDEX friend_posts_venue ON public.friend_posts (venue_id);
ALTER TABLE public.friend_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY select_own_friend_posts ON public.friend_posts FOR SELECT
  TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY insert_own_friend_posts ON public.friend_posts FOR INSERT
  TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);
CREATE POLICY delete_own_friend_posts ON public.friend_posts FOR DELETE
  TO authenticated USING ((SELECT auth.uid()) = user_id);
REVOKE ALL ON public.friend_posts FROM PUBLIC, anon, authenticated;
-- No id or created_at: a post can't be dated in the future to stay on top.
GRANT SELECT, DELETE ON public.friend_posts TO authenticated;
GRANT INSERT (body, rating, venue_id, name, address, type, lat, lon, tags, photo_url) ON public.friend_posts TO authenticated;

CREATE FUNCTION public.limit_friend_posts() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF (SELECT count(*) FROM public.friend_posts p WHERE p.user_id = NEW.user_id AND p.created_at > now() - interval '1 day') >= 30 THEN
    RAISE EXCEPTION 'You have posted a lot today. Try again tomorrow.' USING ERRCODE = 'P0001';
  END IF;
  -- The server's clock, whatever the app sent.
  NEW.created_at := now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.limit_friend_posts() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER friend_posts_limit BEFORE INSERT ON public.friend_posts
  FOR EACH ROW EXECUTE FUNCTION public.limit_friend_posts();

CREATE TABLE public.friend_post_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  UNIQUE (post_id, reporter_id)
);
CREATE INDEX friend_post_reports_reporter ON public.friend_post_reports (reporter_id);
CREATE INDEX friend_post_reports_author ON public.friend_post_reports (author_id);
ALTER TABLE public.friend_post_reports ENABLE ROW LEVEL SECURITY;
CREATE POLICY admin_reads_friend_post_reports ON public.friend_post_reports FOR SELECT
  TO authenticated USING ((SELECT public.is_admin()));
REVOKE ALL ON public.friend_post_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.friend_post_reports TO authenticated;

-- SECURITY DEFINER: reads the friend's post and writes the report, after checking they are friends.
CREATE FUNCTION public.report_friend_post(p_post_id uuid) RETURNS void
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
REVOKE ALL ON FUNCTION public.report_friend_post(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_friend_post(uuid) TO authenticated;

-- SECURITY DEFINER: an admin deletes someone else's post, or marks the reports as looked at.
CREATE FUNCTION public.admin_resolve_post_report(p_post_id uuid, p_remove boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  -- Only a post somebody reported: this is not a way to delete any post.
  IF p_remove THEN
    DELETE FROM public.friend_posts p WHERE p.id = p_post_id
      AND EXISTS (SELECT 1 FROM public.friend_post_reports r WHERE r.post_id = p.id);
  END IF;
  UPDATE public.friend_post_reports SET resolved_at = now() WHERE post_id = p_post_id AND resolved_at IS NULL;
END $$;
REVOKE ALL ON FUNCTION public.admin_resolve_post_report(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_resolve_post_report(uuid, boolean) TO authenticated;

ALTER TABLE public.plans ADD COLUMN show_to_friends boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.guard_cohost_plan_update()
RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF public.app_is_owner(OLD.owner_id, OLD.user_id) THEN
    RETURN NEW;
  END IF;
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.canceled IS DISTINCT FROM OLD.canceled
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.host_name IS DISTINCT FROM OLD.host_name
     OR NEW.share_link IS DISTINCT FROM OLD.share_link
     OR NEW.trip_id IS DISTINCT FROM OLD.trip_id
     OR NEW.day_number IS DISTINCT FROM OLD.day_number
     OR NEW.guests_can_invite IS DISTINCT FROM OLD.guests_can_invite
     OR NEW.show_to_friends IS DISTINCT FROM OLD.show_to_friends THEN
    RAISE EXCEPTION 'Only the host can change this' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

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
