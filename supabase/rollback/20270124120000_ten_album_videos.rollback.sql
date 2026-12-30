-- Five videos each again. Albums that have more keep them.
DO $$
DECLARE f regprocedure;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.add_memory_photos(uuid, text[])', 'public.move_album_photos(uuid[], uuid)']::regprocedure[] LOOP
    EXECUTE replace(replace(pg_get_functiondef(f), '> 10 THEN', '> 5 THEN'), 'up to 10 videos', 'up to 5 videos');
  END LOOP;
END $$;
