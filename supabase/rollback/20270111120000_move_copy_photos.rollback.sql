-- Photos already moved or copied stay where they are.
DROP FUNCTION IF EXISTS public.copy_album_photos(uuid[], text[], uuid);
DROP FUNCTION IF EXISTS public.move_album_photos(uuid[], uuid);
DROP FUNCTION IF EXISTS public.place_in_album(uuid, jsonb);
