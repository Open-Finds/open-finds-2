-- Rollback for 20270105120000_album_order_ranking.sql. Rankings are lost; photos keep the order they have now.
DROP FUNCTION public.album_ranking(uuid);
DROP FUNCTION public.set_album_ranking(uuid, boolean, jsonb);
DROP FUNCTION public.set_album_order(uuid, uuid[]);
ALTER TABLE public.memory_places DROP COLUMN rank, DROP COLUMN tier;
ALTER TABLE public.friend_posts DROP COLUMN ranked;
ALTER TABLE public.memory_photos ALTER COLUMN nr SET GENERATED ALWAYS;
