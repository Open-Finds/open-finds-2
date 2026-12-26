/*
# A place on an album is not put on its photos (founder, 26 Dec 2026)

"When I add a place it shows up on all my photos. Tags should be for individual photos."

add_memory_place gave an album's photos its only place when a second one joined. It no longer touches the photos, in any
album: a photo only has the place someone gave it. Everything else is as it was. No data changes: places already on
photos stay.

SECURITY DEFINER, as before, because the tables are closed; open_memory checks who is asking.

Rollback: supabase/rollback/20270110120000_places_stay_off_photos.rollback.sql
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
  INSERT INTO public.memory_places (post_id, user_id, place) VALUES (p.id, auth.uid(), p_place);
END $$;
