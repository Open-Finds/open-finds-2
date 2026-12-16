-- Profile photos (founder, 16 Dec 2026): people can change their own picture.
--
-- The bucket is public so a picture can be shown by its web address. File names
-- are <user id>/<random id>.jpg, so they cannot be guessed, and the app sends
-- only a small re-drawn copy without the photo's location. Only the person can
-- add, see in a listing, or remove files in their own folder. There is no
-- update rule: a new photo is always a new file.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('profile-photos', 'profile-photos', true, 1048576, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 1048576, allowed_mime_types = ARRAY['image/jpeg'];

DROP POLICY IF EXISTS profile_photos_insert ON storage.objects;
CREATE POLICY profile_photos_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'profile-photos' AND split_part(name, '/', 1) = (SELECT auth.uid())::text);

DROP POLICY IF EXISTS profile_photos_delete ON storage.objects;
CREATE POLICY profile_photos_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'profile-photos' AND split_part(name, '/', 1) = (SELECT auth.uid())::text);

-- Deleting needs the row to be visible to the caller.
DROP POLICY IF EXISTS profile_photos_select ON storage.objects;
CREATE POLICY profile_photos_select ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'profile-photos' AND split_part(name, '/', 1) = (SELECT auth.uid())::text);
