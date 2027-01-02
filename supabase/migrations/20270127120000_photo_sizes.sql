/*
# Photo sizes in an album (founder, 2 Jan 2027)

Whoever made an album picks how big each photo shows, like widgets: small 1x1, strip 3x1, big 2x2, tall 2x3, wide 3x2, full 3x3.

- memory_photos.size: the chosen size; empty means the app arranges it. Every photo starts empty, so no album changes.
  A photo that moves to another album starts again: its size was part of the first one's layout.
- album_photo_sizes(album): the chosen ones, for anyone who can see the album. Of its own, so nothing that reads albums changes.
- set_photo_sizes(album, sizes): whoever made the album. {"photo id": "tall"}, or null to let the app arrange it. Photos of
  other albums do nothing.

SECURITY DEFINER because the table is closed; both check who is asking.

Rollback: supabase/rollback/20270127120000_photo_sizes.rollback.sql
*/

ALTER TABLE public.memory_photos ADD COLUMN size text CHECK (size IN ('small', 'strip', 'big', 'tall', 'wide', 'full'));

CREATE FUNCTION public.forget_photo_size() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$ BEGIN NEW.size := NULL; RETURN NEW; END $$;
REVOKE ALL ON FUNCTION public.forget_photo_size() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER memory_photos_size BEFORE UPDATE OF post_id ON public.memory_photos
  FOR EACH ROW WHEN (NEW.post_id IS DISTINCT FROM OLD.post_id) EXECUTE FUNCTION public.forget_photo_size();

CREATE FUNCTION public.album_photo_sizes(p_post_id uuid) RETURNS TABLE (photo_id uuid, size text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT ph.id, ph.size FROM public.memory_photos ph JOIN public.friend_posts p ON p.id = ph.post_id
   WHERE ph.post_id = p_post_id AND ph.size IS NOT NULL AND public.in_memory(p.id, p.user_id, ph.user_id) AND public.can_see_friend_post(p.id);
$$;

CREATE FUNCTION public.set_photo_sizes(p_post_id uuid, p_sizes jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p public.friend_posts := public.open_memory(p_post_id, true);
BEGIN
  IF p_sizes IS NULL OR jsonb_typeof(p_sizes) <> 'object' OR (SELECT count(*) FROM jsonb_object_keys(p_sizes)) > 200 THEN
    RAISE EXCEPTION 'Those sizes could not be read.' USING ERRCODE = 'P0001';
  END IF;
  UPDATE public.memory_photos ph SET size = x.value FROM jsonb_each_text(p_sizes) x
   WHERE ph.post_id = p.id AND ph.id::text = x.key AND ph.size IS DISTINCT FROM x.value;
END $$;

REVOKE ALL ON FUNCTION public.album_photo_sizes(uuid), public.set_photo_sizes(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.album_photo_sizes(uuid), public.set_photo_sizes(uuid, jsonb) TO authenticated;
