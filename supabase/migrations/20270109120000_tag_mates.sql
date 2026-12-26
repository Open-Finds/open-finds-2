/*
# Tag mates on album photos (founder, 26 Dec 2026)

"Space for comments on each photo, tags on friends, venue tags."

- photo_people: who is in a photo. RLS on, no policies, no grants: only the functions below use it.
- album_people(album): who is tagged on each photo, for anyone who can see the album. Someone who left or was taken out
  is not in it, like their photos.
- tag_photo_mate(photo, person, on): anyone in the album, and only people who are in it. Anyone can take a tag off.
- photos_of_me(): the photos I am tagged in, in the shape of album_photos, which also checks what I may see.
- album_highlights(): for the cards on the Albums page, each of my albums' newest comment and best shops: my own ranking,
  or its maker's until I have one.
- leave_memory takes my tags out with my photos.

SECURITY DEFINER because the tables are closed; each checks who is asking. Nothing that was there is changed or lost.

Rollback: supabase/rollback/20270109120000_tag_mates.rollback.sql
*/

CREATE TABLE public.photo_people (
  photo_id uuid NOT NULL REFERENCES public.memory_photos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (photo_id, user_id)
);
CREATE INDEX photo_people_user ON public.photo_people (user_id);
ALTER TABLE public.photo_people ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.photo_people FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.album_people(p_post_id uuid) RETURNS TABLE (photo_id uuid, people uuid[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT t.photo_id, array_agg(t.user_id ORDER BY t.created_at, t.user_id)
    FROM public.friend_posts p
    JOIN public.memory_photos ph ON ph.post_id = p.id AND public.in_memory(p.id, p.user_id, ph.user_id)
    JOIN public.photo_people t ON t.photo_id = ph.id AND public.in_memory(p.id, p.user_id, t.user_id)
   WHERE p.id = p_post_id AND p.title IS NOT NULL AND public.can_see_friend_post(p.id)
   GROUP BY t.photo_id;
$$;

CREATE FUNCTION public.tag_photo_mate(p_photo_id uuid, p_user_id uuid, p_on boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts;
BEGIN
  -- The same words whether it is gone or was never theirs to change.
  SELECT x.* INTO p FROM public.memory_photos ph JOIN public.friend_posts x ON x.id = ph.post_id AND x.title IS NOT NULL
   WHERE ph.id = p_photo_id AND public.in_memory(x.id, x.user_id, auth.uid()) AND public.in_memory(x.id, x.user_id, ph.user_id);
  IF p.id IS NULL THEN RAISE EXCEPTION 'That photo is no longer there' USING ERRCODE = 'P0002'; END IF;
  IF p_on IS NOT TRUE THEN
    DELETE FROM public.photo_people t WHERE t.photo_id = p_photo_id AND t.user_id = p_user_id;
    RETURN;
  END IF;
  IF p_user_id IS NULL OR public.in_memory(p.id, p.user_id, p_user_id) IS NOT TRUE THEN RAISE EXCEPTION 'You can only tag people in this album.' USING ERRCODE = 'P0001'; END IF;
  INSERT INTO public.photo_people (photo_id, user_id) VALUES (p_photo_id, p_user_id) ON CONFLICT DO NOTHING;
END $$;

CREATE FUNCTION public.photos_of_me() RETURNS TABLE (id uuid, post_id uuid, title text, photo text, user_id uuid, by_name text, is_own boolean, taken_at timestamptz, added_at timestamptz,
  place_id uuid, place_name text, place_address text, likes integer, liked boolean, comments integer,
  said_by text, said text, can_remove boolean, shared boolean, maker text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT a.*
    FROM (SELECT DISTINCT p.id FROM public.photo_people t JOIN public.memory_photos ph ON ph.id = t.photo_id JOIN public.friend_posts p ON p.id = ph.post_id
           WHERE t.user_id = auth.uid() AND public.in_memory(p.id, p.user_id, auth.uid())) mine
   CROSS JOIN LATERAL public.album_photos(mine.id, 0, 200) a
   WHERE EXISTS (SELECT 1 FROM public.photo_people t WHERE t.photo_id = a.id AND t.user_id = auth.uid())
   ORDER BY COALESCE(a.taken_at, a.added_at) DESC, a.id LIMIT 200;
$$;

CREATE FUNCTION public.album_highlights() RETURNS TABLE (post_id uuid, said_by text, said text, tiers boolean, best jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id, said.who, said.body, p.rank_tiers,
         CASE WHEN p.ranked THEN (
           WITH every AS (
             SELECT x.user_id = auth.uid() AS mine, x.* FROM (
               SELECT p.user_id, pl.id AS place_id, pl.tier, pl.rank, pl.nr FROM public.memory_places pl WHERE pl.post_id = p.id AND pl.tier IS NOT NULL
               UNION ALL
               SELECT r.user_id, r.place_id, r.tier, r.rank, pl.nr FROM public.album_ranks r JOIN public.memory_places pl ON pl.id = r.place_id
                WHERE r.post_id = p.id AND r.user_id = auth.uid() AND r.user_id <> p.user_id) x),
           top AS (SELECT e.* FROM every e WHERE e.mine OR NOT EXISTS (SELECT 1 FROM every m WHERE m.mine)
                    ORDER BY array_position(ARRAY['S', 'A', 'B', 'C', 'D'], e.tier), e.rank, e.nr LIMIT 3)
           SELECT jsonb_agg(jsonb_build_object('name', pl.place->>'name', 'tier', t.tier, 'photo_url', pl.place->>'photo_url', 'photo',
                    (SELECT ph.photo FROM public.memory_photos ph WHERE ph.place_id = pl.id AND public.in_memory(p.id, p.user_id, ph.user_id) ORDER BY ph.photo NOT LIKE '%.jpg', ph.nr LIMIT 1))
                    ORDER BY array_position(ARRAY['S', 'A', 'B', 'C', 'D'], t.tier), t.rank, t.nr)
             FROM top t JOIN public.memory_places pl ON pl.id = t.place_id) END
    FROM public.friend_posts p
    LEFT JOIN LATERAL (
      -- The same people whose comments show: the maker and their friends of today.
      SELECT CASE WHEN c.user_id = auth.uid() THEN 'You' ELSE COALESCE(w.display_name::text, 'A friend') END AS who, c.body
        FROM public.friend_post_comments c LEFT JOIN public.profiles w ON w.id = c.user_id LEFT JOIN public.memory_photos ph ON ph.id = c.photo_id
       WHERE c.post_id = p.id AND (c.user_id = p.user_id OR public.are_friends(p.user_id, c.user_id)) AND (c.photo_id IS NULL OR public.in_memory(p.id, p.user_id, ph.user_id))
         AND NOT EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = c.id AND r.reporter_id = auth.uid())
       ORDER BY c.created_at DESC, c.id DESC LIMIT 1) said ON true
   WHERE p.title IS NOT NULL AND (p.user_id = auth.uid() OR p.id IN (SELECT m.post_id FROM public.memory_members m WHERE m.user_id = auth.uid()))
     AND public.in_memory(p.id, p.user_id, auth.uid())
   ORDER BY p.created_at DESC LIMIT 200;
$$;

CREATE OR REPLACE FUNCTION public.leave_memory(p_post_id uuid) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_photos text[];
BEGIN
  DELETE FROM public.memory_members m WHERE m.post_id = p_post_id AND m.user_id = auth.uid();
  IF NOT FOUND THEN RETURN '{}'; END IF;
  DELETE FROM public.album_ranks a WHERE a.post_id = p_post_id AND a.user_id = auth.uid();
  DELETE FROM public.photo_people t USING public.memory_photos ph WHERE ph.id = t.photo_id AND ph.post_id = p_post_id AND t.user_id = auth.uid();
  WITH gone AS (DELETE FROM public.memory_photos x WHERE x.post_id = p_post_id AND x.user_id = auth.uid() RETURNING x.photo)
  SELECT COALESCE(array_agg(photo), '{}') INTO v_photos FROM gone;
  RETURN v_photos;
END $$;

REVOKE ALL ON FUNCTION public.album_people(uuid), public.tag_photo_mate(uuid, uuid, boolean), public.photos_of_me(), public.album_highlights() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.album_people(uuid), public.tag_photo_mate(uuid, uuid, boolean), public.photos_of_me(), public.album_highlights() TO authenticated;
