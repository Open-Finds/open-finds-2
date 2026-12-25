/*
# A shop for each photo (founder, 25 Dec 2026)

"Allow each photo to individual shops. The idea: creating a matcha ranking list."

- tag_album_photo(photo, place): puts any place on one photo, adding it to the album first when it isn't there yet.
  Whoever added the photo, or the album's maker.
- add_memory_place: an album holds up to 50 places (was 12), as many as photos. And when a second place joins an album
  with one, photos that showed under that one keep it: until then every photo was simply taken to be from there.
  Not when a photo already has its own shop: then the others are still waiting for theirs.

SECURITY DEFINER because the tables are closed; both check who is asking.

Rollback: supabase/rollback/20270104120000_photo_shops.rollback.sql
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
  IF v_count = 1 AND NOT EXISTS (SELECT 1 FROM public.memory_photos ph WHERE ph.post_id = p.id AND ph.place_id IS NOT NULL) THEN
    UPDATE public.memory_photos ph SET place_id = (SELECT x.id FROM public.memory_places x WHERE x.post_id = p.id) WHERE ph.post_id = p.id AND ph.place_id IS NULL;
  END IF;
  INSERT INTO public.memory_places (post_id, user_id, place) VALUES (p.id, auth.uid(), p_place);
END $$;

CREATE FUNCTION public.tag_album_photo(p_photo_id uuid, p_place jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_post uuid; v_place uuid;
BEGIN
  SELECT p.id INTO v_post FROM public.memory_photos ph JOIN public.friend_posts p ON p.id = ph.post_id
   WHERE ph.id = p_photo_id AND auth.uid() IN (ph.user_id, p.user_id) AND public.in_memory(p.id, p.user_id, auth.uid());
  IF v_post IS NULL THEN RAISE EXCEPTION 'That photo is no longer there' USING ERRCODE = 'P0002'; END IF;
  PERFORM public.add_memory_place(v_post, p_place);
  SELECT x.id INTO v_place FROM public.memory_places x WHERE x.post_id = v_post AND lower(btrim(x.place->>'name')) = lower(btrim(p_place->>'name'))
     AND lower(btrim(x.place->>'address')) = lower(btrim(p_place->>'address')) LIMIT 1;
  UPDATE public.memory_photos ph SET place_id = v_place WHERE ph.id = p_photo_id;
  RETURN v_place;
END $$;
REVOKE ALL ON FUNCTION public.tag_album_photo(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tag_album_photo(uuid, jsonb) TO authenticated;
