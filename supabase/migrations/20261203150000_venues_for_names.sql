/*
# Check our venues for the names the AI read, before Google or web search

Founder's order for AI Save (3 Dec 2026): the cheap AI (no web search) reads every post and lists its
venues; each one is then looked up among the Google-confirmed venues The Unsaved already has. A venue
found here is saved onto that shared venue with no Google call and no web search. Only venues we do not
have go on to Google, then the AI with web search.

## venues_for_names(venues)
Takes up to 10 venues as the AI read them: [{"name": "...", "address": "..."}]. Returns an array of the
same length; each element is null (not ours: carry on as before) or the shared venue with "sure":

- The names must match after tidying: lower case, letters and digits only, and generic words dropped
  ("Miracle Market" and "Miracle Supermarkets" are both "miracle"; "Gong Grocer Asian Supermarket" is
  "gong"). A name that is only generic words ("Pizzeria", "Thai Kitchen") never matches. Our venue's
  name also matches without its own suburb ("Brewtown Newtown" is found for "Brewtown").
- sure = true: exactly one of our venues with that name also matches where the AI says it is: its suburb
  ("Haymarket"), or a part of its address without numbers ("Quay St", "World Square", "Chatswood Chase").
- sure = false: the AI read no location at all (nothing, or only "Sydney NSW"), and we have exactly one
  venue with that name. The app shows it with "Not here? Search by name".
- null: no venue with that name; or the AI read a location that matches none of ours (a branch we do not
  have yet); or several of ours share the name with no location to tell them apart (a chain: Google picks
  the branch as before, founder's choice).

Only public venue details come back, never who saved them. SECURITY DEFINER, signed-in callers only.
A cheap read-only lookup, so no rate limit (repository rule: read-only, low-cost lookups need none).

## ai_save_results: from_our_venues, used_web_search
How many of an attempt's venues came from our venues, and whether the AI with web search ran, so the
saving can be measured. Covered by the table's existing row security and grants (20261125120000).

Rollback: supabase/rollback/20261203150000_venues_for_names.rollback.sql
*/

-- Lower case, "&" as "and", apostrophes dropped, anything else that is not a letter or digit as a space.
CREATE FUNCTION public.venue_words(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT btrim(regexp_replace(
    replace(replace(replace(lower(coalesce(p_text, '')), '&', ' and '), '''', ''), '’', ''),
    '[^a-z0-9]+', ' ', 'g'));
$$;

-- The distinctive part of a venue name: its words without generic ones. Empty when nothing is left.
CREATE FUNCTION public.venue_name_key(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT coalesce(string_agg(w, ' ' ORDER BY o), '')
  FROM unnest(string_to_array(public.venue_words(p_name), ' ')) WITH ORDINALITY AS t(w, o)
  WHERE w <> '' AND NOT (w = ANY (ARRAY[
    'the', 'and', 'cafe', 'caf', 'restaurant', 'bar', 'pub', 'kitchen', 'house', 'grill', 'bakery', 'coffee',
    'eatery', 'bistro', 'dining', 'diner', 'club', 'co', 'shop', 'store', 'ramen', 'pizza', 'pizzeria', 'sushi',
    'bbq', 'dumpling', 'dumplings', 'noodle', 'noodles', 'thai', 'korean', 'japanese', 'chinese', 'vietnamese',
    'italian', 'indian', 'yum', 'cha', 'dim', 'sum', 'tea', 'dessert', 'desserts', 'gelato', 'burger', 'burgers',
    'bakehouse', 'patisserie', 'sydney', 'melbourne', 'street', 'st', 'road', 'rd',
    'asian', 'supermarket', 'supermarkets', 'market', 'markets', 'mart', 'grocer', 'grocers', 'grocery',
    'food', 'foods', 'wine', 'lounge', 'express', 'deli', 'eats']));
$$;

-- The name key without the venue's own suburb: Google often adds the branch's suburb to the name
-- ("Brewtown Newtown", "Sample Coffee – Marrickville"), while a post just says "Brewtown". Empty when that
-- would leave fewer than 4 characters, so a name never shrinks to nothing.
CREATE FUNCTION public.venue_branch_key(p_name text, p_suburb text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT CASE WHEN char_length(k) >= 4 THEN k ELSE '' END
  FROM (
    SELECT coalesce(string_agg(w, ' ' ORDER BY o), '') AS k
    FROM unnest(string_to_array(public.venue_name_key(p_name), ' ')) WITH ORDINALITY AS t(w, o)
    WHERE NOT (w = ANY (string_to_array(public.venue_words(p_suburb), ' ')))
  ) x;
$$;

-- A place as words, with street types written one way ("Quay Street" = "Quay St") and without numbers,
-- unit words, states, the country or city names. Empty for "Sydney NSW 2000" (no real location).
CREATE FUNCTION public.venue_place_key(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT coalesce(string_agg(w, ' ' ORDER BY o), '')
  FROM unnest(string_to_array(
    regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
      public.venue_words(p_text),
      '\mstreet\M', 'st', 'g'), '\mroad\M', 'rd', 'g'), '\mavenue\M', 'ave', 'g'), '\mlane\M', 'ln', 'g'),
      '\mparade\M', 'pde', 'g'), '\mplace\M', 'pl', 'g'), '\mhighway\M', 'hwy', 'g'),
    ' ')) WITH ORDINALITY AS t(w, o)
  WHERE w <> '' AND w !~ '\d' AND NOT (w = ANY (ARRAY[
    'shop', 'shops', 'level', 'lvl', 'lower', 'upper', 'ground', 'lg', 'g', 'unit', 'suite', 'kiosk', 'stall',
    'shopping', 'centre', 'center', 'nsw', 'vic', 'qld', 'wa', 'sa', 'tas', 'act', 'nt', 'australia', 'new',
    'south', 'wales', 'victoria', 'queensland', 'sydney', 'melbourne', 'brisbane', 'perth', 'adelaide',
    'canberra', 'hobart', 'darwin', 'cbd', 'city', 'au']));
$$;

-- Whether the place the AI read points at this venue: its suburb, or a part of its address.
CREATE FUNCTION public.venue_place_matches(p_place text, p_suburb text, p_address text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  WITH said AS (SELECT ' ' || public.venue_place_key(p_place) || ' ' AS words)
  SELECT EXISTS (
    SELECT 1 FROM said, unnest(array_append(string_to_array(coalesce(p_address, ''), ','), coalesce(p_suburb, ''))) AS part
    WHERE char_length(public.venue_place_key(part)) >= 4
      AND said.words LIKE '% ' || public.venue_place_key(part) || ' %');
$$;

CREATE FUNCTION public.venues_for_names(p_venues jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  item jsonb;
  name_key text;
  place text;
  vague boolean;
  named integer;
  located integer;
  pick public.venues;
  taken uuid[] := '{}';
  result jsonb := '[]'::jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to save a venue' USING errcode = '42501';
  END IF;
  IF jsonb_typeof(p_venues) IS DISTINCT FROM 'array' THEN
    RETURN '[]'::jsonb;
  END IF;
  FOR item IN SELECT e FROM jsonb_array_elements(p_venues) WITH ORDINALITY AS t(e, o) ORDER BY o LIMIT 10 LOOP
    pick := NULL;
    name_key := public.venue_name_key(left(item->>'name', 200));
    place := left(coalesce(item->>'address', ''), 500);
    vague := public.venue_place_key(place) = '';
    IF char_length(name_key) >= 4 THEN
      SELECT count(*), count(*) FILTER (WHERE NOT vague AND public.venue_place_matches(place, v.suburb, v.address))
        INTO named, located
      FROM public.venues v
      WHERE v.verification = 'google_verified' AND name_key IN (public.venue_name_key(v.name), public.venue_branch_key(v.name, v.suburb));
      IF located = 1 OR (vague AND named = 1) THEN
        SELECT v.* INTO pick
        FROM public.venues v
        WHERE v.verification = 'google_verified' AND name_key IN (public.venue_name_key(v.name), public.venue_branch_key(v.name, v.suburb))
          AND (vague OR public.venue_place_matches(place, v.suburb, v.address))
        LIMIT 1;
      END IF;
    END IF;
    -- One venue is offered once, for the first name that found it.
    IF pick.id IS NOT NULL AND NOT pick.id = ANY (taken) THEN
      taken := taken || pick.id;
      result := result || jsonb_build_array(jsonb_build_object(
        'id', pick.id, 'name', pick.name, 'address', pick.address, 'suburb', pick.suburb,
        'lat', pick.lat, 'lon', pick.lon, 'category', pick.category, 'sure', NOT vague));
    ELSE
      result := result || jsonb_build_array(NULL::jsonb);
    END IF;
  END LOOP;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.venues_for_names(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.venues_for_names(jsonb) TO authenticated;

ALTER TABLE public.ai_save_results
  ADD COLUMN from_our_venues smallint NOT NULL DEFAULT 0 CHECK (from_our_venues BETWEEN 0 AND 20),
  ADD COLUMN used_web_search boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.ai_save_results.from_our_venues IS 'Venues in this attempt found among the venues The Unsaved already has (no Google, no web search).';
COMMENT ON COLUMN public.ai_save_results.used_web_search IS 'The AI with web search ran in this attempt.';
