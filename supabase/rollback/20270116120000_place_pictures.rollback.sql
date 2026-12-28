-- Undoes 20270116120000_place_pictures.sql. Places go back to Google's photos; reviews and their photos stay. Files in place-photos, and
-- the empty bucket, are removed by hand in Storage. The app goes back to a version before 1.47.0 first.
DELETE FROM public.place_covers;
DROP POLICY IF EXISTS place_photos_insert ON storage.objects;
DROP POLICY IF EXISTS place_photos_select ON storage.objects;
DROP POLICY IF EXISTS place_photos_delete ON storage.objects;
DROP TRIGGER IF EXISTS saved_venues_set_place_picture ON public.saved_venues;
DROP TRIGGER IF EXISTS place_reviews_drop_picture ON public.place_reviews;
DROP TABLE IF EXISTS public.place_covers, public.place_pictures_left;
DROP FUNCTION IF EXISTS public.follow_place_picture(), public.set_place_picture_on_save(), public.drop_place_picture_with_photo(), public.place_pictures(),
  public.set_place_picture(uuid, text, text), public.clear_place_picture(uuid), public.place_pictures_to_delete(), public.can_delete_place_picture(text),
  public.save_place_review(uuid, integer, text, text[], boolean), public.reviews_to_check();
ALTER TABLE public.place_reviews DROP COLUMN IF EXISTS photos_shared;

CREATE FUNCTION public.save_place_review(p_id uuid, p_stars integer, p_body text DEFAULT '', p_photos text[] DEFAULT '{}') RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_place uuid := public.shared_place(p_id);
  v_body text := btrim(COALESCE(p_body, ''));
  v_photos text[] := COALESCE(p_photos, '{}');
  v_id uuid;
  v_waiting boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF v_place IS NULL THEN RAISE EXCEPTION 'That place is no longer there' USING ERRCODE = 'P0002'; END IF;
  IF p_stars IS NULL OR p_stars NOT BETWEEN 1 AND 5 OR char_length(v_body) > 500 OR cardinality(v_photos) > 3
     OR EXISTS (SELECT 1 FROM unnest(v_photos) x WHERE x IS NULL OR x !~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.jpg$')) THEN
    RAISE EXCEPTION 'That review cannot be saved' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.place_reviews r WHERE r.user_id = auth.uid() AND r.created_at > now() - interval '1 day' AND r.place_id <> v_place) >= 20 THEN
    RAISE EXCEPTION 'You have reviewed a lot today. Try again tomorrow.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.place_reviews AS r (place_id, user_id, stars, body, photos) VALUES (v_place, auth.uid(), p_stars, v_body, v_photos)
  ON CONFLICT (place_id, user_id) DO UPDATE SET stars = EXCLUDED.stars, body = EXCLUDED.body, photos = EXCLUDED.photos,
    photos_ok = ARRAY(SELECT x FROM unnest(r.photos_ok) x WHERE x = ANY (EXCLUDED.photos)), updated_at = now()
  RETURNING r.id, EXISTS (SELECT 1 FROM unnest(r.photos) x WHERE NOT x = ANY (r.photos_ok)) INTO v_id, v_waiting;
  -- One note in each admin's bell until they have read it, however many photos come in.
  IF v_waiting THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    SELECT p.id, 'review_photos', 'Review photos to check', 'Open Admin, then Reports.', jsonb_build_object('type', 'review_photos')
      FROM public.profiles p
     WHERE p.role::text = 'admin' AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = p.id AND n.type = 'review_photos' AND NOT n.read);
  END IF;
  RETURN v_id;
END $$;

CREATE FUNCTION public.reviews_to_check()
RETURNS TABLE (id uuid, place text, by_name text, stars smallint, body text, photos text[], waiting text[], reports integer, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM (
    SELECT r.id, v.name, COALESCE(u.display_name::text, 'Someone'), r.stars, r.body, r.photos,
           ARRAY(SELECT x FROM unnest(r.photos) x WHERE NOT x = ANY (r.photos_ok)) AS waiting,
           (SELECT count(*)::integer FROM public.place_review_reports x WHERE x.review_id = r.id AND x.resolved_at IS NULL) AS reports, r.updated_at
      FROM public.place_reviews r JOIN public.venues v ON v.id = r.place_id LEFT JOIN public.profiles u ON u.id = r.user_id
     WHERE public.is_admin() IS TRUE) q
   WHERE q.reports > 0 OR cardinality(q.waiting) > 0
   ORDER BY q.reports DESC, q.updated_at LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.save_place_review(uuid, integer, text, text[]), public.reviews_to_check() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_place_review(uuid, integer, text, text[]), public.reviews_to_check() TO authenticated;

-- Only Google's photos again. A post may still hold one of ours: it has no photo then. The stops in a post keep their addresses,
-- which no longer load; the app shows the kind of place instead.
DO $$
DECLARE
  was constant text := '''^https://(lh[0-9]\.googleusercontent\.com|(wfrlkifdlgmlbffumglt|crpkzysdtnoomzimibhe)\.supabase\.co/storage/v1/object/public/place-photos)/''';
  now_ constant text := '''^https://lh[0-9]\.googleusercontent\.com/''';
  f record; c record;
BEGIN
  UPDATE public.friend_posts SET photo_url = NULL WHERE photo_url LIKE '%/object/public/place-photos/%';
  FOR f IN SELECT p.oid FROM pg_catalog.pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND strpos(p.prosrc, was) > 0 LOOP
    EXECUTE replace(pg_catalog.pg_get_functiondef(f.oid), was, now_);
  END LOOP;
  FOR c IN SELECT k.conname FROM pg_catalog.pg_constraint k WHERE k.conrelid = 'public.friend_posts'::regclass AND k.contype = 'c' AND pg_catalog.pg_get_constraintdef(k.oid) LIKE '%googleusercontent%' LOOP
    EXECUTE format('ALTER TABLE public.friend_posts DROP CONSTRAINT %I', c.conname);
    EXECUTE format('ALTER TABLE public.friend_posts ADD CONSTRAINT %I CHECK (photo_url ~ %s)', c.conname, now_);
  END LOOP;
END $$;
