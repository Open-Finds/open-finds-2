/*
# AI Save results: the error code the person saw

When AI Save cannot finish, the app now shows a short code with the message ("Code: SIGNED-OUT"), so the person can
tell us and we can look the attempt up. `error_code` keeps the last code shown in that attempt; empty when nothing
went wrong. Codes are short upper-case words with hyphens (the list lives in src/lib/aiSaveErrors.ts), never text
from a post.

Access is unchanged: the table's row security and grants (20261125120000, 20261125120100) cover the new column.
The existing 300 rows per person per day cap still applies.

Rollback: supabase/rollback/20261228120000_ai_save_error_codes.rollback.sql
*/

ALTER TABLE public.ai_save_results
  ADD COLUMN error_code text CHECK (error_code IS NULL OR error_code ~ '^[A-Z][A-Z0-9-]{1,31}$');

COMMENT ON COLUMN public.ai_save_results.error_code IS
  'The last error code AI Save showed in this attempt (for example SIGNED-OUT). Empty when nothing went wrong.';
