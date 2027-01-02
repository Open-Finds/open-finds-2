/*
# Find a known venue from the @handle a caption tags

A different post about a venue that is already saved still asked the AI. Most food posts tag the
venue's own account (@appizzabar), so AI Save now remembers which account belongs to which
shared venue and checks the caption's @handles before any AI.

## venue_handles
One row per (handle, venue). Kept lower case, without "@". Read and written only through the two
functions below (no table access for app users).

A handle is only remembered for a venue when it clearly is that venue's account: after a save
linked to a Google-confirmed venue, and only when the handle starts with the venue's name
(letters and digits only, a leading "the" ignored, the name at least 5 characters):
  "Appizza" + @appizzabar, "Westwood" + @westwood.newtown, "Metro Brew'In" + @metrobrewin.
A creator's own account ("@sydneyfoodie") never matches a venue name, so it is never stored, and
nobody can attach an unrelated account to a venue.

## venues_for_handles(handles)
The Google-confirmed venues those handles belong to, up to 10. A handle that belongs to more than
one venue (a chain account such as @chatime_au, shared by every branch) is skipped: the AI and
Google then pick the branch as before.

Both functions are SECURITY DEFINER over a table with no app-user access; they act only for
auth.uid() and return public venue details only.

Rollback: supabase/rollback/20261203140000_venue_handles.rollback.sql
*/

CREATE TABLE public.venue_handles (
  handle text NOT NULL CHECK (handle ~ '^[a-z0-9._]{2,30}$'),
  venue_id uuid NOT NULL REFERENCES public.venues(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (handle, venue_id)
);
COMMENT ON TABLE public.venue_handles IS
  'Social accounts that belong to a shared venue (lower case, no @). Used by AI Save to skip the AI.';

ALTER TABLE public.venue_handles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.venue_handles FROM PUBLIC, anon, authenticated;

-- Letters and digits only, lower case, without a leading "the".
CREATE FUNCTION public.handle_name_key(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT regexp_replace(regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', '', 'g'), '^the', '');
$$;

-- "@AppizzaBar" -> "appizzabar"; anything that is not a possible handle -> NULL.
CREATE FUNCTION public.clean_handle(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
  SELECT CASE WHEN h ~ '^[a-z0-9._]{2,30}$' THEN h END
  FROM (SELECT lower(regexp_replace(btrim(coalesce(p_text, '')), '^@+', '')) AS h) x;
$$;

CREATE FUNCTION public.remember_venue_handles(p_saved uuid, p_handles text[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller text := auth.uid()::text;
  place public.venues;
  name_key text;
  added integer := 0;
  n integer;
  h text;
BEGIN
  IF caller IS NULL THEN
    RAISE EXCEPTION 'Sign in to save a venue' USING errcode = '42501';
  END IF;
  SELECT v.* INTO place
  FROM public.saved_venues s
  JOIN public.venues v ON v.id = s.venue_id AND v.verification = 'google_verified'
  WHERE s.id = p_saved AND s.user_id = caller;
  IF NOT found THEN
    RETURN 0;
  END IF;
  name_key := public.handle_name_key(place.name);
  IF char_length(name_key) < 5 THEN
    RETURN 0;
  END IF;
  FOR h IN SELECT DISTINCT public.clean_handle(x) FROM unnest((coalesce(p_handles, '{}'::text[]))[1:10]) AS x LOOP
    IF h IS NOT NULL AND starts_with(public.handle_name_key(h), name_key) THEN
      INSERT INTO public.venue_handles (handle, venue_id) VALUES (h, place.id) ON CONFLICT DO NOTHING;
      GET DIAGNOSTICS n = ROW_COUNT;
      added := added + n;
    END IF;
  END LOOP;
  RETURN added;
END;
$$;
REVOKE ALL ON FUNCTION public.remember_venue_handles(uuid, text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.remember_venue_handles(uuid, text[]) TO authenticated;

CREATE FUNCTION public.venues_for_handles(p_handles text[])
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to save a venue' USING errcode = '42501';
  END IF;
  WITH asked AS (
    SELECT DISTINCT public.clean_handle(x) AS handle, min(o) AS position
    FROM unnest((coalesce(p_handles, '{}'::text[]))[1:20]) WITH ORDINALITY AS t(x, o)
    GROUP BY 1
  ), owned AS (
    -- Only handles that belong to exactly one confirmed venue.
    SELECT a.handle, a.position, min(v.id::text)::uuid AS venue_id
    FROM asked a
    JOIN public.venue_handles h ON h.handle = a.handle
    JOIN public.venues v ON v.id = h.venue_id AND v.verification = 'google_verified'
    WHERE a.handle IS NOT NULL
    GROUP BY a.handle, a.position
    HAVING count(*) = 1
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', v.id, 'name', v.name, 'address', v.address, 'suburb', v.suburb,
      'lat', v.lat, 'lon', v.lon, 'category', v.category, 'handle', o.handle) ORDER BY o.position), '[]'::jsonb)
    INTO result
  FROM (SELECT DISTINCT ON (venue_id) * FROM owned ORDER BY venue_id, position) o
  JOIN public.venues v ON v.id = o.venue_id;
  RETURN (SELECT coalesce(jsonb_agg(e), '[]'::jsonb) FROM (
    SELECT e FROM jsonb_array_elements(result) e LIMIT 10) x);
END;
$$;
REVOKE ALL ON FUNCTION public.venues_for_handles(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.venues_for_handles(text[]) TO authenticated;
