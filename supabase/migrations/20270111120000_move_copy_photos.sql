/*
# Move or copy my photos to another album (founder, 26 Dec 2026)

"Allow multiselect. Which can either move, delete or add copy to another album."

- move_album_photos(photos, album): photos I added go to another album I am in, all of them or none. When they were taken
  and the place each is from go along; so do tags, comments and loves of people who are in the other album too. The rest
  are removed: they were said to the people of the first album. Returns how many moved.
- copy_album_photos(photos, files, album): the same photos once more in another album, each with a file of its own (one
  file belongs to one photo). When and where go along; tags, comments and loves don't.
- place_in_album(album, place): that place in the album, added when it isn't there yet and there is room. Not callable
  from the app.

Limits are those of adding photos: 50 in an album, 5 videos from each person, and for copies 150 a day.
SECURITY DEFINER because the tables are closed; both check who is asking. No data changes.

Rollback: supabase/rollback/20270111120000_move_copy_photos.rollback.sql
*/

CREATE FUNCTION public.place_in_album(p_post_id uuid, p_place jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_id uuid;
BEGIN
  IF p_place IS NULL THEN RETURN NULL; END IF;
  SELECT x.id INTO v_id FROM public.memory_places x WHERE x.post_id = p_post_id AND lower(btrim(x.place->>'name')) = lower(btrim(p_place->>'name'))
     AND lower(btrim(x.place->>'address')) = lower(btrim(p_place->>'address')) LIMIT 1;
  IF v_id IS NULL AND (SELECT count(*) FROM public.memory_places x WHERE x.post_id = p_post_id) < 50 THEN
    -- A note was written for the first album.
    INSERT INTO public.memory_places (post_id, user_id, place) VALUES (p_post_id, auth.uid(), p_place - 'note') RETURNING id INTO v_id;
  END IF;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.place_in_album(uuid, jsonb) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.move_album_photos(p_photos uuid[], p_to uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts; v_ids uuid[]; v_id uuid; v_place jsonb; v_name text;
BEGIN
  -- Always locked in the same order, so two moves between the same albums never wait for each other.
  PERFORM 1 FROM public.friend_posts x WHERE x.id = p_to OR x.id IN (SELECT ph.post_id FROM public.memory_photos ph WHERE ph.id = ANY (p_photos) AND ph.user_id = auth.uid()) ORDER BY x.id FOR UPDATE;
  p := public.open_memory(p_to, false);
  SELECT array_agg(ph.id ORDER BY ph.nr) INTO v_ids FROM public.memory_photos ph JOIN public.friend_posts x ON x.id = ph.post_id
   WHERE ph.id = ANY (p_photos) AND ph.user_id = auth.uid() AND public.in_memory(x.id, x.user_id, auth.uid());
  IF COALESCE(cardinality(v_ids), 0) = 0 OR cardinality(v_ids) <> (SELECT count(DISTINCT x) FROM unnest(p_photos) x) THEN
    RAISE EXCEPTION 'That photo is no longer there' USING ERRCODE = 'P0002';
  END IF;
  -- Ones already in it stay as they are.
  v_ids := ARRAY(SELECT ph.id FROM public.memory_photos ph WHERE ph.id = ANY (v_ids) AND ph.post_id <> p.id ORDER BY ph.nr);
  IF cardinality(v_ids) = 0 THEN RETURN 0; END IF;
  IF (SELECT count(*) FROM public.memory_photos ph WHERE ph.post_id = p.id) + cardinality(v_ids) > 50 THEN
    RAISE EXCEPTION 'A memory holds up to 50 photos and videos.' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.memory_photos ph WHERE ph.id = ANY (v_ids) AND ph.photo NOT LIKE '%.jpg')
     AND (SELECT count(*) FROM public.memory_photos ph WHERE ph.photo NOT LIKE '%.jpg' AND (ph.id = ANY (v_ids) OR (ph.post_id = p.id AND ph.user_id = auth.uid()))) > 5 THEN
    RAISE EXCEPTION 'You can add up to 5 videos to a memory.' USING ERRCODE = 'P0001';
  END IF;
  FOREACH v_id IN ARRAY v_ids LOOP
    SELECT pl.place INTO v_place FROM public.memory_photos ph LEFT JOIN public.memory_places pl ON pl.id = ph.place_id WHERE ph.id = v_id;
    -- After the ones that were there, in the order they had.
    UPDATE public.memory_photos ph SET post_id = p.id, place_id = public.place_in_album(p.id, v_place), nr = nextval(pg_get_serial_sequence('public.memory_photos', 'nr')) WHERE ph.id = v_id;
  END LOOP;
  DELETE FROM public.photo_people t WHERE t.photo_id = ANY (v_ids) AND public.in_memory(p.id, p.user_id, t.user_id) IS NOT TRUE;
  DELETE FROM public.memory_photo_likes l WHERE l.photo_id = ANY (v_ids) AND public.in_memory(p.id, p.user_id, l.user_id) IS NOT TRUE;
  DELETE FROM public.friend_post_comments c WHERE c.photo_id = ANY (v_ids) AND public.in_memory(p.id, p.user_id, c.user_id) IS NOT TRUE;
  UPDATE public.friend_post_comments c SET post_id = p.id WHERE c.photo_id = ANY (v_ids);
  -- The others in it hear of new photos as when they are added: once a day for each person.
  SELECT u.display_name INTO v_name FROM public.profiles u WHERE u.id = auth.uid();
  INSERT INTO public.notifications (user_id, type, title, body, data)
  SELECT w.id, 'memory_photos', COALESCE(v_name, 'A friend') || ' added photos', p.title, jsonb_build_object('type', 'memory_photos', 'post_id', p.id, 'from_user_id', auth.uid())
    FROM (SELECT p.user_id AS id UNION SELECT m.user_id FROM public.memory_members m WHERE m.post_id = p.id) w
   WHERE w.id <> auth.uid() AND public.in_memory(p.id, p.user_id, w.id)
     AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = w.id AND n.type = 'memory_photos' AND n.created_at > now() - interval '1 day'
       AND n.data->>'post_id' = p.id::text AND n.data->>'from_user_id' = auth.uid()::text);
  RETURN cardinality(v_ids);
END $$;

CREATE FUNCTION public.copy_album_photos(p_photos uuid[], p_files text[], p_to uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r record;
BEGIN
  IF COALESCE(cardinality(p_photos), 0) = 0 OR cardinality(p_photos) IS DISTINCT FROM cardinality(p_files)
     OR EXISTS (SELECT 1 FROM unnest(p_photos) x WHERE NOT EXISTS (SELECT 1 FROM public.memory_photos ph JOIN public.friend_posts s ON s.id = ph.post_id
          WHERE ph.id = x AND ph.user_id = auth.uid() AND public.in_memory(s.id, s.user_id, auth.uid()))) THEN
    RAISE EXCEPTION 'That photo is no longer there' USING ERRCODE = 'P0002';
  END IF;
  -- Checks that I am in the album, the limits, and tells the others.
  PERFORM public.add_memory_photos(p_to, p_files);
  FOR r IN SELECT x.file, ph.taken_at, pl.place FROM unnest(p_photos, p_files) WITH ORDINALITY x(id, file, n) JOIN public.memory_photos ph ON ph.id = x.id LEFT JOIN public.memory_places pl ON pl.id = ph.place_id ORDER BY x.n LOOP
    UPDATE public.memory_photos ph SET taken_at = r.taken_at, place_id = public.place_in_album(p_to, r.place) WHERE ph.photo = r.file AND ph.post_id = p_to AND ph.user_id = auth.uid();
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.move_album_photos(uuid[], uuid), public.copy_album_photos(uuid[], text[], uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.move_album_photos(uuid[], uuid), public.copy_album_photos(uuid[], text[], uuid) TO authenticated;
