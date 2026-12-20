-- Undo 20261228120000_ai_save_error_codes.sql. Loses only the recorded error codes.
-- Deploy app code that no longer sends error_code first, or AI Save errors stop being recorded.
ALTER TABLE public.ai_save_results DROP COLUMN IF EXISTS error_code;
