/*
# Ten videos each in an album

Founder, 30 Dec 2026: five was too few, and the app only said so after everything had been uploaded. The app now says it before
(ALBUM_VIDEOS_MAX in src/lib/video.ts); these two keep to the same number. Nothing else in them changes, so their own text is
used with only the number replaced, and it stops if that text is not what it expects.
Rollback: the same with 10 and 5 swapped. Albums that have more than five by then keep them.
*/
DO $$
DECLARE f regprocedure; was text; now_is text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.add_memory_photos(uuid, text[])', 'public.move_album_photos(uuid[], uuid)']::regprocedure[] LOOP
    was := pg_get_functiondef(f);
    now_is := replace(replace(was, '> 5 THEN', '> 10 THEN'), 'up to 5 videos', 'up to 10 videos');
    IF now_is !~ '> 10 THEN' OR now_is !~ 'up to 10 videos' OR now_is ~ 'up to 5 videos' THEN RAISE EXCEPTION 'Unexpected text in %', f; END IF;
    EXECUTE now_is;
  END LOOP;
END $$;
