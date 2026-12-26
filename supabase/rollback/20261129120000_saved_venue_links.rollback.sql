-- ROLLBACK for supabase/migrations/20261129120000_saved_venue_links.sql
-- Undoes: the saved_venue_links table, link recording, and the branch-aware name-and-address rule.
-- Puts back save_verified_venue (20261124120000) and save_shared_venue (20261118130000) as they were.
-- Refuses to run when undoing would lose data or break the old rule:
--   - any save has more than one link (extra links would be deleted), or
--   - one person has two saves with the same name and address (the old index cannot be rebuilt).
-- Safe to run twice.

DO $$
BEGIN
  IF to_regclass('public.saved_venue_links') IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.saved_venue_links GROUP BY saved_venue_id HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Refusing to roll back: some saves have more than one link, which would be lost.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.saved_venues WHERE NOT legacy_duplicate
    GROUP BY user_id, lower(btrim(name)), lower(btrim(address)) HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'Refusing to roll back: a person has two saves with the same name and address (branches).';
  END IF;
END $$;

DROP TRIGGER IF EXISTS saved_venues_record_link ON public.saved_venues;
DROP TRIGGER IF EXISTS saved_venues_unlinked_name_rule ON public.saved_venues;
DROP FUNCTION IF EXISTS public.record_saved_venue_main_link();
DROP FUNCTION IF EXISTS public.check_unlinked_saved_venue();

DROP INDEX IF EXISTS public.saved_venues_one_per_venue;
CREATE UNIQUE INDEX saved_venues_one_per_venue
  ON public.saved_venues (user_id, lower(btrim(name)), lower(btrim(address)))
  WHERE NOT legacy_duplicate;

CREATE OR REPLACE FUNCTION public.save_verified_venue(p_user uuid, p_place jsonb, p_save jsonb)
RETURNS public.saved_venues
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  caller text := p_user::text;
  place_id text := p_place->>'google_place_id';
  place_name text := btrim(p_place->>'name');
  place_address text := btrim(p_place->>'address');
  place_suburb text := nullif(btrim(coalesce(p_place->>'suburb', '')), '');
  place_category text := p_place->>'category';
  place_lat double precision;
  place_lon double precision;
  save_name text := btrim(p_save->>'name');
  save_address text := btrim(p_save->>'address');
  source_link text := p_save->>'link';
  save_type text := p_save->>'type';
  venue uuid;
  result public.saved_venues;
BEGIN
  IF p_user IS NULL THEN
    RAISE EXCEPTION 'A user is required' USING errcode = '22023';
  END IF;
  IF jsonb_typeof(p_place->'lat') IS DISTINCT FROM 'number' OR jsonb_typeof(p_place->'lon') IS DISTINCT FROM 'number' THEN
    RAISE EXCEPTION 'Invalid venue details' USING errcode = '22023';
  END IF;
  place_lat := (p_place->>'lat')::double precision;
  place_lon := (p_place->>'lon')::double precision;
  IF place_id IS NULL OR char_length(place_id) NOT BETWEEN 10 AND 300 OR place_id !~ '^[A-Za-z0-9_-]+$'
    OR coalesce(char_length(place_name), 0) NOT BETWEEN 1 AND 200
    OR coalesce(char_length(place_address), 0) NOT BETWEEN 1 AND 500
    OR place_category IS NULL
    OR place_category NOT IN ('food', 'dessert', 'cafe', 'bar', 'nightlife', 'activity', 'outdoors') THEN
    RAISE EXCEPTION 'Invalid venue details' USING errcode = '22023';
  END IF;
  IF coalesce(char_length(save_name), 0) NOT BETWEEN 1 AND 200 THEN save_name := place_name; END IF;
  IF coalesce(char_length(save_address), 0) NOT BETWEEN 1 AND 500 THEN save_address := place_address; END IF;
  IF source_link IS NOT NULL AND (char_length(source_link) > 2048 OR source_link !~ '^https://') THEN
    source_link := NULL;
  END IF;
  IF save_type IS NULL OR save_type NOT IN ('food', 'dessert', 'bar', 'activity') THEN
    save_type := CASE place_category
      WHEN 'cafe' THEN 'food' WHEN 'nightlife' THEN 'bar' WHEN 'outdoors' THEN 'activity' ELSE place_category END;
  END IF;

  INSERT INTO public.venues (google_place_id, name, address, suburb, lat, lon, category, verification, verified_at)
    VALUES (place_id, place_name, place_address, place_suburb, place_lat, place_lon, place_category, 'google_verified', now())
  ON CONFLICT (google_place_id) DO UPDATE SET
    name = excluded.name,
    address = excluded.address,
    suburb = coalesce(excluded.suburb, public.venues.suburb),
    lat = excluded.lat,
    lon = excluded.lon,
    verification = 'google_verified',
    verified_at = excluded.verified_at
  RETURNING id INTO venue;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    caller || ':' || lower(save_name) || ':' || lower(save_address), 0));

  SELECT * INTO result FROM public.saved_venues
    WHERE user_id = caller AND venue_id = venue
    ORDER BY legacy_duplicate, created_at, id LIMIT 1;
  IF found THEN RETURN result; END IF;

  SELECT * INTO result FROM public.saved_venues
    WHERE user_id = caller
      AND lower(btrim(name)) = lower(save_name)
      AND lower(btrim(address)) = lower(save_address)
    ORDER BY legacy_duplicate, created_at, id LIMIT 1;
  IF found THEN
    IF result.venue_id IS NULL THEN
      UPDATE public.saved_venues SET venue_id = venue WHERE id = result.id RETURNING * INTO result;
    END IF;
    RETURN result;
  END IF;

  INSERT INTO public.saved_venues (user_id, name, address, type, link, lat, lon, venue_id)
    VALUES (caller, save_name, save_address, save_type, source_link, place_lat, place_lon, venue)
    RETURNING * INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.save_verified_venue(uuid, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_verified_venue(uuid, jsonb, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.save_shared_venue(p_venue jsonb)
RETURNS public.saved_venues
LANGUAGE plpgsql
SET search_path = ''
AS $$
declare
  caller text := auth.uid()::text;
  source text := p_venue->>'link';
  venue_name text := btrim(p_venue->>'name');
  venue_address text := btrim(p_venue->>'address');
  result public.saved_venues;
begin
  if caller is null then raise exception 'Sign in to save a shared venue'; end if;
  if source is null or length(source) > 2048 or source !~ '^https://'
    or coalesce(venue_name, '') = ''
    or coalesce(venue_address, '') = '' then
    raise exception 'A venue name, address, and HTTPS source are required';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    caller || ':' || lower(venue_name) || ':' || lower(venue_address), 0));
  select * into result from public.saved_venues
    where user_id = caller
      and lower(btrim(name)) = lower(venue_name)
      and lower(btrim(address)) = lower(venue_address)
    order by legacy_duplicate, created_at, id limit 1;
  if found then return result; end if;
  insert into public.saved_venues (user_id, name, address, type, link, lat, lon)
    values (caller, venue_name, venue_address, p_venue->>'type',
      source, (p_venue->>'lat')::double precision, (p_venue->>'lon')::double precision)
    returning * into result;
  return result;
end;
$$;

DROP TABLE IF EXISTS public.saved_venue_links;
DROP FUNCTION IF EXISTS public.record_saved_venue_link(uuid, text);
DROP FUNCTION IF EXISTS public.saved_venue_links_guard();
DROP FUNCTION IF EXISTS public.venue_link_key(text);
