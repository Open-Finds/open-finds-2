/*
# AI Save results: what the AI said, and what the person saved

A result row already records *that* the person edited AI Save's answer, but not what they changed it to,
so a failure could not be studied or turned into a test case. Three optional columns fix that:

- `ai_venue_name`, `ai_venue_address`: AI Save's first answer for the post, before any change by the person.
- `venue_address`: the address the person saved (`venue_name` already holds the saved name).

Venue names and addresses only; the post's caption is still never stored. Existing rows keep these empty.
Access is unchanged: the table's row security and grants (20261125120000, 20261125120100) cover new columns.

Rollback: supabase/rollback/20261201120000_ai_save_corrections.rollback.sql
*/

ALTER TABLE public.ai_save_results
  ADD COLUMN ai_venue_name text CHECK (ai_venue_name IS NULL OR char_length(ai_venue_name) <= 200),
  ADD COLUMN ai_venue_address text CHECK (ai_venue_address IS NULL OR char_length(ai_venue_address) <= 500),
  ADD COLUMN venue_address text CHECK (venue_address IS NULL OR char_length(venue_address) <= 500);

COMMENT ON COLUMN public.ai_save_results.ai_venue_name IS 'AI Save''s first answer (name), before the person changed anything.';
COMMENT ON COLUMN public.ai_save_results.ai_venue_address IS 'AI Save''s first answer (address), before the person changed anything.';
COMMENT ON COLUMN public.ai_save_results.venue_address IS 'The address the person saved.';
