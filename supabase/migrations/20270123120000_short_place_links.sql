/*
# Short venue links, and Google's id for a venue

Founder-approved 30 Dec 2026: a shared venue's link looked like a scam
(/place/<uuid>?post=www.instagram.com/reel/…). It becomes /p/myung-jang-korean-bbq-x7k2m.

## place_links
One row for each venue and post it was shared from (or no post): the code, the venue and the post. Never who shared it.
Nobody reads or writes the table itself: only the functions below.

## short_place_link(venue, post)
The code for a venue's link, made the first time and the same one after that. Only for a venue get_public_venue opens to
everyone (Google-confirmed, not a bare street address), so guessing codes finds nothing that isn't public already. A save
Google has not confirmed keeps its long link.
Growth is bounded without counting people: a new post needs a signed-in caller and a venue keeps 50 at most, after which the
link simply has no post. So no rate limit.

## open_place_link(code)
The venue and post behind a code. Read-only.

## google_place_id_of(venue)
Google's public id for the same venues, so Directions and "See it on Google Maps" open that very place. Google allows
place ids to be kept and shared.

SECURITY DEFINER because visitors cannot read venues or place_links.
Rollback: supabase/rollback/20270123120000_short_place_links.rollback.sql
*/

CREATE TABLE public.place_links (
  code text PRIMARY KEY CHECK (code ~ '^[a-hjkmnp-z2-9]{5,8}$'),
  venue_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  post text CHECK (char_length(post) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (venue_id, post)
);
ALTER TABLE public.place_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.place_links FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.short_place_link(p_venue uuid, p_post text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  letters constant text := 'abcdefghjkmnpqrstuvwxyz23456789';
  v_post text := p_post;
  v_code text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.venues v WHERE v.id = p_venue AND v.verification = 'google_verified'
                   AND NOT starts_with(lower(v.address), lower(btrim(v.name)))) THEN RETURN NULL; END IF;
  -- The same rule as publicPostLink in the app.
  IF v_post IS NOT NULL AND (char_length(v_post) > 300 OR v_post !~ '^https://((www\.)?instagram\.com/(reels?|p|tv)/[A-Za-z0-9_-]+|(www\.)?tiktok\.com/@[A-Za-z0-9_.-]+/video/[0-9]+|(vm|vt)\.tiktok\.com/[A-Za-z0-9]+)$') THEN
    v_post := NULL;
  END IF;
  SELECT l.code INTO v_code FROM public.place_links l WHERE l.venue_id = p_venue AND l.post IS NOT DISTINCT FROM v_post;
  IF v_code IS NOT NULL THEN RETURN v_code; END IF;
  IF v_post IS NOT NULL AND (auth.uid() IS NULL OR (SELECT count(*) FROM public.place_links l WHERE l.venue_id = p_venue) >= 50) THEN
    v_post := NULL;
  END IF;
  FOR i IN 1..10 LOOP
    SELECT string_agg(substr(letters, 1 + floor(random() * length(letters))::integer, 1), '') INTO v_code
      FROM generate_series(1, CASE WHEN i > 5 THEN 7 ELSE 5 END);
    -- A code already used, or the same link made at the same moment: neither is an error.
    INSERT INTO public.place_links (code, venue_id, post) VALUES (v_code, p_venue, v_post) ON CONFLICT DO NOTHING;
    SELECT l.code INTO v_code FROM public.place_links l WHERE l.venue_id = p_venue AND l.post IS NOT DISTINCT FROM v_post;
    IF v_code IS NOT NULL THEN RETURN v_code; END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE FUNCTION public.open_place_link(p_code text)
RETURNS TABLE (venue_id uuid, post text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT l.venue_id, l.post FROM public.place_links l WHERE l.code = p_code;
$$;

CREATE FUNCTION public.google_place_id_of(p_venue uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT v.google_place_id FROM public.venues v
   WHERE v.id = p_venue AND v.verification = 'google_verified' AND NOT starts_with(lower(v.address), lower(btrim(v.name)));
$$;

REVOKE ALL ON FUNCTION public.short_place_link(uuid, text), public.open_place_link(text), public.google_place_id_of(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.short_place_link(uuid, text), public.open_place_link(text), public.google_place_id_of(uuid) TO anon, authenticated;
