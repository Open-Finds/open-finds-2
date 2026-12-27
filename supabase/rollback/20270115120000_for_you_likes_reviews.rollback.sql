-- Undoes 20270115120000_for_you_likes_reviews.sql. Likes, reviews and what people hid are lost. Files in review-photos, and the
-- empty bucket, are removed by hand in Storage. The app goes back to a version before 1.46.0 first: discover_places is still there.
DROP POLICY IF EXISTS review_photos_select ON storage.objects;
DROP POLICY IF EXISTS review_photos_insert ON storage.objects;
DROP POLICY IF EXISTS review_photos_delete ON storage.objects;
DROP FUNCTION IF EXISTS public.for_you_places(double precision, double precision, text[], text[], text, text[], boolean, double precision, uuid[], integer);
DROP FUNCTION IF EXISTS public.place_social(uuid), public.place_review_list(uuid), public.set_place_liked(uuid, boolean), public.set_place_hidden(uuid, boolean),
  public.save_place_review(uuid, integer, text, text[]), public.delete_place_review(uuid), public.report_place_review(uuid), public.set_reviewer_blocked(uuid, boolean),
  public.reviews_to_check(), public.settle_review_photo(uuid, text, boolean), public.settle_review_report(uuid, boolean),
  public.can_see_review_photo(text), public.review_photo_taken(text), public.shared_place(uuid), public.diets_in(text[]);
DROP TABLE IF EXISTS public.feed_tastes, public.review_blocks, public.place_review_reports, public.place_reviews, public.place_hides, public.place_likes;
DELETE FROM public.notifications WHERE type = 'review_photos';
