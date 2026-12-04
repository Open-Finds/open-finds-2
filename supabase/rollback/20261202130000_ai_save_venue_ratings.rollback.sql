-- Undo 20261202130000_ai_save_venue_ratings.sql. Loses only the per-venue likes and dislikes.
-- Deploy app code that no longer sends venue_ratings first, or AI Save results stop being recorded.
ALTER TABLE public.ai_save_results
  DROP COLUMN IF EXISTS venue_ratings;
