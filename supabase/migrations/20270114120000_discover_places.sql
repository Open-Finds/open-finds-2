/*
# Discover: places to scroll through, with a search and a filter

Founder-approved 27 Dec 2026 (step 1 of the Discover feed). One read-only function, no table changes.

## discover_places(...)
Places near a point, a page at a time: what the caller's friends saved, and what anyone on The Unsaved saved.
SECURITY DEFINER because nobody can read another person's saved_venues. What it gives away:
  - a friend's name on a place: only an accepted friend with sharing on, and never a place they hid (as friends_activity)
  - everyone else is only a number, and a place they hid does not count
  - somewhere only a stranger saved must be Google-confirmed (as suggested_venues), so a home address never shows
  - no notes, links, collections, free-typed tags, dates or saved venue ids
A friend's place that Google has not confirmed comes back with no place_id and a one-way key.
`p_tags` with `p_words`: places with one of the tags, or with the words in their name. `p_words` alone: a name with a word
starting like that. `p_mine`: places the caller has too. Nearest first, with friends and savers counting as closer.
Read-only and cheap, so no rate limit (repository rule).

Rollback: supabase/rollback/20270114120000_discover_places.rollback.sql
*/

CREATE FUNCTION public.discover_places(
  p_lat double precision, p_lon double precision,
  p_categories text[] DEFAULT NULL, p_tags text[] DEFAULT NULL, p_words text DEFAULT NULL,
  p_friends boolean DEFAULT false, p_mine boolean DEFAULT false, p_km double precision DEFAULT NULL,
  p_skip integer DEFAULT 0, p_limit integer DEFAULT 20)
RETURNS TABLE (
  key uuid, place_id uuid, name text, address text, type text, category text, lat double precision, lon double precision,
  tags text[], photo_url text, savers integer, friends jsonb, is_mine boolean, total integer
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH asked AS (
    SELECT btrim(lower(regexp_replace(regexp_replace(normalize(left(COALESCE(p_words, ''), 100), NFD), '[\u0300-\u036f]', '', 'g'), '[[:punct:][:space:]]+', ' ', 'g'))) AS words
  ), friend AS (
    SELECT p.id, p.display_name::text AS display_name
      FROM public.friendships f
      JOIN public.profiles p ON p.id = CASE WHEN f.requester_id = auth.uid() THEN f.addressee_id ELSE f.requester_id END
      JOIN public.activity_sharing a ON a.user_id = p.id AND a.sharing
     WHERE f.status = 'accepted' AND auth.uid() IN (f.requester_id, f.addressee_id)
  ), save AS (
    SELECT COALESCE(v.id, md5(lower(btrim(s.name)) || '|' || lower(btrim(s.address)))::uuid) AS key, v.id AS vid,
           COALESCE(v.name, s.name::text) AS name, COALESCE(v.address, s.address::text) AS address,
           COALESCE(v.lat, s.lat::double precision) AS lat, COALESCE(v.lon, s.lon::double precision) AS lon,
           COALESCE(v.category,
             (SELECT substr(t, 10) FROM unnest(s.tags) t
               WHERE t IN ('category:food','category:dessert','category:cafe','category:bar','category:nightlife','category:activity','category:outdoors') LIMIT 1),
             CASE WHEN s.type::text IN ('food', 'dessert', 'bar') THEN s.type::text ELSE 'activity' END) AS category,
           s.tags, s.photo_url, s.photo_checked_at, s.user_id, s.visited, COALESCE(s.visited_at, s.created_at) AS at,
           friend.id AS friend_id, friend.display_name
      FROM public.saved_venues s
      LEFT JOIN friend ON friend.id::text = s.user_id
      LEFT JOIN public.venues v ON v.id = s.venue_id AND v.verification = 'google_verified'
     WHERE auth.uid() IS NOT NULL
       AND p_lat BETWEEN -90 AND 90 AND p_lon BETWEEN -180 AND 180
       AND NOT s.activity_hidden
       AND s.user_id <> auth.uid()::text
       AND (v.id IS NOT NULL OR friend.id IS NOT NULL)
       AND COALESCE(v.lat, s.lat::double precision) BETWEEN p_lat - 1 AND p_lat + 1
  ), place AS (
    SELECT s.key, (array_agg(s.vid))[1] AS vid,
           (array_agg(s.name ORDER BY s.at DESC))[1] AS name, (array_agg(s.address ORDER BY s.at DESC))[1] AS address,
           (array_agg(s.lat ORDER BY s.at DESC))[1] AS lat, (array_agg(s.lon ORDER BY s.at DESC))[1] AS lon,
           (array_agg(s.category ORDER BY s.at DESC))[1] AS category,
           count(DISTINCT s.user_id)::integer AS savers, count(DISTINCT s.friend_id)::integer AS friend_count,
           (array_agg(s.photo_url ORDER BY s.photo_checked_at DESC NULLS LAST)
             FILTER (WHERE s.photo_url ~ '^https://lh[0-9]\.googleusercontent\.com/'))[1] AS photo_url
      FROM save s
     GROUP BY s.key
  ), found AS (
    SELECT p.*, t.tags,
           6371 * 2 * asin(least(1, sqrt(power(sin(radians(p.lat - p_lat) / 2), 2)
             + cos(radians(p_lat)) * cos(radians(p.lat)) * power(sin(radians(p.lon - p_lon) / 2), 2)))) AS km,
           ' ' || lower(regexp_replace(regexp_replace(normalize(p.name, NFD), '[\u0300-\u036f]', '', 'g'), '[[:punct:][:space:]]+', ' ', 'g')) || ' ' AS plain,
           EXISTS (SELECT 1 FROM public.saved_venues m
                    WHERE m.user_id = auth.uid()::text
                      AND (m.venue_id = p.vid OR (lower(btrim(m.name)) = lower(btrim(p.name)) AND lower(btrim(m.address)) = lower(btrim(p.address))))) AS is_mine
      FROM place p
      CROSS JOIN LATERAL (
        SELECT ARRAY(SELECT DISTINCT g FROM save s, unnest(s.tags) g
                      WHERE s.key = p.key AND g ~ '^(cuisine|specialty|attribute):[a-z_]+$' ORDER BY g) AS tags) t
     WHERE NOT starts_with(lower(p.address), lower(btrim(p.name)))
  ), fits AS (
    SELECT f.* FROM found f, asked
     WHERE f.km <= least(COALESCE(p_km, 100), 100)
       AND (p_mine OR NOT f.is_mine)
       AND (NOT p_friends OR f.friend_count > 0)
       AND (p_categories IS NULL OR f.category = ANY (p_categories))
       AND CASE WHEN p_tags IS NOT NULL THEN f.tags && p_tags OR (asked.words <> '' AND strpos(f.plain, ' ' || asked.words || ' ') > 0)
                WHEN asked.words <> '' THEN strpos(f.plain, ' ' || asked.words) > 0
                ELSE true END
  )
  SELECT f.key, f.vid, f.name, f.address,
         CASE f.category WHEN 'cafe' THEN 'food' WHEN 'nightlife' THEN 'bar' WHEN 'outdoors' THEN 'activity' ELSE f.category END,
         f.category, f.lat, f.lon, f.tags || ('category:' || f.category), f.photo_url, f.savers,
         COALESCE((SELECT jsonb_agg(jsonb_build_object('id', w.friend_id, 'name', w.display_name, 'visited', w.visited) ORDER BY w.at DESC, w.friend_id)
                     FROM (SELECT DISTINCT ON (s.friend_id) s.friend_id, s.display_name, s.visited, s.at FROM save s
                            WHERE s.key = f.key AND s.friend_id IS NOT NULL ORDER BY s.friend_id, s.visited DESC, s.at DESC) w), '[]'::jsonb),
         f.is_mine, (count(*) OVER ())::integer
    FROM fits f
   ORDER BY (f.km + 0.3) / (1 + 2 * least(f.friend_count, 3) + least(ln(1 + f.savers), 2)), f.key
  OFFSET greatest(COALESCE(p_skip, 0), 0)
   LIMIT least(greatest(COALESCE(p_limit, 20), 1), 30);
$$;
REVOKE ALL ON FUNCTION public.discover_places(double precision, double precision, text[], text[], text, boolean, boolean, double precision, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discover_places(double precision, double precision, text[], text[], text, boolean, boolean, double precision, integer, integer) TO authenticated;
