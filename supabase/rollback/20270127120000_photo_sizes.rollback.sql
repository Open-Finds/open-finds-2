-- Takes away the chosen photo sizes. The app arranges every album again; the photos stay.
DROP FUNCTION IF EXISTS public.set_photo_sizes(uuid, jsonb);
DROP FUNCTION IF EXISTS public.album_photo_sizes(uuid);
DROP TRIGGER IF EXISTS memory_photos_size ON public.memory_photos;
DROP FUNCTION IF EXISTS public.forget_photo_size();
ALTER TABLE public.memory_photos DROP COLUMN IF EXISTS size;
