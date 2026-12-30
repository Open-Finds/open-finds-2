-- Undoes 20270123120000_short_place_links.sql. Short links already sent stop working; long ones are not affected.
DROP FUNCTION public.short_place_link(uuid, text), public.open_place_link(text), public.google_place_id_of(uuid);
DROP TABLE public.place_links;
