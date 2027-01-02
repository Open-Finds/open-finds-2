-- Back to 20270104120000_photo_shops: ranked albums are treated like any other.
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
  IF v_count = 1 AND NOT EXISTS (SELECT 1 FROM public.memory_photos ph WHERE ph.post_id = p.id AND ph.place_id IS NOT NULL) THEN
    UPDATE public.memory_photos ph SET place_id = (SELECT x.id FROM public.memory_places x WHERE x.post_id = p.id) WHERE ph.post_id = p.id AND ph.place_id IS NULL;
  END IF;
  INSERT INTO public.memory_places (post_id, user_id, place) VALUES (p.id, auth.uid(), p_place);
END $$;
DROP FUNCTION IF EXISTS public.change_memory_place(uuid, jsonb);
