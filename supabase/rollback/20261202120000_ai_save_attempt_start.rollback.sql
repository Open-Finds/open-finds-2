-- Undo 20261202120000_ai_save_attempt_start.sql. Loses only the search outcomes and the screenshot flag.
-- Deploy app code that no longer sends these fields first, or AI Save results stop being recorded.
ALTER TABLE public.ai_save_results
  DROP COLUMN IF EXISTS search_outcome,
  DROP COLUMN IF EXISTS used_screenshots;
