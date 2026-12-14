-- Undo 20261201120000_ai_save_corrections.sql. Loses only the recorded AI answers and saved addresses.
-- Deploy app code that no longer sends these fields first, or AI Save results stop being recorded.
ALTER TABLE public.ai_save_results
  DROP COLUMN IF EXISTS ai_venue_name,
  DROP COLUMN IF EXISTS ai_venue_address,
  DROP COLUMN IF EXISTS venue_address;
