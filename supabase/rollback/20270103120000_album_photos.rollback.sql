-- Rollback for 20270103120000_album_photos.sql. Hearts on photos, when and where each was taken, and which plan an album is
-- from are lost; the albums, photos and comments stay.
DROP FUNCTION public.plans_without_album(date);
DROP FUNCTION public.set_album_plan(uuid, uuid);
DROP FUNCTION public.set_photo_liked(uuid, boolean);
DROP FUNCTION public.move_album_photo(uuid, uuid);
DROP FUNCTION public.describe_album_photos(text[], timestamptz[], uuid);
DROP FUNCTION public.album_facts();
DROP FUNCTION public.album_photos(uuid, integer, integer);
DROP TABLE public.memory_photo_likes;
ALTER TABLE public.friend_posts DROP COLUMN plan_id;
ALTER TABLE public.memory_photos DROP COLUMN place_id, DROP COLUMN taken_at;
