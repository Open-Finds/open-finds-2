/*
# Reuse a venue when the same post was saved before

AI Save asked the AI (and Google) again for a post that someone had already saved and Google had
already confirmed (2 Dec 2026: Appizza and Metro Brew'In from a second account, about $0.007 each).
The founder's rule: AI runs only for a venue that has never been saved before.

## known_venues_for_link(link)
Before any AI, AI Save asks which venues this post was saved as.
- `mine`: the caller's own saves from this post (as before, but by post rather than exact text).
- `venues`: Google-confirmed shared venues that anyone saved from this post, up to 10 (a post can
  name several). Only the public venue details are returned: never who saved it, their notes,
  rating or other links. Shared venues are already public (the public venue page).
Signed-in callers only. A cheap read, so no rate limit (see CLAUDE.md).

## save_known_venue(venue, link, type)
Saves a shared venue for the caller without asking Google again. The details come from the
`venues` row, never from the caller, so nothing unconfirmed can be linked. Same rules as
save_verified_venue: one save per person per venue, an existing save gains the link, and an
unlinked save with the same name and address is linked rather than repeated.
SECURITY DEFINER because only trusted code may set `saved_venues.venue_id`
(lock_saved_venue_link); it acts only for auth.uid() and only on Google-confirmed venues.

Rollback: supabase/rollback/20261203130000_reuse_saved_venues.rollback.sql
*/

CREATE INDEX IF NOT EXISTS saved_venue_links_link_key_idx ON public.saved_venue_links (link_key);

CREATE FUNCTION public.known_venues_for_link(p_link text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller text := auth.uid()::text;
  post text;
  mine jsonb;
  shared jsonb;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'Sign in to save a venue' USING errcode = '42501';
  END IF;
  IF p_link IS NULL OR char_length(p_link) > 2048 OR p_link !~* '^https?://[^[:space:]]+$' THEN
    RETURN jsonb_build_object('mine', '[]'::jsonb, 'venues', '[]'::jsonb);
  END IF;
  post := public.venue_link_key(p_link);

  SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.created_at), '[]'::jsonb) INTO mine
  FROM public.saved_venues s
  WHERE s.user_id = caller
    AND EXISTS (SELECT 1 FROM public.saved_venue_links l
                 WHERE l.saved_venue_id = s.id AND l.link_key = post);

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', v.id, 'name', v.name, 'address', v.address, 'suburb', v.suburb,
      'lat', v.lat, 'lon', v.lon, 'category', v.category) ORDER BY v.first_saved), '[]'::jsonb)
    INTO shared
  FROM (
    SELECT v.*, min(l.created_at) AS first_saved
    FROM public.saved_venue_links l
    JOIN public.saved_venues s ON s.id = l.saved_venue_id AND NOT s.legacy_duplicate
    JOIN public.venues v ON v.id = s.venue_id AND v.verification = 'google_verified'
    WHERE l.link_key = post
    GROUP BY v.id
    ORDER BY min(l.created_at)
    LIMIT 10
  ) v;

  RETURN jsonb_build_object('mine', mine, 'venues', shared);
END;
$$;
REVOKE ALL ON FUNCTION public.known_venues_for_link(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.known_venues_for_link(text) TO authenticated;

CREATE FUNCTION public.save_known_venue(p_venue uuid, p_link text, p_type text DEFAULT NULL)
RETURNS public.saved_venues
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller text := auth.uid()::text;
  place public.venues;
  source_link text := btrim(p_link);
  save_type text := p_type;
  result public.saved_venues;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'Sign in to save a venue' USING errcode = '42501';
  END IF;
  SELECT * INTO place FROM public.venues WHERE id = p_venue AND verification = 'google_verified';
  IF NOT found THEN
    RAISE EXCEPTION 'Venue not found' USING errcode = '22023';
  END IF;
  IF source_link IS NOT NULL AND (char_length(source_link) > 2048 OR source_link !~ '^https://[^[:space:]]+$') THEN
    source_link := NULL;
  END IF;
  IF save_type IS NULL OR save_type NOT IN ('food', 'dessert', 'bar', 'activity') THEN
    save_type := CASE place.category
      WHEN 'cafe' THEN 'food' WHEN 'nightlife' THEN 'bar' WHEN 'outdoors' THEN 'activity' ELSE place.category END;
  END IF;

  -- Same key as save_shared_venue and save_verified_venue.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    caller || ':' || lower(btrim(place.name)) || ':' || lower(btrim(place.address)), 0));

  SELECT * INTO result FROM public.saved_venues
    WHERE user_id = caller AND venue_id = place.id
    ORDER BY legacy_duplicate, created_at, id LIMIT 1;
  IF found THEN
    PERFORM public.record_saved_venue_link(result.id, source_link);
    RETURN result;
  END IF;

  SELECT * INTO result FROM public.saved_venues
    WHERE user_id = caller
      AND venue_id IS NULL
      AND lower(btrim(name)) = lower(btrim(place.name))
      AND lower(btrim(address)) = lower(btrim(place.address))
    ORDER BY legacy_duplicate, created_at, id LIMIT 1;
  IF found THEN
    UPDATE public.saved_venues SET venue_id = place.id WHERE id = result.id RETURNING * INTO result;
    PERFORM public.record_saved_venue_link(result.id, source_link);
    RETURN result;
  END IF;

  INSERT INTO public.saved_venues (user_id, name, address, type, link, lat, lon, venue_id)
    VALUES (caller, place.name, place.address, save_type, source_link, place.lat, place.lon, place.id)
    RETURNING * INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.save_known_venue(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_known_venue(uuid, text, text) TO authenticated;
