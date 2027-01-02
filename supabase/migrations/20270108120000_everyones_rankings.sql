/*
# Everyone in an album has their own ranking (founder, 25 Dec 2026)

"Each user can have their own rankings on the same list." "Option should open a window that allows S tier list, number
ranking..."

- friend_posts.rank_tiers / rank_numbers: which lists a ranked album shows, S A B C D and 1 2 3. Both, for the albums
  ranked so far. Neither is the same as not ranked.
- album_ranks: a mate's own list of an album's places, best to last. The host's stays where it was, in
  memory_places.tier/rank, so album_ranking and set_album_ranking keep working for older apps.
- album_rankings(album): which lists show, and everyone's own, for anyone who can see the album; null when it isn't
  ranked. Someone who left or was taken out is not in it, like their photos.
- save_album_ranks(album, list): only my own, and only while I am in it.
- set_album_lists(album, tiers, numbers): only whoever made the album. Every list is kept while they are off.
- change_memory_place: when two places become one, everyone's rank of the wrong one moves to the right one, unless they
  had ranked that already.
- leave_memory takes my ranking out with my photos.

SECURITY DEFINER because the tables are closed; each checks who is asking. Nothing that was there is changed or lost.

Rollback: supabase/rollback/20270108120000_everyones_rankings.rollback.sql
*/

ALTER TABLE public.friend_posts ADD COLUMN rank_tiers boolean NOT NULL DEFAULT true, ADD COLUMN rank_numbers boolean NOT NULL DEFAULT true;

CREATE TABLE public.album_ranks (
  place_id uuid NOT NULL REFERENCES public.memory_places(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.friend_posts(id) ON DELETE CASCADE,
  tier text NOT NULL CHECK (tier IN ('S', 'A', 'B', 'C', 'D')),
  rank integer NOT NULL,
  PRIMARY KEY (place_id, user_id)
);
CREATE INDEX album_ranks_post ON public.album_ranks (post_id, user_id);
CREATE INDEX album_ranks_user ON public.album_ranks (user_id);
ALTER TABLE public.album_ranks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.album_ranks FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.album_rankings(p_post_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('tiers', p.rank_tiers, 'numbers', p.rank_numbers, 'lists', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', l.user_id, 'list', l.list) ORDER BY l.user_id <> p.user_id, l.user_id)
        FROM (SELECT r.user_id, jsonb_agg(jsonb_build_object('id', r.place_id, 'tier', r.tier) ORDER BY array_position(ARRAY['S', 'A', 'B', 'C', 'D'], r.tier), r.rank, r.nr) AS list
                FROM (SELECT p.user_id, x.id AS place_id, x.tier, x.rank, x.nr FROM public.memory_places x WHERE x.post_id = p.id AND x.tier IS NOT NULL
                      UNION ALL
                      SELECT a.user_id, a.place_id, a.tier, a.rank, x.nr FROM public.album_ranks a JOIN public.memory_places x ON x.id = a.place_id
                       WHERE a.post_id = p.id AND a.user_id <> p.user_id AND public.in_memory(p.id, p.user_id, a.user_id)) r
               GROUP BY r.user_id) l), '[]'))
    FROM public.friend_posts p WHERE p.id = p_post_id AND p.title IS NOT NULL AND p.ranked AND public.can_see_friend_post(p.id);
$$;

CREATE FUNCTION public.save_album_ranks(p_post_id uuid, p_list jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts := public.open_memory(p_post_id, false);
BEGIN
  IF p_list IS NULL OR jsonb_typeof(p_list) <> 'array' OR jsonb_array_length(p_list) > 50 THEN RAISE EXCEPTION 'That ranking could not be read.' USING ERRCODE = 'P0001'; END IF;
  IF p.user_id = auth.uid() THEN PERFORM public.set_album_ranking(p.id, p.ranked, p_list); RETURN; END IF;
  DELETE FROM public.album_ranks a WHERE a.post_id = p.id AND a.user_id = auth.uid();
  INSERT INTO public.album_ranks (place_id, user_id, post_id, tier, rank)
  SELECT DISTINCT ON (x.id) x.id, auth.uid(), p.id, e.v->>'tier', e.n::integer
    FROM jsonb_array_elements(p_list) WITH ORDINALITY e(v, n) JOIN public.memory_places x ON x.id::text = e.v->>'id' AND x.post_id = p.id
   ORDER BY x.id, e.n;
END $$;

CREATE FUNCTION public.set_album_lists(p_post_id uuid, p_tiers boolean, p_numbers boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts := public.open_memory(p_post_id, true); v_any boolean := COALESCE(p_tiers, false) OR COALESCE(p_numbers, false);
BEGIN
  -- An older app that ranks the album again gets both lists, not an empty page: so neither is never stored.
  UPDATE public.friend_posts x SET ranked = v_any, rank_tiers = NOT v_any OR COALESCE(p_tiers, false), rank_numbers = NOT v_any OR COALESCE(p_numbers, false) WHERE x.id = p.id;
END $$;

CREATE OR REPLACE FUNCTION public.change_memory_place(p_place_id uuid, p_place jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_post uuid; v_old public.memory_places; v_same uuid;
BEGIN
  SELECT x.post_id INTO v_post FROM public.memory_places x JOIN public.friend_posts p ON p.id = x.post_id
   WHERE x.id = p_place_id AND auth.uid() IN (x.user_id, p.user_id) AND public.in_memory(p.id, p.user_id, auth.uid());
  IF v_post IS NULL THEN RAISE EXCEPTION 'That place is no longer there' USING ERRCODE = 'P0002'; END IF;
  -- One change to an album at a time.
  PERFORM public.open_memory(v_post, false);
  SELECT * INTO v_old FROM public.memory_places x WHERE x.id = p_place_id;
  IF v_old.id IS NULL THEN RAISE EXCEPTION 'That place is no longer there' USING ERRCODE = 'P0002'; END IF;
  SELECT x.id INTO v_same FROM public.memory_places x WHERE x.post_id = v_post AND x.id <> p_place_id AND lower(btrim(x.place->>'name')) = lower(btrim(p_place->>'name'))
     AND lower(btrim(x.place->>'address')) = lower(btrim(p_place->>'address')) LIMIT 1;
  IF v_same IS NULL THEN
    UPDATE public.memory_places x SET place = p_place WHERE x.id = p_place_id;
    RETURN p_place_id;
  END IF;
  UPDATE public.memory_photos ph SET place_id = v_same WHERE ph.place_id = p_place_id;
  UPDATE public.memory_places x SET tier = v_old.tier, rank = v_old.rank WHERE x.id = v_same AND x.tier IS NULL;
  -- The rest go with the place itself.
  UPDATE public.album_ranks a SET place_id = v_same WHERE a.place_id = p_place_id AND NOT EXISTS (SELECT 1 FROM public.album_ranks b WHERE b.place_id = v_same AND b.user_id = a.user_id);
  DELETE FROM public.memory_places x WHERE x.id = p_place_id;
  RETURN v_same;
END $$;

CREATE OR REPLACE FUNCTION public.leave_memory(p_post_id uuid) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_photos text[];
BEGIN
  DELETE FROM public.memory_members m WHERE m.post_id = p_post_id AND m.user_id = auth.uid();
  IF NOT FOUND THEN RETURN '{}'; END IF;
  DELETE FROM public.album_ranks a WHERE a.post_id = p_post_id AND a.user_id = auth.uid();
  WITH gone AS (DELETE FROM public.memory_photos x WHERE x.post_id = p_post_id AND x.user_id = auth.uid() RETURNING x.photo)
  SELECT COALESCE(array_agg(photo), '{}') INTO v_photos FROM gone;
  RETURN v_photos;
END $$;

REVOKE ALL ON FUNCTION public.album_rankings(uuid), public.save_album_ranks(uuid, jsonb), public.set_album_lists(uuid, boolean, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.album_rankings(uuid), public.save_album_ranks(uuid, jsonb), public.set_album_lists(uuid, boolean, boolean) TO authenticated;
