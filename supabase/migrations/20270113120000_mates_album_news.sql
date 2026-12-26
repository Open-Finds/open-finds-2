/*
# Rankings and comments in Discover (founder, 26 Dec 2026)

"What your mates are up to: added a new album, updated their ranking and comments, visited a place."

- album_ranked: when someone last changed their own ranking of an album. Rankings had no date. Closed to everyone; only the
  functions below touch it. Rankings from before this have no date, so they are not news.
- save_album_ranks(album, list): as before, and notes the time. An empty list is no ranking, so its time goes.
- mates_album_news(): the last 30 days, newest first. A mate's ranking (their best three), and the newest comment by a mate on
  each album. Only albums I can already open (can_see_friend_post), only by my own mates, and only a ranking or comment that
  shows on the album itself: the same rules as album_rankings and post_comments. Never my own. A ranking made with its album
  is told by the album.

SECURITY DEFINER because the tables are closed to mates; it takes no user id, only auth.uid(), and writes nothing.
No data that was there changes.

Rollback: supabase/rollback/20270113120000_mates_album_news.rollback.sql
*/

CREATE TABLE public.album_ranked (
  post_id uuid NOT NULL REFERENCES public.friend_posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);
CREATE INDEX album_ranked_user ON public.album_ranked (user_id, at DESC);
ALTER TABLE public.album_ranked ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.album_ranked FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_album_ranks(p_post_id uuid, p_list jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts := public.open_memory(p_post_id, false);
BEGIN
  IF p_list IS NULL OR jsonb_typeof(p_list) <> 'array' OR jsonb_array_length(p_list) > 50 THEN RAISE EXCEPTION 'That ranking could not be read.' USING ERRCODE = 'P0001'; END IF;
  IF jsonb_array_length(p_list) = 0 THEN DELETE FROM public.album_ranked a WHERE a.post_id = p.id AND a.user_id = auth.uid();
  ELSE INSERT INTO public.album_ranked (post_id, user_id) VALUES (p.id, auth.uid()) ON CONFLICT (post_id, user_id) DO UPDATE SET at = now(); END IF;
  IF p.user_id = auth.uid() THEN PERFORM public.set_album_ranking(p.id, p.ranked, p_list); RETURN; END IF;
  DELETE FROM public.album_ranks a WHERE a.post_id = p.id AND a.user_id = auth.uid();
  INSERT INTO public.album_ranks (place_id, user_id, post_id, tier, rank)
  SELECT DISTINCT ON (x.id) x.id, auth.uid(), p.id, e.v->>'tier', e.n::integer
    FROM jsonb_array_elements(p_list) WITH ORDINALITY e(v, n) JOIN public.memory_places x ON x.id::text = e.v->>'id' AND x.post_id = p.id
   ORDER BY x.id, e.n;
END $$;

CREATE FUNCTION public.mates_album_news() RETURNS TABLE (
  post_id uuid, kind text, at timestamptz, user_id uuid, display_name text, title text, maker_id uuid, maker text, made_at timestamptz, is_member boolean,
  said text, photo text, photo_url text, places integer, tiers boolean, best jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  WITH mate AS (
    SELECT CASE WHEN f.requester_id = auth.uid() THEN f.addressee_id ELSE f.requester_id END AS id
      FROM public.friendships f WHERE f.status = 'accepted' AND auth.uid() IN (f.requester_id, f.addressee_id)
  ), ranked AS (
    SELECT p.id, a.user_id, a.at
      FROM mate JOIN public.album_ranked a ON a.user_id = mate.id JOIN public.friend_posts p ON p.id = a.post_id
     WHERE a.at > now() - interval '30 days' AND p.title IS NOT NULL AND p.ranked
       AND NOT (a.user_id = p.user_id AND a.at < p.created_at + interval '1 hour')
       AND public.in_memory(p.id, p.user_id, a.user_id) AND public.can_see_friend_post(p.id)
     ORDER BY a.at DESC LIMIT 30
  ), said AS (
    SELECT * FROM (
      SELECT DISTINCT ON (c.post_id) p.id, c.user_id, c.created_at AS at, c.body, c.photo_id
        FROM mate JOIN public.friend_post_comments c ON c.user_id = mate.id JOIN public.friend_posts p ON p.id = c.post_id
        LEFT JOIN public.memory_photos ph ON ph.id = c.photo_id
       WHERE c.created_at > now() - interval '30 days' AND p.title IS NOT NULL
         -- The same people whose comments show on the album: its maker and their mates of today.
         AND (c.user_id = p.user_id OR public.are_friends(p.user_id, c.user_id))
         AND (c.photo_id IS NULL OR public.in_memory(p.id, p.user_id, ph.user_id))
         AND NOT EXISTS (SELECT 1 FROM public.friend_comment_reports r WHERE r.comment_id = c.id AND r.reporter_id = auth.uid())
         AND public.can_see_friend_post(p.id)
       ORDER BY c.post_id, c.created_at DESC, c.id DESC) newest
     ORDER BY at DESC LIMIT 30
  ), news AS (
    SELECT r.id, 'ranking' AS kind, r.at, r.user_id, NULL::text AS body, NULL::uuid AS photo_id FROM ranked r
    UNION ALL
    SELECT s.id, 'comment', s.at, s.user_id, s.body, s.photo_id FROM said s
  )
  SELECT p.id, n.kind, n.at, n.user_id, COALESCE(w.display_name::text, 'A friend'), p.title, p.user_id, COALESCE(m.display_name::text, 'A friend'), p.created_at,
         public.in_memory(p.id, p.user_id, auth.uid()), n.body,
         -- The photo a comment is about, or else the album's first.
         (SELECT ph.photo FROM public.memory_photos ph WHERE ph.post_id = p.id AND public.in_memory(p.id, p.user_id, ph.user_id)
           ORDER BY ph.id IS DISTINCT FROM n.photo_id, ph.photo NOT LIKE '%.jpg', ph.nr LIMIT 1),
         (SELECT pl.place->>'photo_url' FROM public.memory_places pl WHERE pl.post_id = p.id AND pl.place->>'photo_url' IS NOT NULL ORDER BY pl.nr LIMIT 1),
         COALESCE(list.places, 0), p.rank_tiers, list.best
    FROM news n
    JOIN public.friend_posts p ON p.id = n.id
    LEFT JOIN public.profiles w ON w.id = n.user_id
    LEFT JOIN public.profiles m ON m.id = p.user_id
    LEFT JOIN LATERAL (
      WITH every AS (
        SELECT pl.id, pl.place, pl.nr, pl.tier, pl.rank FROM public.memory_places pl WHERE pl.post_id = p.id AND pl.tier IS NOT NULL AND n.user_id = p.user_id
        UNION ALL
        SELECT pl.id, pl.place, pl.nr, r.tier, r.rank FROM public.album_ranks r JOIN public.memory_places pl ON pl.id = r.place_id
         WHERE r.post_id = p.id AND r.user_id = n.user_id AND r.user_id <> p.user_id),
      top AS (SELECT e.* FROM every e ORDER BY array_position(ARRAY['S', 'A', 'B', 'C', 'D'], e.tier), e.rank, e.nr LIMIT 3)
      SELECT (SELECT count(*)::integer FROM every) AS places,
             jsonb_agg(jsonb_build_object('name', t.place->>'name', 'tier', t.tier, 'photo_url', t.place->>'photo_url', 'photo',
               (SELECT ph.photo FROM public.memory_photos ph WHERE ph.place_id = t.id AND public.in_memory(p.id, p.user_id, ph.user_id) ORDER BY ph.photo NOT LIKE '%.jpg', ph.nr LIMIT 1))
               ORDER BY array_position(ARRAY['S', 'A', 'B', 'C', 'D'], t.tier), t.rank, t.nr) AS best
        FROM top t) list ON n.kind = 'ranking'
   WHERE n.kind = 'comment' OR list.places > 0
   ORDER BY n.at DESC, p.id;
$$;
REVOKE ALL ON FUNCTION public.mates_album_news() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mates_album_news() TO authenticated;
