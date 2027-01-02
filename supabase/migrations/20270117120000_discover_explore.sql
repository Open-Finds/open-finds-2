/*
# Discover is for exploring (founder, 28 Dec 2026)

"The idea is to be able to explore new venues. Every time I open it I see the same thing over and over again."

## venues.not_for_discover, venues.category_checked
A place nobody goes out to (a school, a clinic, somebody's joke), and a kind an admin has set by hand. save_verified_venue sets the first
from Google's own types on a new place, and now corrects an old kind when Google names one, unless an admin set it.

## place_reports, place_photos (closed to everyone; RLS on, no policies)
- place_reports: "Something's wrong here", one for each person and place, until an admin settles it.
- place_photos: Google's photo of a place for the feed, with its photographer's name, which Google asks for. Written by venue-photo only,
  once for each place, so no place is paid for twice. No row: nobody has looked.

## Functions
- for_you_places(..., p_seen): as before, and now: what they have not seen comes first and the rest after it, longest ago first; every third
  place is a kind they don't usually save; a place few people saved never waits behind more than three popular ones; no photo goes last.
  It also returns seen, photo_by, photo_by_link and photo_checked. Older apps don't send p_seen and leave the new columns out.
- report_place(place, reason): signed in only, 30 a day. The place leaves their own feed at once, and admins get one note in the bell.
- places_to_check(), settle_place(place, keep or not, kind): admins only. Not keeping it takes it out of Discover for everyone; saves stay.
- suggested_venues: leaves the same places out.
- mates_album_news: no 30 day limit (founder: "show all your friends activity here without time limit").

SECURITY DEFINER because the tables are closed; each takes the person from auth.uid() and never says who reported or saved a place to
anyone but the count an admin sees. No saved place, review or photo that was there changes.

Rollback: supabase/rollback/20270117120000_discover_explore.rollback.sql
*/

ALTER TABLE public.venues ADD COLUMN not_for_discover boolean NOT NULL DEFAULT false, ADD COLUMN category_checked boolean NOT NULL DEFAULT false;

CREATE TABLE public.place_reports (
  place_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (reason IN ('kind', 'closed', 'details', 'not_a_place')),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  PRIMARY KEY (place_id, user_id)
);
CREATE INDEX place_reports_user ON public.place_reports (user_id);
CREATE TABLE public.place_photos (
  place_id uuid PRIMARY KEY REFERENCES public.venues(id) ON DELETE CASCADE,
  url text CHECK (url ~ '^https://lh[0-9]\.googleusercontent\.com/'),
  by_name text CHECK (char_length(by_name) <= 100),
  by_link text CHECK (by_link ~ '^https://'),
  checked_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.place_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.place_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.place_reports, public.place_photos FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.place_photos TO service_role;

DROP FUNCTION public.for_you_places(double precision, double precision, text[], text[], text, text[], boolean, double precision, uuid[], integer);
CREATE FUNCTION public.for_you_places(
  p_lat double precision, p_lon double precision,
  p_categories text[] DEFAULT NULL, p_tags text[] DEFAULT NULL, p_words text DEFAULT NULL, p_diets text[] DEFAULT NULL,
  p_mine boolean DEFAULT false, p_km double precision DEFAULT NULL, p_shown uuid[] DEFAULT NULL, p_limit integer DEFAULT 20,
  p_seen uuid[] DEFAULT NULL)
RETURNS TABLE (
  place_id uuid, name text, address text, type text, category text, lat double precision, lon double precision,
  tags text[], diets text[], photo_url text, savers integer, likes integer, liked boolean, reviews integer, stars numeric,
  because text, is_mine boolean, total integer, seen boolean, photo_by text, photo_by_link text, photo_checked boolean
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
  ), usual AS (
    -- The kinds that make up most of what they like. The rest is "something different".
    SELECT t.tag FROM taste t WHERE t.tag LIKE 'category:%' AND t.w > 0 AND t.w >= 0.15 * (SELECT sum(x.w) FROM taste x WHERE x.tag LIKE 'category:%' AND x.w > 0)
  ), save AS (
    SELECT v.id, s.tags, s.photo_url, s.photo_checked_at, s.user_id
      FROM public.venues v JOIN public.saved_venues s ON s.venue_id = v.id
     WHERE auth.uid() IS NOT NULL AND p_lat BETWEEN -90 AND 90 AND p_lon BETWEEN -180 AND 180
       AND v.verification = 'google_verified' AND v.lat BETWEEN p_lat - 1 AND p_lat + 1
       AND NOT starts_with(lower(v.address), lower(btrim(v.name)))
       AND NOT v.not_for_discover
       AND NOT s.activity_hidden AND s.user_id <> auth.uid()::text
  ), place AS (
    SELECT s.id, count(DISTINCT s.user_id)::integer AS savers,
           (array_agg(s.photo_url ORDER BY s.photo_checked_at DESC NULLS LAST) FILTER (WHERE s.photo_url ~ '^https://(lh[0-9]\.googleusercontent\.com|(wfrlkifdlgmlbffumglt|crpkzysdtnoomzimibhe)\.supabase\.co/storage/v1/object/public/place-photos)/'))[1] AS photo_url
      FROM save s GROUP BY s.id
  ), found AS (
    -- Somebody's own picture first, then Google's from place_photos, whose photographer is known, then one kept with a save.
    SELECT v.id, v.name, v.address, v.category, v.lat, v.lon, p.savers,
           CASE WHEN p.photo_url LIKE '%/place-photos/%' THEN p.photo_url ELSE COALESCE(g.url, p.photo_url) END AS photo_url,
           CASE WHEN p.photo_url LIKE '%/place-photos/%' THEN NULL ELSE g.by_name END AS photo_by, CASE WHEN p.photo_url LIKE '%/place-photos/%' THEN NULL ELSE g.by_link END AS photo_by_link,
           (g.place_id IS NOT NULL OR p.photo_url LIKE '%/place-photos/%') IS TRUE AS photo_checked,
           6371 * 2 * asin(least(1, sqrt(power(sin(radians(v.lat - p_lat) / 2), 2)
             + cos(radians(p_lat)) * cos(radians(v.lat)) * power(sin(radians(v.lon - p_lon) / 2), 2)))) AS km,
           ' ' || lower(regexp_replace(regexp_replace(normalize(v.name, NFD), '[\u0300-\u036f]', '', 'g'), '[[:punct:][:space:]]+', ' ', 'g')) || ' ' AS plain,
           ARRAY(SELECT DISTINCT g FROM save s, unnest(s.tags) g WHERE s.id = v.id AND g ~ '^(cuisine|specialty|attribute):[a-z_]+$' ORDER BY g) || ('category:' || v.category) AS tags,
           public.diets_in(ARRAY(SELECT g FROM save s, unnest(s.tags) g WHERE s.id = v.id)) AS diets,
           EXISTS (SELECT 1 FROM public.saved_venues m WHERE m.user_id = auth.uid()::text
                    AND (m.venue_id = v.id OR (lower(btrim(m.name)) = lower(btrim(v.name)) AND lower(btrim(m.address)) = lower(btrim(v.address))))) AS is_mine
      FROM place p JOIN public.venues v ON v.id = p.id LEFT JOIN public.place_photos g ON g.place_id = v.id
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
             AND NOT EXISTS (SELECT 1 FROM public.place_reports r WHERE r.user_id = auth.uid() AND r.place_id = f.id AND r.resolved_at IS NULL)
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
  ), scored AS (
    SELECT c.*, 3 * c.kind_w + 6 * c.tags_w
           + CASE WHEN c.diets && me.needs THEN 1 ELSE 0 END
           + 0.5 * ln(1 + c.savers) + 0.4 * ln(1 + c.likes) + 0.6 * ((c.points + 10.5) / (c.reviews + 3) - 3.5)
           - 1.1 * ln(1 + c.km / 2)
           + 0.6 * (get_byte(decode(md5(c.id::text || auth.uid()::text || current_date::text), 'hex'), 0) / 255.0) AS score
      FROM counted c, me
  ), varied AS (
    SELECT s.*, s.score - 0.25 * least(row_number() OVER (PARTITION BY s.category ORDER BY s.score DESC, s.id) - 1, 12) AS worth,
           s.photo_url IS NULL AS bare, COALESCE(s.id = ANY (p_seen), false) AS seen,
           s.savers <= 2 AND s.photo_url IS NOT NULL AND (s.reviews = 0 OR s.points >= 3.5 * s.reviews) AS quiet,
           -- Only in the feed itself: someone who asked for a kind, a food or a name gets that.
           p_categories IS NULL AND p_tags IS NULL AND asked.words = '' AND EXISTS (SELECT 1 FROM usual) AND NOT EXISTS (SELECT 1 FROM usual u WHERE u.tag = 'category:' || s.category) AS different
      FROM scored s, asked
  ), ranked AS (
    SELECT v.*, row_number() OVER (PARTITION BY v.seen, v.bare, v.different ORDER BY v.worth DESC, v.id) AS nth,
           row_number() OVER (PARTITION BY v.seen, v.bare, v.different, v.quiet ORDER BY v.worth DESC, v.id) AS nth_quiet FROM varied v
  ), raised AS (
    -- A place few people saved never waits behind more than three popular ones.
    SELECT r.*, row_number() OVER (PARTITION BY r.seen, r.bare, r.different ORDER BY CASE WHEN r.quiet THEN least(r.nth, 4 * r.nth_quiet) ELSE r.nth END, r.quiet DESC, r.nth) AS spot FROM ranked r
  )
  SELECT v.id, v.name, v.address,
         CASE v.category WHEN 'cafe' THEN 'food' WHEN 'nightlife' THEN 'bar' WHEN 'outdoors' THEN 'activity' ELSE v.category END,
         v.category, v.lat, v.lon, v.tags, v.diets, v.photo_url,
         CASE WHEN v.savers >= 3 THEN v.savers ELSE 0 END, v.likes, v.liked, v.reviews,
         CASE WHEN v.reviews > 0 THEN round(v.points::numeric / v.reviews, 1) END,
         v.because, v.is_mine, v.total, v.seen, v.photo_by, v.photo_by_link, v.photo_checked
    FROM raised v
   WHERE p_shown IS NULL OR NOT v.id = ANY (p_shown)
   -- New to them first, then what they saw longest ago. A place without a photo goes last. Every third place is something different.
   ORDER BY v.seen, CASE WHEN v.seen THEN array_position(p_seen, v.id) END, v.bare,
            CASE WHEN v.different THEN 3 * v.spot ELSE v.spot + (v.spot - 1) / 2 END, v.different DESC, v.id
   LIMIT least(greatest(COALESCE(p_limit, 20), 1), 30);
$$;

CREATE FUNCTION public.report_place(p_id uuid, p_reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_place uuid := public.shared_place(p_id);
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF v_place IS NULL THEN RAISE EXCEPTION 'That place is no longer there' USING ERRCODE = 'P0002'; END IF;
  IF (SELECT count(*) FROM public.place_reports r WHERE r.user_id = auth.uid() AND r.created_at > now() - interval '1 day' AND r.place_id <> v_place) >= 30 THEN
    RAISE EXCEPTION 'You have reported a lot today. Try again tomorrow.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.place_reports AS r (place_id, user_id, reason) VALUES (v_place, auth.uid(), p_reason)
  ON CONFLICT (place_id, user_id) DO UPDATE SET reason = EXCLUDED.reason, created_at = now(), resolved_at = NULL;
  -- The same note as for review photos, once until it is read: it opens the page where both wait.
  INSERT INTO public.notifications (user_id, type, title, body, data)
  SELECT p.id, 'review_photos', 'Something to check', 'Somebody says a place is wrong. Open Admin, then Reports.', jsonb_build_object('type', 'review_photos')
    FROM public.profiles p
   WHERE p.role::text = 'admin' AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = p.id AND n.type = 'review_photos' AND NOT n.read);
END $$;

CREATE FUNCTION public.places_to_check()
RETURNS TABLE (place_id uuid, name text, address text, category text, reasons text[], reports integer, savers integer, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT v.id, v.name, v.address, v.category, array_agg(DISTINCT r.reason), count(*)::integer,
         (SELECT count(DISTINCT s.user_id)::integer FROM public.saved_venues s WHERE s.venue_id = v.id), min(r.created_at)
    FROM public.place_reports r JOIN public.venues v ON v.id = r.place_id
   WHERE r.resolved_at IS NULL AND public.is_admin() IS TRUE
   GROUP BY v.id ORDER BY count(*) DESC, min(r.created_at) LIMIT 100;
$$;

CREATE FUNCTION public.settle_place(p_id uuid, p_keep boolean, p_category text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF p_keep IS NULL OR p_category NOT IN ('food', 'dessert', 'cafe', 'bar', 'nightlife', 'activity', 'outdoors') THEN RAISE EXCEPTION 'That is not a kind of place' USING ERRCODE = '22023'; END IF;
  UPDATE public.venues v SET not_for_discover = NOT p_keep, category = COALESCE(p_category, v.category), category_checked = v.category_checked OR p_category IS NOT NULL WHERE v.id = p_id;
  UPDATE public.place_reports r SET resolved_at = now() WHERE r.place_id = p_id AND r.resolved_at IS NULL;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['for_you_places(double precision, double precision, text[], text[], text, text[], boolean, double precision, uuid[], integer, uuid[])', 'report_place(uuid, text)', 'places_to_check()', 'settle_place(uuid, boolean, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

-- Small changes to functions that are there already; the rest of each stays word for word.
DO $$
DECLARE c record; body text;
BEGIN
  FOR c IN SELECT * FROM (VALUES
    ('mates_album_news()', 'a.at > now() - interval ''30 days'' AND ', ''),
    ('mates_album_news()', 'c.created_at > now() - interval ''30 days'' AND ', ''),
    ('suggested_venues(double precision, double precision, text)', 'v.verification = ''google_verified''', 'v.verification = ''google_verified'' AND NOT v.not_for_discover'),
    ('save_verified_venue(uuid, jsonb, jsonb)', 'category, verification, verified_at)', 'category, verification, verified_at, not_for_discover)'),
    ('save_verified_venue(uuid, jsonb, jsonb)', '''google_verified'', now())', '''google_verified'', now(), (p_place->>''not_for_discover'') IS NOT DISTINCT FROM ''true'')'),
    ('save_verified_venue(uuid, jsonb, jsonb)', '    verification = ''google_verified'',', E'    category = CASE WHEN p_place->>''category_from'' = ''google'' AND NOT public.venues.category_checked THEN excluded.category ELSE public.venues.category END,\n    verification = ''google_verified'',')
  ) x(fn, was, becomes) LOOP
    body := pg_catalog.pg_get_functiondef(('public.' || c.fn)::regprocedure);
    IF (length(body) - length(replace(body, c.was, ''))) / length(c.was) <> 1 THEN RAISE EXCEPTION 'Expected "%" once in %', c.was, c.fn; END IF;
    EXECUTE replace(body, c.was, c.becomes);
  END LOOP;
END $$;
