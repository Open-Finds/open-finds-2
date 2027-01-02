-- ROLLBACK for supabase/migrations/20261203140000_venue_handles.sql
-- Removes the remembered venue accounts and their functions. Nothing else depends on them:
-- AI Save then asks the AI for every post it has not seen before. Safe to run twice.

DROP FUNCTION IF EXISTS public.venues_for_handles(text[]);
DROP FUNCTION IF EXISTS public.remember_venue_handles(uuid, text[]);
DROP FUNCTION IF EXISTS public.clean_handle(text);
DROP FUNCTION IF EXISTS public.handle_name_key(text);
DROP TABLE IF EXISTS public.venue_handles;
