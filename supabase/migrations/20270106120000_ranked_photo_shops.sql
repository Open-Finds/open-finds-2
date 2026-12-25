/*
# In a ranked album, a photo's shop is only what someone said it is (founder, 25 Dec 2026)

"Allow individual photo to be tagged by a different venue. A ranking list will need the right venue tag."

add_memory_place gives an album's photos its only place when a second one joins, because until then every photo was
taken to be from there. In a ranking that would put the first shop on photos of all the others, so a ranked album
no longer does that. Everything else is as it was. Additive: no data changes.

change_memory_place(place, new place): "I've accidentally added the wrong venue and can't seem to change it." The place
becomes another one and keeps its photos and its spot in the ranking. When the album already has that one, the photos
join it and the wrong one goes. Whoever added the place, or the album's maker, as for removing one. SECURITY DEFINER
because the tables are closed; it checks who is asking.

Rollback: supabase/rollback/20270106120000_ranked_photo_shops.rollback.sql
*/

CREATE OR REPLACE FUNCTION public.add_memory_place(p_post_id uuid, p_place jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts := public.open_memory(p_post_id, false); v_count integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.memory_places x WHERE x.post_id = p.id AND lower(btrim(x.place->>'name')) = lower(btrim(p_place->>'name'))
       AND lower(btrim(x.place->>'address')) = lower(btrim(p_place->>'address'))) THEN RETURN; END IF;
  SELECT count(*) INTO v_count FROM public.memory_places x WHERE x.post_id = p.id;
  IF v_count >= 50 THEN
    RAISE EXCEPTION 'A memory holds up to 50 places.' USING ERRCODE = 'P0001';
  END IF;
  IF v_count = 1 AND NOT p.ranked AND NOT EXISTS (SELECT 1 FROM public.memory_photos ph WHERE ph.post_id = p.id AND ph.place_id IS NOT NULL) THEN
    UPDATE public.memory_photos ph SET place_id = (SELECT x.id FROM public.memory_places x WHERE x.post_id = p.id) WHERE ph.post_id = p.id AND ph.place_id IS NULL;
  END IF;
  INSERT INTO public.memory_places (post_id, user_id, place) VALUES (p.id, auth.uid(), p_place);
END $$;

CREATE FUNCTION public.change_memory_place(p_place_id uuid, p_place jsonb) RETURNS uuid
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
REVOKE ALL ON FUNCTION public.change_memory_place(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.change_memory_place(uuid, jsonb) TO authenticated;
