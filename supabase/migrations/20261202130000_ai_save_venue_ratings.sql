/*
# AI Save results: a like or dislike on each venue

A post can name several venues, and one rating for the whole result could not say which was right and
which was wrong. `venue_ratings` holds one entry per rated venue: name, address, rating, and for a
dislike an optional reason and note. The row's own `rating`, `reason` and `note` stay (any dislike
makes the attempt a dislike), so earlier rows and the success rate keep working.

## Who can do what
Unchanged: the table's row security and grants cover the new column (own rows only; admin reads all;
nothing for `anon`).

## Limits
At most 20 entries and 20,000 characters.

Rollback: ALTER TABLE public.ai_save_results DROP COLUMN venue_ratings;
*/

ALTER TABLE public.ai_save_results
  ADD COLUMN venue_ratings jsonb
  CONSTRAINT ai_save_results_venue_ratings_shape CHECK (
    venue_ratings IS NULL OR CASE WHEN jsonb_typeof(venue_ratings) = 'array'
      THEN jsonb_array_length(venue_ratings) <= 20 AND char_length(venue_ratings::text) <= 20000
      ELSE false END
  );

COMMENT ON COLUMN public.ai_save_results.venue_ratings IS
  'The person''s like or dislike on each venue: [{name, address, rating, reason?, note?}].';
