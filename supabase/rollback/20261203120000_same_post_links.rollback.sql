-- ROLLBACK for supabase/migrations/20261203120000_same_post_links.sql
-- Puts back venue_link_key as in 20261129120000 (the Instagram path compared as written) and works the
-- stored keys out again. Later copies of a post that the migration removed are not brought back
-- (they were the same post as the link that was kept). Safe to run twice.

CREATE OR REPLACE FUNCTION public.venue_link_key(p_link text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
DECLARE
  rest text := regexp_replace(split_part(btrim(p_link), '#', 1), '^https?://(www\.|m\.)?', '', 'i');
  host text := lower(split_part(rest, '/', 1));
  path text := substr(rest, char_length(split_part(rest, '/', 1)) + 1);
BEGIN
  IF host ~ '(^|\.)(instagram\.com|tiktok\.com)$' THEN
    path := split_part(path, '?', 1);
  END IF;
  RETURN host || rtrim(path, '/');
END;
$$;

ALTER TABLE public.saved_venue_links DISABLE TRIGGER saved_venue_links_guard;
UPDATE public.saved_venue_links SET link = link;
ALTER TABLE public.saved_venue_links ENABLE TRIGGER saved_venue_links_guard;
