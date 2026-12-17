-- Event photos (founder, 7 Dec 2026): the host or a co-host can add a photo to
-- an event; it shows behind "Event summary".
--
-- Photos live in a public bucket so the event page (and later the guest page)
-- can show them by URL. File names start with the plan id and a random id, so
-- they cannot be guessed. Only the host or a co-host of that plan can upload,
-- replace or remove them.

ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS cover_url text;

-- The cover must be a photo from our own event-photos bucket, never an
-- arbitrary outside link.
ALTER TABLE public.plans DROP CONSTRAINT IF EXISTS plans_cover_url_own_bucket;
ALTER TABLE public.plans ADD CONSTRAINT plans_cover_url_own_bucket
  CHECK (cover_url IS NULL OR cover_url ~ '^https://[^/]+/storage/v1/object/public/event-photos/[0-9a-f-]{36}/[^/]+$');

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('event-photos', 'event-photos', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 5242880, allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- The plan id is the first folder of every file name.
CREATE OR REPLACE FUNCTION public.app_can_edit_event_photo(p_name text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT CASE WHEN split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN public.app_is_plan_host(split_part(p_name, '/', 1)::uuid) OR public.app_is_cohost(split_part(p_name, '/', 1)::uuid)
    ELSE false END;
$$;
REVOKE ALL ON FUNCTION public.app_can_edit_event_photo(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.app_can_edit_event_photo(text) TO authenticated;

DROP POLICY IF EXISTS event_photos_insert ON storage.objects;
CREATE POLICY event_photos_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'event-photos' AND public.app_can_edit_event_photo(name));

DROP POLICY IF EXISTS event_photos_update ON storage.objects;
CREATE POLICY event_photos_update ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'event-photos' AND public.app_can_edit_event_photo(name))
  WITH CHECK (bucket_id = 'event-photos' AND public.app_can_edit_event_photo(name));

DROP POLICY IF EXISTS event_photos_delete ON storage.objects;
CREATE POLICY event_photos_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'event-photos' AND public.app_can_edit_event_photo(name));

-- Deleting needs the row to be visible to the caller.
DROP POLICY IF EXISTS event_photos_select ON storage.objects;
CREATE POLICY event_photos_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'event-photos' AND public.app_can_edit_event_photo(name));
