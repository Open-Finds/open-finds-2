/*
# Venue branches (22 Dec 2026)

## venue_branches(id, words)
The "Switch branch" button on a venue's page. Returns other branches of the same business that
people have saved, in the same shape as get_public_venue, so each can be opened as its own page.

`p_words` are the business's name words, worked out in the app ("makkee", "dessert", "bar"). A
place is returned when its name contains every word; the app then checks it is the same chain
and not the same place. At most 4 words of 3-40 letters are used, LIKE wildcards are escaped,
and at most 20 places come back.

Only shared, Google-verified venues (public.venues) are returned, never anyone's own save, and,
as in suggested_venues, only places someone still has saved and never a bare street address.
SECURITY DEFINER because visitors cannot read venues. Read-only and cheap: no rate limit.

Rollback: supabase/rollback/20261231120000_venue_branches.rollback.sql
*/

CREATE FUNCTION public.venue_branches(p_id uuid, p_words text[])
RETURNS TABLE (
  id uuid, name text, address text, type text, link text,
  lat double precision, lon double precision, tags text[],
  photo_url text, is_mine boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH w AS (
    SELECT array_agg(replace(replace(replace(lower(x), '\', '\\'), '%', '\%'), '_', '\_')) AS words
    FROM (SELECT x FROM unnest(COALESCE(p_words, '{}')) AS x
          WHERE length(btrim(x)) BETWEEN 3 AND 40 LIMIT 4) t
  ),
  self AS (
    SELECT p_id AS id
    UNION SELECT s.venue_id FROM public.saved_venues s WHERE s.id = p_id AND s.venue_id IS NOT NULL
  )
  SELECT v.id, v.name, v.address,
         CASE v.category WHEN 'cafe' THEN 'food' WHEN 'nightlife' THEN 'bar' WHEN 'outdoors' THEN 'activity' ELSE v.category END,
         NULL::text, v.lat, v.lon, ARRAY['category:' || v.category],
         (SELECT s.photo_url FROM public.saved_venues s
           WHERE s.venue_id = v.id AND s.photo_url ~ '^https://lh[0-9]\.googleusercontent\.com/'
           ORDER BY s.photo_checked_at DESC NULLS LAST LIMIT 1),
         false
  FROM public.venues v, w
  WHERE w.words IS NOT NULL
    AND v.verification = 'google_verified'
    AND v.id NOT IN (SELECT id FROM self WHERE id IS NOT NULL)
    AND NOT starts_with(lower(v.address), lower(btrim(v.name)))
    AND (SELECT bool_and(lower(v.name) LIKE '%' || word || '%') FROM unnest(w.words) AS word)
    AND EXISTS (SELECT 1 FROM public.saved_venues s WHERE s.venue_id = v.id)
  ORDER BY v.name, v.id
  LIMIT 20;
$$;
REVOKE ALL ON FUNCTION public.venue_branches(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.venue_branches(uuid, text[]) TO anon, authenticated;
