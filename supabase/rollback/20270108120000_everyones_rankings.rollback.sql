-- Back to 20270107120000_edit_comments. Mates' own rankings go; the host's stay.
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
  DELETE FROM public.memory_places x WHERE x.id = p_place_id;
  RETURN v_same;
END $$;
CREATE OR REPLACE FUNCTION public.leave_memory(p_post_id uuid) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_photos text[];
BEGIN
  DELETE FROM public.memory_members m WHERE m.post_id = p_post_id AND m.user_id = auth.uid();
  IF NOT FOUND THEN RETURN '{}'; END IF;
  WITH gone AS (DELETE FROM public.memory_photos x WHERE x.post_id = p_post_id AND x.user_id = auth.uid() RETURNING x.photo)
  SELECT COALESCE(array_agg(photo), '{}') INTO v_photos FROM gone;
  RETURN v_photos;
END $$;
DROP FUNCTION IF EXISTS public.set_album_lists(uuid, boolean, boolean);
DROP FUNCTION IF EXISTS public.save_album_ranks(uuid, jsonb);
DROP FUNCTION IF EXISTS public.album_rankings(uuid);
DROP TABLE IF EXISTS public.album_ranks;
ALTER TABLE public.friend_posts DROP COLUMN IF EXISTS rank_tiers, DROP COLUMN IF EXISTS rank_numbers;
