/*
# "You might also like": the closest, however far

Founder, 11 Dec 2026, after 20261211120000_suggested_venues: no 10 km limit. The closest venues of the
same category show with their distance, and the app rotates through them. 100 km is only a safety net
(nobody in Perth is shown Sydney). Up to 20 come back: the app keeps 12 once the venue being viewed and
the person's own saves are taken out. Everything else is unchanged (see that migration).

Rollback: supabase/rollback/20261211130000_suggested_venues_no_limit.rollback.sql
*/

CREATE OR REPLACE FUNCTION public.suggested_venues(p_lat double precision, p_lon double precision, p_category text)
RETURNS TABLE (
  id uuid, name text, address text, type text, link text,
  lat double precision, lon double precision, tags text[],
  photo_url text, is_mine boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT n.id, n.name, n.address,
         CASE n.category WHEN 'cafe' THEN 'food' WHEN 'nightlife' THEN 'bar' WHEN 'outdoors' THEN 'activity' ELSE n.category END,
         NULL::text, n.lat, n.lon, ARRAY['category:' || n.category],
         (SELECT s.photo_url FROM public.saved_venues s
           WHERE s.venue_id = n.id AND s.photo_url ~ '^https://lh[0-9]\.googleusercontent\.com/'
           ORDER BY s.photo_checked_at DESC NULLS LAST LIMIT 1),
         false
  FROM (
    SELECT v.*, 6371 * 2 * asin(least(1, sqrt(
             power(sin(radians(v.lat - p_lat) / 2), 2)
             + cos(radians(p_lat)) * cos(radians(v.lat)) * power(sin(radians(v.lon - p_lon) / 2), 2)))) AS km
    FROM public.venues v
    WHERE p_lat BETWEEN -90 AND 90 AND p_lon BETWEEN -180 AND 180
      AND v.category = p_category
      AND v.verification = 'google_verified'
      AND v.lat BETWEEN p_lat - 1 AND p_lat + 1
      AND NOT starts_with(lower(v.address), lower(btrim(v.name)))
      AND EXISTS (SELECT 1 FROM public.saved_venues s WHERE s.venue_id = v.id)
  ) n
  WHERE n.km <= 100
  ORDER BY n.km, n.id
  LIMIT 20;
$$;
