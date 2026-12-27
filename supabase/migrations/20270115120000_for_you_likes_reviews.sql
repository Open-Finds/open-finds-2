/*
# For you learns what someone likes; likes and reviews on places

Founder-approved 27 Dec 2026 (steps 2 and 3 of the Discover feed, and the feed made personal and anonymous).

## Tables
- place_likes: one heart per person and place.
- place_hides: "Not for me". The place never comes back in For you.
- place_reviews: one review per person and place: stars, words if they like, up to 3 photos. `photos_ok`: the ones an admin has passed.
- place_review_reports: reported reviews, for the admins. The person who reported it stops seeing it at once.
- review_blocks: people whose reviews I do not want to see.
- feed_tastes: what someone never wants in For you (their own row, by RLS).
All but feed_tastes are closed (RLS on, no policies, no grants): only the functions below use them.

## Functions (SECURITY DEFINER because those tables, and other people's saved_venues, are closed; each checks who is asking)
- for_you_places(...): places to scroll through, the ones they are most likely to want first. Takes the place of discover_places,
  which stays for app versions already installed.
  Anonymous: no names, not even friends'. How many saved a place only from three people up. Only Google-confirmed places, so a
  home address never shows. No notes, links, collections or free-typed tags; a dietary word is passed on only as one of the app's own.
- place_social(place): likes and stars. place_review_list(place): its reviews, by first name. Both work signed out, for shared links.
- set_place_liked, set_place_hidden, save_place_review, delete_place_review, report_place_review, set_reviewer_blocked
- reviews_to_check, settle_review_photo, settle_review_report: admins only.

## Storage: review-photos (private)
JPEG up to 2 MB, in the person's own folder. Others can open one only after an admin has passed it.

Rollback: supabase/rollback/20270115120000_for_you_likes_reviews.rollback.sql
*/

CREATE TABLE public.place_likes (
  place_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (place_id, user_id)
);
CREATE INDEX place_likes_user ON public.place_likes (user_id);

CREATE TABLE public.place_hides (
  place_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, place_id)
);
CREATE INDEX place_hides_place ON public.place_hides (place_id);

CREATE TABLE public.place_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  place_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 500),
  photos text[] NOT NULL DEFAULT '{}' CHECK (cardinality(photos) <= 3),
  photos_ok text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (place_id, user_id)
);
CREATE INDEX place_reviews_user ON public.place_reviews (user_id, updated_at);
CREATE INDEX place_reviews_photos ON public.place_reviews USING gin (photos);

CREATE TABLE public.place_review_reports (
  review_id uuid NOT NULL REFERENCES public.place_reviews(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  PRIMARY KEY (review_id, reporter_id)
);
CREATE INDEX place_review_reports_reporter ON public.place_review_reports (reporter_id);

CREATE TABLE public.review_blocks (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, blocked_id)
);
CREATE INDEX review_blocks_blocked ON public.review_blocks (blocked_id);

CREATE TABLE public.feed_tastes (
  user_id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  avoid text[] NOT NULL DEFAULT '{}' CHECK (cardinality(avoid) <= 40 AND array_to_string(avoid, ',') ~ '^((category|cuisine|specialty):[a-z_]+(,|$))*$')
);

ALTER TABLE public.place_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.place_hides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.place_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.place_review_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feed_tastes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.place_likes, public.place_hides, public.place_reviews, public.place_review_reports, public.review_blocks, public.feed_tastes FROM PUBLIC, anon, authenticated;
CREATE POLICY own_feed_tastes ON public.feed_tastes FOR ALL TO authenticated
  USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);
GRANT SELECT, INSERT, UPDATE ON public.feed_tastes TO authenticated;

-- A place's one shared venue, from its own id or any save's. The same places get_public_venue opens.
CREATE FUNCTION public.shared_place(p_id uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT v.id FROM public.venues v
   WHERE v.id = COALESCE((SELECT s.venue_id FROM public.saved_venues s WHERE s.id = p_id), p_id)
     AND v.verification = 'google_verified' AND NOT starts_with(lower(v.address), lower(btrim(v.name)));
$$;
REVOKE ALL ON FUNCTION public.shared_place(uuid) FROM PUBLIC, anon, authenticated;

-- The app's own dietary words among free-typed tags: "Halal", "attribute:gluten_free", "nut free", "vegan options". Not "not vegan".
CREATE FUNCTION public.diets_in(p_tags text[]) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT ARRAY(SELECT DISTINCT d FROM unnest(p_tags) t,
      unnest(ARRAY['vegetarian','vegan','gluten-free','halal','kosher','dairy-free','nut-allergy','egg-free','soy-allergy','shellfish-allergy','pescatarian']) d
    WHERE regexp_replace(regexp_replace(lower(btrim(t)), '[_ ]+', '-', 'g'), '^attribute:', '')
          ~ ('^(' || d || '|' || replace(d, '-allergy', '-free') || ')(-friendly|-options?|-food|-menu)?$')
    ORDER BY d);
$$;
REVOKE ALL ON FUNCTION public.diets_in(text[]) FROM PUBLIC, anon, authenticated;

/*
How For you chooses. Everything someone does is a hint, and newer ones count for more (half after 180 days):
  a save 1, been there +0.5, rated 4 or 5 +1, rated 1 or 2 -2; a like 1.5; a review its stars minus 3; "Not for me" -1.5
Each hint counts towards that place's kind, cuisine, dishes and other tags. A tag's weight is its share of all hints, with 4 added
below, so one save does not decide everything. A place's score is then:
  what they like (3 x kind, 6 x its tags) + a dietary need of theirs it is marked with + how many saved, liked and rated it
  + a photo - how far away it is + a little chance that changes daily, so something different comes up too.
Lastly, each further place of the same kind on a page loses a little, so it is never ten cafes in a row.
*/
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
           (array_agg(s.photo_url ORDER BY s.photo_checked_at DESC NULLS LAST) FILTER (WHERE s.photo_url ~ '^https://lh[0-9]\.googleusercontent\.com/'))[1] AS photo_url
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

CREATE FUNCTION public.place_social(p_id uuid)
RETURNS TABLE (place_id uuid, likes integer, liked boolean, reviews integer, stars numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p.id, (SELECT count(*)::integer FROM public.place_likes l WHERE l.place_id = p.id),
         EXISTS (SELECT 1 FROM public.place_likes l WHERE l.place_id = p.id AND l.user_id = auth.uid()),
         (SELECT count(*)::integer FROM public.place_reviews r WHERE r.place_id = p.id),
         (SELECT round(avg(r.stars), 1) FROM public.place_reviews r WHERE r.place_id = p.id)
    FROM (SELECT public.shared_place(p_id) AS id) p WHERE p.id IS NOT NULL;
$$;

-- Mine first, then the newest. Strangers by first name only.
CREATE FUNCTION public.place_review_list(p_id uuid)
RETURNS TABLE (id uuid, by_name text, is_own boolean, stars smallint, body text, photos text[], waiting integer, created_at timestamptz, edited boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT r.id, COALESCE(NULLIF(split_part(btrim(u.display_name::text), ' ', 1), ''), 'Someone'), r.user_id IS NOT DISTINCT FROM auth.uid(), r.stars, r.body,
         CASE WHEN r.user_id = auth.uid() THEN r.photos ELSE ARRAY(SELECT x FROM unnest(r.photos) WITH ORDINALITY y(x, n) WHERE x = ANY (r.photos_ok) ORDER BY n) END,
         CASE WHEN r.user_id = auth.uid() THEN (SELECT count(*)::integer FROM unnest(r.photos) x WHERE NOT x = ANY (r.photos_ok)) ELSE 0 END,
         r.created_at, r.updated_at > r.created_at + interval '1 minute'
    FROM public.place_reviews r LEFT JOIN public.profiles u ON u.id = r.user_id
   WHERE r.place_id = public.shared_place(p_id)
     AND NOT EXISTS (SELECT 1 FROM public.place_review_reports x WHERE x.review_id = r.id AND x.reporter_id = auth.uid())
     AND NOT EXISTS (SELECT 1 FROM public.review_blocks b WHERE b.user_id = auth.uid() AND b.blocked_id = r.user_id)
   ORDER BY (r.user_id IS NOT DISTINCT FROM auth.uid()) DESC, r.created_at DESC, r.id
   LIMIT 100;
$$;

CREATE FUNCTION public.set_place_liked(p_id uuid, p_liked boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_place uuid := public.shared_place(p_id);
BEGIN
  IF v_place IS NULL THEN RAISE EXCEPTION 'That place is no longer there' USING ERRCODE = 'P0002'; END IF;
  IF p_liked THEN INSERT INTO public.place_likes (place_id, user_id) VALUES (v_place, auth.uid()) ON CONFLICT DO NOTHING;
  ELSE DELETE FROM public.place_likes l WHERE l.place_id = v_place AND l.user_id = auth.uid(); END IF;
END $$;

CREATE FUNCTION public.set_place_hidden(p_id uuid, p_hidden boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_place uuid := public.shared_place(p_id);
BEGIN
  IF v_place IS NULL THEN RAISE EXCEPTION 'That place is no longer there' USING ERRCODE = 'P0002'; END IF;
  IF p_hidden THEN INSERT INTO public.place_hides (place_id, user_id) VALUES (v_place, auth.uid()) ON CONFLICT DO NOTHING;
  ELSE DELETE FROM public.place_hides h WHERE h.place_id = v_place AND h.user_id = auth.uid(); END IF;
END $$;

-- One each: a second one takes the first one's place. A photo already passed stays passed; a new one waits for an admin.
CREATE FUNCTION public.save_place_review(p_id uuid, p_stars integer, p_body text DEFAULT '', p_photos text[] DEFAULT '{}') RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_place uuid := public.shared_place(p_id);
  v_body text := btrim(COALESCE(p_body, ''));
  v_photos text[] := COALESCE(p_photos, '{}');
  v_id uuid;
  v_waiting boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first' USING ERRCODE = '42501'; END IF;
  IF v_place IS NULL THEN RAISE EXCEPTION 'That place is no longer there' USING ERRCODE = 'P0002'; END IF;
  IF p_stars IS NULL OR p_stars NOT BETWEEN 1 AND 5 OR char_length(v_body) > 500 OR cardinality(v_photos) > 3
     OR EXISTS (SELECT 1 FROM unnest(v_photos) x WHERE x IS NULL OR x !~ ('^' || auth.uid()::text || '/[0-9a-f-]{36}\.jpg$')) THEN
    RAISE EXCEPTION 'That review cannot be saved' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM public.place_reviews r WHERE r.user_id = auth.uid() AND r.created_at > now() - interval '1 day' AND r.place_id <> v_place) >= 20 THEN
    RAISE EXCEPTION 'You have reviewed a lot today. Try again tomorrow.' USING ERRCODE = 'P0001';
  END IF;
  INSERT INTO public.place_reviews AS r (place_id, user_id, stars, body, photos) VALUES (v_place, auth.uid(), p_stars, v_body, v_photos)
  ON CONFLICT (place_id, user_id) DO UPDATE SET stars = EXCLUDED.stars, body = EXCLUDED.body, photos = EXCLUDED.photos,
    photos_ok = ARRAY(SELECT x FROM unnest(r.photos_ok) x WHERE x = ANY (EXCLUDED.photos)), updated_at = now()
  RETURNING r.id, EXISTS (SELECT 1 FROM unnest(r.photos) x WHERE NOT x = ANY (r.photos_ok)) INTO v_id, v_waiting;
  -- One note in each admin's bell until they have read it, however many photos come in.
  IF v_waiting THEN
    INSERT INTO public.notifications (user_id, type, title, body, data)
    SELECT p.id, 'review_photos', 'Review photos to check', 'Open Admin, then Reports.', jsonb_build_object('type', 'review_photos')
      FROM public.profiles p
     WHERE p.role::text = 'admin' AND NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = p.id AND n.type = 'review_photos' AND NOT n.read);
  END IF;
  RETURN v_id;
END $$;

-- Returns its photos, so the app can take the files away too.
CREATE FUNCTION public.delete_place_review(p_review_id uuid) RETURNS text[]
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  DELETE FROM public.place_reviews r WHERE r.id = p_review_id AND r.user_id = auth.uid() RETURNING r.photos;
$$;

CREATE FUNCTION public.report_place_review(p_review_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.place_review_reports (review_id, reporter_id)
  SELECT r.id, auth.uid() FROM public.place_reviews r WHERE r.id = p_review_id AND r.user_id <> auth.uid()
  ON CONFLICT DO NOTHING;
$$;

-- By a review of theirs: the app never needs to know who they are.
CREATE FUNCTION public.set_reviewer_blocked(p_review_id uuid, p_blocked boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_who uuid := (SELECT r.user_id FROM public.place_reviews r WHERE r.id = p_review_id);
BEGIN
  IF v_who IS NULL OR v_who = auth.uid() THEN RETURN; END IF;
  IF p_blocked THEN INSERT INTO public.review_blocks (user_id, blocked_id) VALUES (auth.uid(), v_who) ON CONFLICT DO NOTHING;
  ELSE DELETE FROM public.review_blocks b WHERE b.user_id = auth.uid() AND b.blocked_id = v_who; END IF;
END $$;

-- Admins: reported reviews, and photos nobody has looked at yet.
CREATE FUNCTION public.reviews_to_check()
RETURNS TABLE (id uuid, place text, by_name text, stars smallint, body text, photos text[], waiting text[], reports integer, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT * FROM (
    SELECT r.id, v.name, COALESCE(u.display_name::text, 'Someone'), r.stars, r.body, r.photos,
           ARRAY(SELECT x FROM unnest(r.photos) x WHERE NOT x = ANY (r.photos_ok)) AS waiting,
           (SELECT count(*)::integer FROM public.place_review_reports x WHERE x.review_id = r.id AND x.resolved_at IS NULL) AS reports, r.updated_at
      FROM public.place_reviews r JOIN public.venues v ON v.id = r.place_id LEFT JOIN public.profiles u ON u.id = r.user_id
     WHERE public.is_admin() IS TRUE) q
   WHERE q.reports > 0 OR cardinality(q.waiting) > 0
   ORDER BY q.reports DESC, q.updated_at LIMIT 100;
$$;

CREATE FUNCTION public.settle_review_photo(p_review_id uuid, p_photo text, p_ok boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF p_ok THEN UPDATE public.place_reviews r SET photos_ok = array_append(array_remove(r.photos_ok, p_photo), p_photo) WHERE r.id = p_review_id AND p_photo = ANY (r.photos);
  ELSE UPDATE public.place_reviews r SET photos = array_remove(r.photos, p_photo), photos_ok = array_remove(r.photos_ok, p_photo) WHERE r.id = p_review_id; END IF;
END $$;

CREATE FUNCTION public.settle_review_report(p_review_id uuid, p_remove boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501'; END IF;
  IF p_remove THEN DELETE FROM public.place_reviews r WHERE r.id = p_review_id;
  ELSE UPDATE public.place_review_reports x SET resolved_at = now() WHERE x.review_id = p_review_id AND x.resolved_at IS NULL; END IF;
END $$;

-- Photos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('review-photos', 'review-photos', false, 2097152, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 2097152, allowed_mime_types = ARRAY['image/jpeg'];

CREATE FUNCTION public.can_see_review_photo(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.place_reviews r WHERE r.photos @> ARRAY[p_name]
    AND (p_name = ANY (r.photos_ok) OR r.user_id = auth.uid() OR public.is_admin() IS TRUE));
$$;
-- A name already on a review cannot be sent again: otherwise a passed photo could be swapped for another.
CREATE FUNCTION public.review_photo_taken(p_name text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.place_reviews r WHERE r.photos @> ARRAY[p_name]);
$$;
DROP POLICY IF EXISTS review_photos_insert ON storage.objects;
CREATE POLICY review_photos_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'review-photos' AND split_part(name, '/', 1) = (SELECT auth.uid())::text AND NOT public.review_photo_taken(name));
DROP POLICY IF EXISTS review_photos_delete ON storage.objects;
CREATE POLICY review_photos_delete ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'review-photos' AND split_part(name, '/', 1) = (SELECT auth.uid())::text);
DROP POLICY IF EXISTS review_photos_select ON storage.objects;
CREATE POLICY review_photos_select ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'review-photos' AND (split_part(name, '/', 1) = (SELECT auth.uid())::text OR public.can_see_review_photo(name)));

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'for_you_places(double precision, double precision, text[], text[], text, text[], boolean, double precision, uuid[], integer)',
    'place_social(uuid)', 'place_review_list(uuid)', 'set_place_liked(uuid, boolean)', 'set_place_hidden(uuid, boolean)', 'save_place_review(uuid, integer, text, text[])',
    'delete_place_review(uuid)', 'report_place_review(uuid)', 'set_reviewer_blocked(uuid, boolean)', 'reviews_to_check()', 'settle_review_photo(uuid, text, boolean)',
    'settle_review_report(uuid, boolean)', 'can_see_review_photo(text)', 'review_photo_taken(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;
-- A shared link shows these signed out too.
GRANT EXECUTE ON FUNCTION public.place_social(uuid), public.place_review_list(uuid), public.can_see_review_photo(text) TO anon;
