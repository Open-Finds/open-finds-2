DROP FUNCTION IF EXISTS public.mates_album_news();
-- As it was in 20270108120000.
CREATE OR REPLACE FUNCTION public.save_album_ranks(p_post_id uuid, p_list jsonb) RETURNS void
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
DROP TABLE IF EXISTS public.album_ranked;
