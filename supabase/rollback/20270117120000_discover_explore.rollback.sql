-- Undoes 20270117120000_discover_explore.sql. Reports, admins' choices and the photographers' names go; saves, reviews and photos stay.
-- The app goes back to a version before 1.48.0 first, and save-verified-venue and venue-photo to theirs.
DO $$
DECLARE c record; body text;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('mates_album_news()', 'WHERE p.title IS NOT NULL AND p.ranked', 'WHERE a.at > now() - interval ''30 days'' AND p.title IS NOT NULL AND p.ranked'),
    ('mates_album_news()', 'WHERE p.title IS NOT NULL', 'WHERE c.created_at > now() - interval ''30 days'' AND p.title IS NOT NULL'),
    ('suggested_venues(double precision, double precision, text)', ' AND NOT v.not_for_discover', ''),
    ('save_verified_venue(uuid, jsonb, jsonb)', ', not_for_discover)', ')'),
    ('save_verified_venue(uuid, jsonb, jsonb)', ', (p_place->>''not_for_discover'') IS NOT DISTINCT FROM ''true'')', ')'),
    ('save_verified_venue(uuid, jsonb, jsonb)', E'    category = CASE WHEN p_place->>''category_from'' = ''google'' AND NOT public.venues.category_checked THEN excluded.category ELSE public.venues.category END,\n', '')
  ) x(fn, was, becomes) LOOP
    body := pg_catalog.pg_get_functiondef(('public.' || c.fn)::regprocedure);
    IF strpos(body, c.was) = 0 THEN RAISE EXCEPTION 'Expected "%" in %', c.was, c.fn; END IF;
    EXECUTE replace(body, c.was, c.becomes);
  END LOOP;
END $$;
DROP FUNCTION public.for_you_places(double precision, double precision, text[], text[], text, text[], boolean, double precision, uuid[], integer, uuid[]), public.report_place(uuid, text), public.places_to_check(), public.settle_place(uuid, boolean, text);
DROP TABLE public.place_reports, public.place_photos;
ALTER TABLE public.venues DROP COLUMN not_for_discover, DROP COLUMN category_checked;

CREATE FUNCTION public.for_you_places(
  p_lat double precision, p_lon double precision,
  p_categories text[] DEFAULT NULL, p_tags text[] DEFAULT NULL, p_words text DEFAULT NULL, p_diets text[] DEFAULT NULL,
  p_mine boolean DEFAULT false, p_km double precision DEFAULT NULL, p_shown uuid[] DEFAULT NULL, p_limit integer DEFAULT 20)
RETURNS TABLE (
  place_id uuid, name text, address text, type text, category text, lat double precision, lon double precision,
  tags text[], diets text[], photo_url text, savers integer, likes integer, liked boolean, reviews integer, stars numeric,
  because text, is_mine boolean, total integer
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = ''
AS $$
  WITH asked AS (
    SELECT btrim(lower(regexp_replace(regexp_replace(normalize(left(COALESCE(p_words, ''), 100), NFD), '[\u0300-\u036f]', '', 'g'), '[[:punct:][:space:]]+', ' ', 'g'))) AS words
  ), me AS (
    SELECT COALESCE((SELECT t.avoid FROM public.feed_tastes t WHERE t.user_id = auth.uid()), '{}') AS avoid,
           COALESCE((SELECT p.dietary_preferences::text[] FROM public.profiles p WHERE p.id = auth.uid()), '{}') AS needs
  ), clash AS (
    -- Only what is plain from the kind of food itself. Anything less certain is left to them.
    SELECT n.need, c.tag FROM me, unnest(me.needs) n(need)
      JOIN (VALUES ('vegan', 'specialty:steak'), ('vegan', 'specialty:bbq'), ('vegan', 'specialty:korean_bbq'), ('vegan', 'specialty:seafood'),
                   ('vegetarian', 'specialty:steak'), ('vegetarian', 'specialty:bbq'), ('vegetarian', 'specialty:korean_bbq'), ('vegetarian', 'specialty:seafood'),
                   ('pescatarian', 'specialty:steak'), ('pescatarian', 'specialty:bbq'), ('pescatarian', 'specialty:korean_bbq'),
                   ('shellfish-allergy', 'specialty:seafood')) c(need, tag) ON c.need = n.need
  ), hint AS (
    SELECT s.venue_id, s.tags, NULL::text AS category,
           (1 + CASE WHEN s.visited THEN 0.5 ELSE 0 END + CASE WHEN s.rating >= 4 THEN 1 WHEN s.rating <= 2 THEN -2 ELSE 0 END)::double precision AS w, s.created_at AS at,
           CASE WHEN s.type::text IN ('food', 'dessert', 'bar') THEN s.type::text ELSE 'activity' END AS plain_type
      FROM public.saved_venues s WHERE s.user_id = auth.uid()::text
    UNION ALL SELECT l.place_id, NULL, NULL, 1.5, l.created_at, NULL FROM public.place_likes l WHERE l.user_id = auth.uid()
    UNION ALL SELECT r.place_id, NULL, NULL, r.stars - 3, r.updated_at, NULL FROM public.place_reviews r WHERE r.user_id = auth.uid()
    UNION ALL SELECT h.place_id, NULL, NULL, -1.5, h.created_at, NULL FROM public.place_hides h WHERE h.user_id = auth.uid()
  ), weighed AS (
    SELECT h.w * power(0.5, greatest(extract(epoch FROM now() - h.at) / 86400, 0) / 180) AS w,
           ARRAY(SELECT DISTINCT g FROM (
             SELECT unnest(h.tags) UNION ALL SELECT unnest(s.tags) FROM public.saved_venues s WHERE h.tags IS NULL AND s.venue_id = h.venue_id AND NOT s.activity_hidden) x(g)
              WHERE g ~ '^(cuisine|specialty|attribute):[a-z_]+$')
             || ('category:' || COALESCE(v.category, (SELECT substr(t, 10) FROM unnest(h.tags) t WHERE t ~ '^category:[a-z]+$' LIMIT 1), h.plain_type)) AS tags
      FROM hint h LEFT JOIN public.venues v ON v.id = h.venue_id
  ), taste AS (
    SELECT t.tag, sum(x.w) / (4 + (SELECT sum(abs(w)) FROM weighed)) AS w, count(*) FILTER (WHERE x.w > 0) AS times
      FROM weighed x, unnest(x.tags) t(tag) WHERE t.tag IS NOT NULL GROUP BY t.tag
  ), save AS (
    SELECT v.id, s.tags, s.photo_url, s.photo_checked_at, s.user_id
      FROM public.venues v JOIN public.saved_venues s ON s.venue_id = v.id
     WHERE auth.uid() IS NOT NULL AND p_lat BETWEEN -90 AND 90 AND p_lon BETWEEN -180 AND 180
       AND v.verification = 'google_verified' AND v.lat BETWEEN p_lat - 1 AND p_lat + 1
       AND NOT starts_with(lower(v.address), lower(btrim(v.name)))
       AND NOT s.activity_hidden AND s.user_id <> auth.uid()::text
  ), place AS (
    SELECT s.id, count(DISTINCT s.user_id)::integer AS savers,
           (array_agg(s.photo_url ORDER BY s.photo_checked_at DESC NULLS LAST) FILTER (WHERE s.photo_url ~ '^https://(lh[0-9]\.googleusercontent\.com|(wfrlkifdlgmlbffumglt|crpkzysdtnoomzimibhe)\.supabase\.co/storage/v1/object/public/place-photos)/'))[1] AS photo_url
      FROM save s GROUP BY s.id
  ), found AS (
    SELECT v.id, v.name, v.address, v.category, v.lat, v.lon, p.savers, p.photo_url,
           6371 * 2 * asin(least(1, sqrt(power(sin(radians(v.lat - p_lat) / 2), 2)
             + cos(radians(p_lat)) * cos(radians(v.lat)) * power(sin(radians(v.lon - p_lon) / 2), 2)))) AS km,
           ' ' || lower(regexp_replace(regexp_replace(normalize(v.name, NFD), '[\u0300-\u036f]', '', 'g'), '[[:punct:][:space:]]+', ' ', 'g')) || ' ' AS plain,
           ARRAY(SELECT DISTINCT g FROM save s, unnest(s.tags) g WHERE s.id = v.id AND g ~ '^(cuisine|specialty|attribute):[a-z_]+$' ORDER BY g) || ('category:' || v.category) AS tags,
           public.diets_in(ARRAY(SELECT g FROM save s, unnest(s.tags) g WHERE s.id = v.id)) AS diets,
           EXISTS (SELECT 1 FROM public.saved_venues m WHERE m.user_id = auth.uid()::text
                    AND (m.venue_id = v.id OR (lower(btrim(m.name)) = lower(btrim(v.name)) AND lower(btrim(m.address)) = lower(btrim(v.address))))) AS is_mine
      FROM place p JOIN public.venues v ON v.id = p.id
  ), fits AS (
    SELECT f.* FROM found f, asked, me
     WHERE f.km <= least(COALESCE(p_km, 100), 100)
       AND (p_mine OR NOT f.is_mine)
       AND (p_categories IS NULL OR f.category = ANY (p_categories))
       AND (p_diets IS NULL OR f.diets @> p_diets)
       AND CASE WHEN p_tags IS NOT NULL THEN f.tags && p_tags OR (asked.words <> '' AND strpos(f.plain, ' ' || asked.words || ' ') > 0)
                WHEN asked.words <> '' THEN strpos(f.plain, ' ' || asked.words) > 0
                ELSE true END
       -- What they never want stays out, unless they looked for it by name.
       AND (p_tags IS NOT NULL OR asked.words <> '' OR (
             NOT EXISTS (SELECT 1 FROM public.place_hides h WHERE h.user_id = auth.uid() AND h.place_id = f.id)
             AND NOT EXISTS (SELECT 1 FROM unnest(me.avoid) a WHERE a = ANY (f.tags) AND NOT (p_categories IS NOT NULL AND a = 'category:' || f.category))
             AND NOT EXISTS (SELECT 1 FROM clash c WHERE c.tag = ANY (f.tags) AND NOT c.need = ANY (f.diets))))
  ), counted AS (
    SELECT f.*, (SELECT count(*)::integer FROM fits) AS total,
           (SELECT count(*)::integer FROM public.place_likes l WHERE l.place_id = f.id) AS likes,
           EXISTS (SELECT 1 FROM public.place_likes l WHERE l.place_id = f.id AND l.user_id = auth.uid()) AS liked,
           r.reviews, r.points, COALESCE(k.w, 0) AS kind_w, least(COALESCE(g.w, 0), 1) AS tags_w,
           CASE WHEN g.top_w >= 0.12 THEN g.top WHEN k.w >= 0.2 AND k.times > 1 THEN k.tag END AS because
      FROM fits f
      LEFT JOIN taste k ON k.tag = 'category:' || f.category
      CROSS JOIN LATERAL (SELECT count(*)::integer AS reviews, COALESCE(sum(x.stars), 0) AS points FROM public.place_reviews x WHERE x.place_id = f.id) r
      CROSS JOIN LATERAL (
        SELECT sum(t.w) AS w, (array_agg(t.tag ORDER BY t.w DESC, t.tag) FILTER (WHERE t.times > 1))[1] AS top, max(t.w) FILTER (WHERE t.times > 1) AS top_w
          FROM taste t WHERE t.tag = ANY (f.tags) AND t.tag NOT LIKE 'category:%') g
     WHERE p_shown IS NULL OR NOT f.id = ANY (p_shown)
  ), scored AS (
    SELECT c.*, 3 * c.kind_w + 6 * c.tags_w
           + CASE WHEN c.diets && me.needs THEN 1 ELSE 0 END
           + 0.5 * ln(1 + c.savers) + 0.4 * ln(1 + c.likes) + 0.6 * ((c.points + 10.5) / (c.reviews + 3) - 3.5)
           + CASE WHEN c.photo_url IS NULL THEN 0 ELSE 0.3 END
           - 1.1 * ln(1 + c.km / 2)
           + 0.6 * (get_byte(decode(md5(c.id::text || auth.uid()::text || current_date::text), 'hex'), 0) / 255.0) AS score
      FROM counted c, me
  ), varied AS (
    SELECT s.*, s.score - 0.25 * least(row_number() OVER (PARTITION BY s.category ORDER BY s.score DESC, s.id) - 1, 12) AS place_in_line FROM scored s
  )
  SELECT v.id, v.name, v.address,
         CASE v.category WHEN 'cafe' THEN 'food' WHEN 'nightlife' THEN 'bar' WHEN 'outdoors' THEN 'activity' ELSE v.category END,
         v.category, v.lat, v.lon, v.tags, v.diets, v.photo_url,
         CASE WHEN v.savers >= 3 THEN v.savers ELSE 0 END, v.likes, v.liked, v.reviews,
         CASE WHEN v.reviews > 0 THEN round(v.points::numeric / v.reviews, 1) END,
         v.because, v.is_mine, v.total
    FROM varied v
   ORDER BY v.place_in_line DESC, v.id
   LIMIT least(greatest(COALESCE(p_limit, 20), 1), 30);
$$;
REVOKE ALL ON FUNCTION public.for_you_places(double precision, double precision, text[], text[], text, text[], boolean, double precision, uuid[], integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.for_you_places(double precision, double precision, text[], text[], text, text[], boolean, double precision, uuid[], integer) TO authenticated;
