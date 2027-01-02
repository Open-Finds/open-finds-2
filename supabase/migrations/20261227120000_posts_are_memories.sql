/*
# Every post is a memory (founder, 18 Dec 2026)

A post about one place was a memory with one place in it: it now is one. Its place's name is the memory's name, its
words the caption, its place the memory's one place, and its photos the memory's photos. Likes and comments stay.

## Posts made before today
All of them become memories, as above.

## Posts from older apps
post_as_memory() makes the same change as a post is written, so a phone that has not updated still makes a memory.

## posts_made_albums
Which posts were turned into memories, for the rollback only. RLS on, no grants.

Rollback: supabase/rollback/20261227120000_posts_are_memories.rollback.sql
*/

CREATE TABLE public.posts_made_albums (post_id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.posts_made_albums ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.posts_made_albums FROM PUBLIC, anon, authenticated;

-- A post's own place, as a memory's place.
CREATE FUNCTION public.post_place(p public.friend_posts) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('venue_id', p.venue_id, 'name', p.name, 'address', p.address, 'type', p.type,
    'lat', p.lat, 'lon', p.lon, 'photo_url', p.photo_url)) || jsonb_build_object('tags', to_jsonb(p.tags));
$$;
REVOKE ALL ON FUNCTION public.post_place(public.friend_posts) FROM PUBLIC, anon, authenticated;

-- SECURITY DEFINER: writes posts_made_albums, which nobody else can. friend_posts_split then moves the place and photos.
CREATE FUNCTION public.post_as_memory() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.title IS NULL THEN
    NEW.title := left(btrim(NEW.name), 80);
    NEW.stops := jsonb_build_array(public.post_place(NEW));
    INSERT INTO public.posts_made_albums (post_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.post_as_memory() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER friend_posts_as_memory BEFORE INSERT ON public.friend_posts
  FOR EACH ROW EXECUTE FUNCTION public.post_as_memory();

-- Posts made before today.
INSERT INTO public.posts_made_albums (post_id) SELECT id FROM public.friend_posts WHERE title IS NULL;
INSERT INTO public.memory_places (post_id, user_id, place)
  SELECT p.id, p.user_id, public.post_place(p) FROM public.friend_posts p WHERE p.title IS NULL ORDER BY p.created_at;
INSERT INTO public.memory_photos (post_id, user_id, photo)
  SELECT p.id, p.user_id, u.x FROM public.friend_posts p, unnest(p.photos) WITH ORDINALITY u(x, n) WHERE p.title IS NULL ORDER BY p.created_at, u.n ON CONFLICT DO NOTHING;
UPDATE public.friend_posts SET title = left(btrim(name), 80), photos = '{}' WHERE title IS NULL;
