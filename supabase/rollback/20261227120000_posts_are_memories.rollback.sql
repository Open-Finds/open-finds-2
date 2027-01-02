-- Rollback for 20261227120000_posts_are_memories.sql. The posts turned into memories become posts about one place again,
-- with their maker's first 8 photos; videos, other people's photos and anyone added to them go.
DROP TRIGGER friend_posts_as_memory ON public.friend_posts;
DROP FUNCTION public.post_as_memory();
UPDATE public.friend_posts p SET title = NULL, stops = '[]',
  body = CASE WHEN btrim(p.body) = '' THEN p.name ELSE p.body END,
  photos = ARRAY(SELECT x.photo FROM public.memory_photos x WHERE x.post_id = p.id AND x.user_id = p.user_id AND x.photo LIKE '%.jpg' ORDER BY x.nr LIMIT 8)
 WHERE p.id IN (SELECT post_id FROM public.posts_made_albums);
DELETE FROM public.memory_places WHERE post_id IN (SELECT post_id FROM public.posts_made_albums);
DELETE FROM public.memory_photos WHERE post_id IN (SELECT post_id FROM public.posts_made_albums);
DELETE FROM public.memory_members WHERE post_id IN (SELECT post_id FROM public.posts_made_albums);
DROP FUNCTION public.post_place(public.friend_posts);
DROP TABLE public.posts_made_albums;
