-- Back to 20270108120000_everyones_rankings. Tags on photos go; the photos stay.
CREATE OR REPLACE FUNCTION public.leave_memory(p_post_id uuid) RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_photos text[];
BEGIN
  DELETE FROM public.memory_members m WHERE m.post_id = p_post_id AND m.user_id = auth.uid();
  IF NOT FOUND THEN RETURN '{}'; END IF;
  DELETE FROM public.album_ranks a WHERE a.post_id = p_post_id AND a.user_id = auth.uid();
  WITH gone AS (DELETE FROM public.memory_photos x WHERE x.post_id = p_post_id AND x.user_id = auth.uid() RETURNING x.photo)
  SELECT COALESCE(array_agg(photo), '{}') INTO v_photos FROM gone;
  RETURN v_photos;
END $$;
DROP FUNCTION IF EXISTS public.album_highlights();
DROP FUNCTION IF EXISTS public.photos_of_me();
DROP FUNCTION IF EXISTS public.tag_photo_mate(uuid, uuid, boolean);
DROP FUNCTION IF EXISTS public.album_people(uuid);
DROP TABLE IF EXISTS public.photo_people;
