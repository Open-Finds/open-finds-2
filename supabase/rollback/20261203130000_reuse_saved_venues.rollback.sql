-- ROLLBACK for supabase/migrations/20261203130000_reuse_saved_venues.sql
-- Removes the shared lookup and the save-by-venue function. Saves already made through them stay
-- (they are ordinary linked saves). Safe to run twice.

DROP FUNCTION IF EXISTS public.save_known_venue(uuid, text, text);
DROP FUNCTION IF EXISTS public.known_venues_for_link(text);
DROP INDEX IF EXISTS public.saved_venue_links_link_key_idx;
