/*
# Shared albums page (founder, 25 Dec 2026)

Hearts on single photos, when and where each photo was taken, and which plan an album is from.

## Columns
- memory_photos.taken_at: when the photo was taken, sent by the phone. Empty: when it was added stands in.
- memory_photos.place_id: which of the album's places it is from. Empties itself when the place is removed.
- friend_posts.plan_id: the plan an album was made from. Not a foreign key: it only ever answers "is there an album yet",
  and a key would tell a caller whether a guessed plan exists.

## Table
- memory_photo_likes: one heart per person and photo. RLS on, no policies, no grants: only the functions below use it.

## Functions (SECURITY DEFINER because the tables are closed; each checks who is asking itself)
- album_photos(post, skip, limit): one album's photos for whoever can see it; without a post, the ones I added.
- album_facts(): the day and plan of each album I made or am in.
- describe_album_photos(files, taken, place): for photos I just added.
- move_album_photo(photo, place): whoever added it, or the album's maker.
- set_photo_liked(photo, liked): whoever can see it.
- set_album_plan(post, plan): the album's maker.
- plans_without_album(today): plans I host, co-host or said yes to, over within the last week, with no album I can see.

Rollback: supabase/rollback/20270103120000_album_photos.rollback.sql
*/

ALTER TABLE public.memory_photos
  ADD COLUMN taken_at timestamptz,
  ADD COLUMN place_id uuid REFERENCES public.memory_places(id) ON DELETE SET NULL;
CREATE INDEX memory_photos_place ON public.memory_photos (place_id) WHERE place_id IS NOT NULL;
ALTER TABLE public.friend_posts ADD COLUMN plan_id uuid;
CREATE INDEX friend_posts_plan ON public.friend_posts (plan_id) WHERE plan_id IS NOT NULL;

CREATE TABLE public.memory_photo_likes (
  photo_id uuid NOT NULL REFERENCES public.memory_photos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (photo_id, user_id)
);
CREATE INDEX memory_photo_likes_user ON public.memory_photo_likes (user_id);
ALTER TABLE public.memory_photo_likes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.memory_photo_likes FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.album_photos(p_post_id uuid DEFAULT NULL, p_skip integer DEFAULT 0, p_limit integer DEFAULT 200)
RETURNS TABLE (id uuid, post_id uuid, title text, photo text, user_id uuid, by_name text, is_own boolean, taken_at timestamptz, added_at timestamptz,
  place_id uuid, place_name text, place_address text, likes integer, liked boolean, comments integer,
  said_by text, said text, can_remove boolean, shared boolean, maker text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT ph.id, p.id, p.title, ph.photo, ph.user_id, COALESCE(u.display_name::text, 'A friend'), ph.user_id = auth.uid(),
         ph.taken_at, ph.created_at, pl.id, pl.place->>'name', pl.place->>'address',
         -- The same people whose comments show: the maker and their friends of today.
         (SELECT count(*)::integer FROM public.memory_photo_likes l WHERE l.photo_id = ph.id AND (l.user_id = p.user_id OR public.are_friends(p.user_id, l.user_id))),
         EXISTS (SELECT 1 FROM public.memory_photo_likes l WHERE l.photo_id = ph.id AND l.user_id = auth.uid()),
         (SELECT count(*)::integer FROM public.friend_post_comments c WHERE c.photo_id = ph.id AND (c.user_id = p.user_id OR public.are_friends(p.user_id, c.user_id))
            AND NOT EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = c.id AND r.reporter_id = auth.uid())),
         said.who, said.body, auth.uid() IN (ph.user_id, p.user_id), p.shared, COALESCE(m.display_name::text, 'A friend')
    FROM public.memory_photos ph
    JOIN public.friend_posts p ON p.id = ph.post_id AND p.title IS NOT NULL
    LEFT JOIN public.profiles u ON u.id = ph.user_id
    LEFT JOIN public.profiles m ON m.id = p.user_id
    LEFT JOIN public.memory_places pl ON pl.id = ph.place_id
    LEFT JOIN LATERAL (
      SELECT CASE WHEN c.user_id = auth.uid() THEN 'You' ELSE COALESCE(w.display_name::text, 'A friend') END AS who, c.body
        FROM public.friend_post_comments c LEFT JOIN public.profiles w ON w.id = c.user_id
       WHERE c.photo_id = ph.id AND (c.user_id = p.user_id OR public.are_friends(p.user_id, c.user_id))
         AND NOT EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = c.id AND r.reporter_id = auth.uid())
       ORDER BY c.created_at DESC, c.id DESC LIMIT 1) said ON true
   WHERE CASE WHEN p_post_id IS NULL THEN ph.user_id = auth.uid() ELSE ph.post_id = p_post_id END
     AND public.in_memory(p.id, p.user_id, ph.user_id) AND public.can_see_friend_post(p.id)
   ORDER BY CASE WHEN p_post_id IS NULL THEN COALESCE(ph.taken_at, ph.created_at) END DESC, CASE WHEN p_post_id IS NULL THEN ph.nr END DESC, ph.nr
  OFFSET greatest(COALESCE(p_skip, 0), 0) LIMIT least(greatest(COALESCE(p_limit, 200), 1), 200);
$$;

CREATE FUNCTION public.album_facts() RETURNS TABLE (post_id uuid, day timestamptz, plan_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id,
         -- The middle photo's day: one old photo added later doesn't move the album.
         COALESCE((SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY ph.taken_at) FROM public.memory_photos ph WHERE ph.post_id = p.id AND ph.taken_at IS NOT NULL), p.created_at),
         p.plan_id
    FROM public.friend_posts p
   WHERE p.title IS NOT NULL AND (p.user_id = auth.uid() OR p.id IN (SELECT m.post_id FROM public.memory_members m WHERE m.user_id = auth.uid()))
     AND public.in_memory(p.id, p.user_id, auth.uid())
   ORDER BY p.created_at DESC LIMIT 500;
$$;

CREATE FUNCTION public.describe_album_photos(p_files text[], p_taken timestamptz[], p_place_id uuid DEFAULT NULL) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.memory_photos ph
     SET taken_at = CASE WHEN x.taken BETWEEN '1990-01-01' AND now() + interval '1 day' THEN x.taken END,
         place_id = (SELECT pl.id FROM public.memory_places pl WHERE pl.id = p_place_id AND pl.post_id = ph.post_id)
    FROM unnest(p_files, p_taken) AS x(file, taken)
   WHERE ph.photo = x.file AND ph.user_id = auth.uid();
$$;

CREATE FUNCTION public.move_album_photo(p_photo_id uuid, p_place_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.memory_photos ph SET place_id = p_place_id
    FROM public.friend_posts p
   WHERE ph.id = p_photo_id AND p.id = ph.post_id AND auth.uid() IN (ph.user_id, p.user_id) AND public.in_memory(p.id, p.user_id, auth.uid())
     AND (p_place_id IS NULL OR EXISTS (SELECT 1 FROM public.memory_places pl WHERE pl.id = p_place_id AND pl.post_id = p.id));
  IF NOT FOUND THEN RAISE EXCEPTION 'That photo is no longer there' USING ERRCODE = 'P0002'; END IF;
END $$;

CREATE FUNCTION public.set_photo_liked(p_photo_id uuid, p_liked boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_liked IS NOT TRUE THEN
    DELETE FROM public.memory_photo_likes l WHERE l.photo_id = p_photo_id AND l.user_id = auth.uid();
    RETURN;
  END IF;
  -- The same words whether it is gone or was never theirs to see.
  IF NOT EXISTS (SELECT 1 FROM public.memory_photos ph JOIN public.friend_posts p ON p.id = ph.post_id
       WHERE ph.id = p_photo_id AND public.in_memory(p.id, p.user_id, ph.user_id) AND public.can_see_friend_post(p.id)) THEN
    RAISE EXCEPTION 'That photo is no longer there' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.memory_photo_likes (photo_id, user_id) VALUES (p_photo_id, auth.uid()) ON CONFLICT DO NOTHING;
END $$;

CREATE FUNCTION public.set_album_plan(p_post_id uuid, p_plan_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  UPDATE public.friend_posts p SET plan_id = p_plan_id WHERE p.id = p_post_id AND p.user_id = auth.uid() AND p.title IS NOT NULL;
$$;

CREATE FUNCTION public.plans_without_album(p_today date) RETURNS TABLE (plan_id uuid, title text, day date, places jsonb, people jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH mine AS (
    SELECT e.id, e.title::text AS title, e.owner_id, GREATEST(e.date::date, COALESCE(e.end_date::date, e.date::date)) AS last_day
      FROM public.plans e
     WHERE auth.uid() IS NOT NULL AND NOT e.canceled
       AND (e.owner_id = auth.uid() OR EXISTS (SELECT 1 FROM public.plan_cohosts c WHERE c.plan_id = e.id AND c.user_id = auth.uid())
         OR EXISTS (SELECT 1 FROM public.rsvps r WHERE r.plan_id = e.id AND r.auth_uid = auth.uid() AND r.status = 'in'))
  )
  SELECT e.id, e.title, e.last_day,
         COALESCE((SELECT jsonb_agg(to_jsonb(s) - 'sort_order' - 'day' ORDER BY s.day, s.sort_order) FROM (
           SELECT x.name::text AS name, COALESCE(x.address, '')::text AS address, x.sort_order, x.day, v.venue_id, COALESCE(v.type::text, 'activity') AS type,
                  v.lat::double precision AS lat, v.lon::double precision AS lon, 
                  -- The app's own tags only: whatever the host typed stays theirs.
                  to_jsonb(ARRAY(SELECT g FROM unnest(v.tags) g WHERE g ~ '^(category|cuisine|specialty|attribute):[a-z_]+$')) AS tags,
                  COALESCE(v.photo_url, x.photo_url)::text AS photo_url,
                  -- Only my own copy is named: nobody learns what someone else has saved.
                  CASE WHEN v.user_id = auth.uid()::text THEN jsonb_build_object('id', v.id, 'visited', v.visited) END AS mine
             FROM public.stops x
             -- What kind of place it is: from my own copy, or else the host's.
             LEFT JOIN LATERAL (SELECT sv.* FROM public.saved_venues sv
                 WHERE sv.user_id IN (auth.uid()::text, e.owner_id::text) AND lower(btrim(sv.name)) = lower(btrim(x.name)) AND lower(btrim(sv.address)) = lower(btrim(x.address))
                 ORDER BY sv.user_id = auth.uid()::text DESC, sv.created_at LIMIT 1) v ON true
            WHERE x.plan_id = e.id AND btrim(COALESCE(x.name, '')) <> ''
            ORDER BY x.day, x.sort_order LIMIT 12) s), '[]'),
         -- Friends of mine who came: only friends can be added to an album.
         COALESCE((SELECT jsonb_agg(DISTINCT w.id) FROM (
             SELECT e.owner_id AS id UNION SELECT c.user_id FROM public.plan_cohosts c WHERE c.plan_id = e.id
             UNION SELECT r.auth_uid FROM public.rsvps r WHERE r.plan_id = e.id AND r.status = 'in') w
           WHERE w.id <> auth.uid() AND public.are_friends(auth.uid(), w.id)), '[]')
    FROM mine e
   WHERE e.last_day < LEAST(p_today, current_date + 1) AND e.last_day >= LEAST(p_today, current_date + 1) - 7
     AND NOT EXISTS (SELECT 1 FROM public.friend_posts p WHERE p.plan_id = e.id AND public.in_memory(p.id, p.user_id, auth.uid()))
   ORDER BY e.last_day DESC, e.id LIMIT 5;
$$;

REVOKE ALL ON FUNCTION public.album_photos(uuid, integer, integer), public.album_facts(), public.describe_album_photos(text[], timestamptz[], uuid),
  public.move_album_photo(uuid, uuid), public.set_photo_liked(uuid, boolean), public.set_album_plan(uuid, uuid), public.plans_without_album(date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.album_photos(uuid, integer, integer), public.album_facts(), public.describe_album_photos(text[], timestamptz[], uuid),
  public.move_album_photo(uuid, uuid), public.set_photo_liked(uuid, boolean), public.set_album_plan(uuid, uuid), public.plans_without_album(date) TO authenticated;
