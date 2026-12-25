-- Rollback for 20270104120000_photo_shops.sql. Albums that already hold more than 12 places keep them.
DROP FUNCTION public.tag_album_photo(uuid, jsonb);
CREATE OR REPLACE FUNCTION public.add_memory_place(p_post_id uuid, p_place jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts := public.open_memory(p_post_id, false);
BEGIN
  IF EXISTS (SELECT 1 FROM public.memory_places x WHERE x.post_id = p.id AND lower(btrim(x.place->>'name')) = lower(btrim(p_place->>'name'))
       AND lower(btrim(x.place->>'address')) = lower(btrim(p_place->>'address'))) THEN RETURN; END IF;
  IF (SELECT count(*) FROM public.memory_places x WHERE x.post_id = p.id) >= 12 THEN
    RAISE EXCEPTION 'A memory holds up to 12 places.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.memory_places (post_id, user_id, place) VALUES (p.id, auth.uid(), p_place);
END $$;
