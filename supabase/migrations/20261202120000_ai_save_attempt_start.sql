/*
# AI Save results: every attempt, from the moment it starts

Until now a result row was written only when the person saved a venue or tapped 👍 / 👎, so an attempt that
found nothing (and was closed) left no trace and the success rate looked better than it is. The app now writes
the row as soon as a search starts (outcome `not_saved`), then fills in what the search found. Two columns:

- `search_outcome`: what the search itself ended with, before the person did anything:
  `found` (a venue, several venues or Google choices), `no_caption` (the post gave nothing to read),
  `not_found` (read, but no venue in it), `service_problem` (a service failed), `limit` (a usage limit),
  `already_saved` (the link was saved before). Empty while the search is running, or if it was cut off.
- `used_screenshots`: the person went on to save from screenshots in the same attempt.

Access is unchanged: the table's row security and grants (20261125120000, 20261125120100) cover new columns.
The existing 300 rows per person per day cap still applies.

Rollback: supabase/rollback/20261202120000_ai_save_attempt_start.rollback.sql
*/

ALTER TABLE public.ai_save_results
  ADD COLUMN search_outcome text CHECK (search_outcome IS NULL OR search_outcome IN
    ('found', 'no_caption', 'not_found', 'service_problem', 'limit', 'already_saved')),
  ADD COLUMN used_screenshots boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.ai_save_results.search_outcome IS 'What the search ended with, before the person did anything. Empty while running or if cut off.';
COMMENT ON COLUMN public.ai_save_results.used_screenshots IS 'The person saved from screenshots in this attempt.';
