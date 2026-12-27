/*
# People's photos as a place's picture (founder, 27 Dec 2026)

"Once we start getting photos we can replace those Google photos with photos from other users' posts." An admin picks one from a
review; from then on the place shows it everywhere, and Google is not asked (or paid) for one.

- place_reviews.photos_shared: the photos whose owner was told, while posting, that one may become the place's picture. Only those
  can be picked. A version of the app without that line never adds any.
- place_covers: the picked photo of each place. The app puts a smaller copy in the public bucket place-photos, because a picture is on
  every card, for people signed out too. Its name has the place in it, never the person.
- Every save of the place gets that address as its photo_url, now and when it is saved later. So all screens, and versions of the app
  that are out already, show it as they are.
- When its owner takes the photo or the review away, or closes their account, or an admin removes it, the picture goes too: the saves
  go back to "not looked up", so Google is asked again. The copy's name goes to place_pictures_left, for its owner's app, or else the
  next admin, to delete the file.
- The addresses that functions may show to others were Google's only. Now also this bucket's, in these two projects.

SECURITY DEFINER because the tables are closed; the admin functions ask is_admin(), the others only use auth.uid().

Rollback: supabase/rollback/20270116120000_place_pictures.rollback.sql
*/

ALTER TABLE public.place_reviews ADD COLUMN photos_shared text[] NOT NULL DEFAULT '{}';

CREATE TABLE public.place_covers (
  place_id uuid PRIMARY KEY REFERENCES public.venues(id) ON DELETE CASCADE,
  review_id uuid NOT NULL REFERENCES public.place_reviews(id) ON DELETE CASCADE,
  -- Its name in review-photos.
  photo text NOT NULL,
  -- The copy in place-photos, and its address.
  file text NOT NULL UNIQUE,
  url text NOT NULL CHECK (url ~ '^https://(wfrlkifdlgmlbffumglt|crpkzysdtnoomzimibhe)\.supabase\.co/storage/v1/object/public/place-photos/'),
  by_user uuid NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX place_covers_review ON public.place_covers (review_id);

CREATE TABLE public.place_pictures_left (file text PRIMARY KEY, by_user uuid NOT NULL, at timestamptz NOT NULL DEFAULT now());

ALTER TABLE public.place_covers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.place_pictures_left ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.place_covers, public.place_pictures_left FROM PUBLIC, anon, authenticated;
-- venue-photo asks for it before it asks Google.
GRANT SELECT ON public.place_covers TO service_role;

-- The saves follow the picture.
CREATE FUNCTION public.follow_place_picture() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND (TG_OP = 'DELETE' OR NEW.file <> OLD.file) THEN
    INSERT INTO public.place_pictures_left (file, by_user) VALUES (OLD.file, OLD.by_user) ON CONFLICT DO NOTHING;
  END IF;
  IF TG_OP = 'DELETE' THEN
    UPDATE public.saved_venues s SET photo_url = NULL, photo_checked_at = NULL WHERE s.venue_id = OLD.place_id AND s.photo_url = OLD.url;
  ELSE
    UPDATE public.saved_venues s SET photo_url = NEW.url, photo_checked_at = now() WHERE s.venue_id = NEW.place_id;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER place_covers_follow AFTER INSERT OR UPDATE OR DELETE ON public.place_covers FOR EACH ROW EXECUTE FUNCTION public.follow_place_picture();

-- After saved_venues_lock_venue_link (triggers run by name), which decides what venue_id may be.
CREATE FUNCTION public.set_place_picture_on_save() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_url text;
BEGIN
  IF NEW.venue_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.venue_id IS DISTINCT FROM OLD.venue_id) THEN
    SELECT c.url INTO v_url FROM public.place_covers c WHERE c.place_id = NEW.venue_id;
    IF v_url IS NOT NULL THEN NEW.photo_url := v_url; NEW.photo_checked_at := now(); END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER saved_venues_set_place_picture BEFORE INSERT OR UPDATE OF venue_id ON public.saved_venues FOR EACH ROW EXECUTE FUNCTION public.set_place_picture_on_save();

-- A photo taken off its review, or no longer passed, is no picture either. A deleted review takes it along by itself.
CREATE FUNCTION public.drop_place_picture_with_photo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.place_covers c WHERE c.review_id = NEW.id AND NOT (c.photo = ANY (NEW.photos) AND c.photo = ANY (NEW.photos_ok));
  RETURN NULL;
END $$;
CREATE TRIGGER place_reviews_drop_picture AFTER UPDATE ON public.place_reviews FOR EACH ROW EXECUTE FUNCTION public.drop_place_picture_with_photo();
REVOKE ALL ON FUNCTION public.follow_place_picture(), public.set_place_picture_on_save(), public.drop_place_picture_with_photo() FROM PUBLIC, anon, authenticated;

-- As before, and `p_shared`: they were told that a photo may become the place's picture. Versions of the app that don't say it don't send it.
DROP FUNCTION public.save_place_review(uuid, integer, text, text[]);
CREATE FUNCTION public.save_place_review(p_id uuid, p_stars integer, p_body text DEFAULT '', p_photos text[] DEFAULT '{}', p_shared boolean DEFAULT false) RETURNS uuid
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
  INSERT INTO public.place_reviews AS r (place_id, user_id, stars, body, photos, photos_shared)
  VALUES (v_place, auth.uid(), p_stars, v_body, v_photos, CASE WHEN p_shared THEN v_photos ELSE '{}' END)
  ON CONFLICT (place_id, user_id) DO UPDATE SET stars = EXCLUDED.stars, body = EXCLUDED.body, photos = EXCLUDED.photos,
    photos_ok = ARRAY(SELECT x FROM unnest(r.photos_ok) x WHERE x = ANY (EXCLUDED.photos)),
    photos_shared = CASE WHEN p_shared THEN EXCLUDED.photos ELSE ARRAY(SELECT x FROM unnest(r.photos_shared) x WHERE x = ANY (EXCLUDED.photos)) END, updated_at = now()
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

-- As before, with the place, and which photos may become its picture.
DROP FUNCTION public.reviews_to_check();
CREATE FUNCTION public.reviews_to_check()
RETURNS TABLE (id uuid, place text, by_name text, stars smallint, body text, photos text[], waiting text[], reports integer, created_at timestamptz, place_id uuid, shared text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM (
    SELECT r.id, v.name, COALESCE(u.display_name::text, 'Someone'), r.stars, r.body, r.photos,
           ARRAY(SELECT x FROM unnest(r.photos) x WHERE NOT x = ANY (r.photos_ok)) AS waiting,
           (SELECT count(*)::integer FROM public.place_review_reports x WHERE x.review_id = r.id AND x.resolved_at IS NULL) AS reports, r.updated_at, r.place_id, r.photos_shared
      FROM public.place_reviews r JOIN public.venues v ON v.id = r.place_id LEFT JOIN public.profiles u ON u.id = r.user_id
     WHERE public.is_admin() IS TRUE) q
   WHERE q.reports > 0 OR cardinality(q.waiting) > 0
   ORDER BY q.reports DESC, q.updated_at LIMIT 100;
$$;

-- Admins: the photos there are to pick from, passed and shared, by place. `used`: it is the place's picture now.
CREATE FUNCTION public.place_pictures()
RETURNS TABLE (place_id uuid, place text, review_id uuid, photo text, by_name text, used boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT v.id, v.name, r.id, x.photo, COALESCE(u.display_name::text, 'Someone'), c.photo IS NOT NULL
    FROM public.place_reviews r JOIN public.venues v ON v.id = r.place_id LEFT JOIN public.profiles u ON u.id = r.user_id
    CROSS JOIN LATERAL unnest(r.photos) WITH ORDINALITY x(photo, nr)
    LEFT JOIN public.place_covers c ON c.place_id = v.id AND c.photo = x.photo
   WHERE public.is_admin() IS TRUE AND x.photo = ANY (r.photos_ok) AND x.photo = ANY (r.photos_shared)
   ORDER BY max(r.updated_at) OVER (PARTITION BY v.id) DESC, v.id, r.updated_at DESC, r.id, x.nr LIMIT 200;
$$;

-- `p_url`: the copy the admin's app just put in place-photos. Picking a photo passes it too.
CREATE FUNCTION public.set_place_picture(p_review_id uuid, p_photo text, p_url text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r public.place_reviews; v_file text := split_part(p_url, '/object/public/place-photos/', 2);
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.place_reviews x WHERE x.id = p_review_id FOR UPDATE;
  IF NOT FOUND OR p_photo IS NULL OR NOT p_photo = ANY (r.photos) THEN RAISE EXCEPTION 'That photo is no longer there' USING ERRCODE = 'P0002'; END IF;
  IF NOT p_photo = ANY (r.photos_shared) THEN RAISE EXCEPTION 'They were not asked for this photo' USING ERRCODE = '22023'; END IF;
  IF v_file !~ ('^' || r.place_id::text || '/[0-9a-f-]{36}\.jpg$') OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'place-photos' AND o.name = v_file) THEN
    RAISE EXCEPTION 'That picture was not sent' USING ERRCODE = '22023';
  END IF;
  UPDATE public.place_reviews x SET photos_ok = array_append(array_remove(x.photos_ok, p_photo), p_photo) WHERE x.id = r.id;
  INSERT INTO public.place_covers (place_id, review_id, photo, file, url, by_user) VALUES (r.place_id, r.id, p_photo, v_file, p_url, r.user_id)
  ON CONFLICT (place_id) DO UPDATE SET review_id = EXCLUDED.review_id, photo = EXCLUDED.photo, file = EXCLUDED.file, url = EXCLUDED.url, by_user = EXCLUDED.by_user, at = now();
END $$;

CREATE FUNCTION public.clear_place_picture(p_place_id uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  DELETE FROM public.place_covers c WHERE c.place_id = p_place_id;
END $$;

-- Files nobody uses any more that the caller may delete: from their own photos, or any for an admin. Forgets the ones that are gone.
CREATE FUNCTION public.place_pictures_to_delete() RETURNS SETOF text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  DELETE FROM public.place_pictures_left l WHERE NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'place-photos' AND o.name = l.file);
  RETURN QUERY SELECT l.file FROM public.place_pictures_left l WHERE l.by_user = auth.uid() OR public.is_admin() IS TRUE ORDER BY l.at LIMIT 100;
END $$;
CREATE FUNCTION public.can_delete_place_picture(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.place_covers c WHERE c.file = p_name)
     AND (public.is_admin() IS TRUE OR EXISTS (SELECT 1 FROM public.place_pictures_left l WHERE l.file = p_name AND l.by_user = auth.uid()));
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['save_place_review(uuid, integer, text, text[], boolean)', 'reviews_to_check()', 'place_pictures()', 'set_place_picture(uuid, text, text)',
    'clear_place_picture(uuid)', 'place_pictures_to_delete()', 'can_delete_place_picture(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('place-photos', 'place-photos', true, 1048576, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 1048576, allowed_mime_types = ARRAY['image/jpeg'];
DROP POLICY IF EXISTS place_photos_insert ON storage.objects;
CREATE POLICY place_photos_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'place-photos' AND public.is_admin() IS TRUE);
-- Deleting a file needs both.
DROP POLICY IF EXISTS place_photos_select ON storage.objects;
CREATE POLICY place_photos_select ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'place-photos' AND (public.is_admin() IS TRUE OR public.can_delete_place_picture(name)));
DROP POLICY IF EXISTS place_photos_delete ON storage.objects;
CREATE POLICY place_photos_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'place-photos' AND public.can_delete_place_picture(name));

-- Everywhere only Google's photos could be shown to others: these too. The rest of each function stays word for word.
DO $$
DECLARE
  was constant text := '''^https://lh[0-9]\.googleusercontent\.com/''';
  now_ constant text := '''^https://(lh[0-9]\.googleusercontent\.com|(wfrlkifdlgmlbffumglt|crpkzysdtnoomzimibhe)\.supabase\.co/storage/v1/object/public/place-photos)/''';
  f record; c record; n integer := 0;
BEGIN
  FOR f IN SELECT p.oid FROM pg_catalog.pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.prokind = 'f' AND strpos(p.prosrc, was) > 0 LOOP
    EXECUTE replace(pg_catalog.pg_get_functiondef(f.oid), was, now_); n := n + 1;
  END LOOP;
  IF n < 8 THEN RAISE EXCEPTION 'Expected 8 functions that show photos, found %', n; END IF;
  FOR c IN SELECT k.conname FROM pg_catalog.pg_constraint k WHERE k.conrelid = 'public.friend_posts'::regclass AND k.contype = 'c' AND pg_catalog.pg_get_constraintdef(k.oid) LIKE '%googleusercontent%' LOOP
    EXECUTE format('ALTER TABLE public.friend_posts DROP CONSTRAINT %I', c.conname);
    EXECUTE format('ALTER TABLE public.friend_posts ADD CONSTRAINT %I CHECK (photo_url ~ %s)', c.conname, now_);
  END LOOP;
END $$;
