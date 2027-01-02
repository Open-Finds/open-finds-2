/*
# "You might also like": similar venues nearby

Founder-approved 11 Dec 2026. Suggests Google-confirmed venues that people on The Unsaved have
saved: same category, within 10 km, nearest first. Works signed out, because the public venue
page does.

## suggested_venues(lat, lon, category)
Up to 12 venues, in the same shape as get_public_venue. The app sends a position rounded to about
1 km; it is used for this query only and never stored.

## get_public_venue(id)
As before, and now also answers for a shared venue's own id (`venues.id`), so a suggestion has a
page that can be opened and shared. A saved venue's id behaves exactly as it did.

SECURITY DEFINER because visitors cannot read either table. Only public facts about the place come
back: never who saved it, how many people did, notes, ratings or source links. A place nobody has
saved any more is not suggested, and neither is a bare street address (Google's name for it is its
address), since that could be someone's home. Read-only and cheap, so no rate limit (repository rule).

Rollback: supabase/rollback/20261211120000_suggested_venues.rollback.sql
*/

CREATE FUNCTION public.suggested_venues(p_lat double precision, p_lon double precision, p_category text)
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
      AND v.lat BETWEEN p_lat - 0.1 AND p_lat + 0.1
      AND NOT starts_with(lower(v.address), lower(btrim(v.name)))
      AND EXISTS (SELECT 1 FROM public.saved_venues s WHERE s.venue_id = v.id)
  ) n
  WHERE n.km <= 10
  ORDER BY n.km, n.id
  LIMIT 12;
$$;
REVOKE ALL ON FUNCTION public.suggested_venues(double precision, double precision, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.suggested_venues(double precision, double precision, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_venue(p_id uuid)
RETURNS TABLE (
  id uuid, name text, address text, type text, link text,
  lat double precision, lon double precision, tags text[],
  photo_url text, is_mine boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT v.id, v.name, v.address, v.type::text, v.link,
         v.lat::double precision, v.lon::double precision,
         ARRAY(SELECT t FROM unnest(COALESCE(v.tags, '{}')) AS t
               WHERE t ~ '^(category|cuisine|specialty|attribute):'),
         v.photo_url,
         (auth.uid() IS NOT NULL AND v.user_id = auth.uid()::text)
  FROM saved_venues v
  WHERE v.id = p_id
  UNION ALL
  SELECT v.id, v.name, v.address,
         CASE v.category WHEN 'cafe' THEN 'food' WHEN 'nightlife' THEN 'bar' WHEN 'outdoors' THEN 'activity' ELSE v.category END,
         NULL::text, v.lat, v.lon, ARRAY['category:' || v.category],
         (SELECT s.photo_url FROM saved_venues s
           WHERE s.venue_id = v.id AND s.photo_url ~ '^https://lh[0-9]\.googleusercontent\.com/'
           ORDER BY s.photo_checked_at DESC NULLS LAST LIMIT 1),
         false
  FROM venues v
  WHERE v.id = p_id AND v.verification = 'google_verified'
    AND NOT starts_with(lower(v.address), lower(btrim(v.name)))
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_public_venue(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_venue(uuid) TO anon, authenticated;
