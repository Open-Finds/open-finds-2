-- ROLLBACK for supabase/migrations/20261203150000_venues_for_names.sql
-- Removes the name lookup and the two result columns. AI Save then checks Google for every venue the AI
-- reads, as before. The two columns only hold counts for measuring; dropping them loses those counts.
-- Safe to run twice. Deploy an app without the lookup first, or AI Save logs a failed lookup and carries on.

DROP FUNCTION IF EXISTS public.venues_for_names(jsonb);
DROP FUNCTION IF EXISTS public.venue_place_matches(text, text, text);
DROP FUNCTION IF EXISTS public.venue_place_key(text);
DROP FUNCTION IF EXISTS public.venue_branch_key(text, text);
DROP FUNCTION IF EXISTS public.venue_name_key(text);
DROP FUNCTION IF EXISTS public.venue_words(text);
ALTER TABLE public.ai_save_results DROP COLUMN IF EXISTS from_our_venues, DROP COLUMN IF EXISTS used_web_search;
