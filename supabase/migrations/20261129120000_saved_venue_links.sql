/*
# Saved venue links, and same-address branches

## 1. Every link is kept
A save had room for one link, so a second reel about a venue the person had
already saved was dropped. `saved_venue_links` holds one row per post per save:
one venue, one save, many links.

- Every way of saving records its link here: a database trigger records the
  link of each new save, and both save functions add the new link when they
  return a save the person already has.
- The same post is stored once per save. Instagram and TikTok tracking text
  (`?igsh=...`) is ignored when comparing (`venue_link_key`).
- `saved_venues.link` stays as the save's main link, so current screens and
  sharing keep working unchanged.
- Private: only the owner can read, add or remove their links. At most 20 per save.
- Existing links are copied in as each save's first link.

## 2. Two branches with the same name and address
The name-and-address rule stopped a person saving two Google places whose text
matches (two outlets in one centre), and `save_verified_venue` then returned the
wrong branch. Now:

- Saves linked to a shared venue are told apart by that venue (Google's place):
  the existing one-save-per-venue rule (20261123120000) covers them.
- Saves without a shared venue still cannot repeat a name and address, either
  among themselves (unique index) or against a linked save (trigger, serialised
  with the same advisory lock key as the save functions).
- When an unconfirmed save matches two saved branches, the new link is attached
  to neither rather than guessed.

Rollback: supabase/rollback/20261129120000_saved_venue_links.rollback.sql
*/

-- Compares links without tracking text: scheme, "www."/"m.", fragment and trailing slash ignored,
-- the host in lower case, the path as written (Instagram codes are case-sensitive).
CREATE FUNCTION public.venue_link_key(p_link text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $$
DECLARE
  rest text := regexp_replace(split_part(btrim(p_link), '#', 1), '^https?://(www\.|m\.)?', '', 'i');
  host text := lower(split_part(rest, '/', 1));
  path text := substr(rest, char_length(split_part(rest, '/', 1)) + 1);
BEGIN
  IF host ~ '(^|\.)(instagram\.com|tiktok\.com)$' THEN
    path := split_part(path, '?', 1);
  END IF;
  RETURN host || rtrim(path, '/');
END;
$$;

CREATE TABLE public.saved_venue_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  saved_venue_id uuid NOT NULL REFERENCES public.saved_venues(id) ON DELETE CASCADE,
  -- Always the save's owner: set by the guard below, never by the caller.
  user_id text NOT NULL,
  link text NOT NULL CHECK (char_length(link) <= 2048 AND link ~* '^https?://[^[:space:]]+$'),
  link_key text GENERATED ALWAYS AS (public.venue_link_key(link)) STORED,
  created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.saved_venue_links IS
  'Every post a person saved a venue from: one row per post per save. Private to the owner.';

CREATE UNIQUE INDEX saved_venue_links_one_per_post ON public.saved_venue_links (saved_venue_id, link_key);
CREATE INDEX saved_venue_links_user_idx ON public.saved_venue_links (user_id);

ALTER TABLE public.saved_venue_links ENABLE ROW LEVEL SECURITY;

-- Supabase grants every API role full access to new tables by default: close it,
-- then open reading, adding and removing your own links. Links are never edited.
REVOKE ALL ON public.saved_venue_links FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.saved_venue_links TO authenticated;

CREATE POLICY "select_own_saved_venue_links" ON public.saved_venue_links FOR SELECT
  TO authenticated USING (user_id = auth.uid()::text);
CREATE POLICY "insert_own_saved_venue_links" ON public.saved_venue_links FOR INSERT
  TO authenticated WITH CHECK (
    user_id = auth.uid()::text
    AND EXISTS (SELECT 1 FROM public.saved_venues s
                 WHERE s.id = saved_venue_id AND s.user_id = auth.uid()::text));
CREATE POLICY "delete_own_saved_venue_links" ON public.saved_venue_links FOR DELETE
  TO authenticated USING (user_id = auth.uid()::text);

-- Owner comes from the save (the caller only sees their own saves), links are never
-- changed, and a save keeps at most 20.
CREATE FUNCTION public.saved_venue_links_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  owner text;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Saved links cannot be changed' USING errcode = '42501';
  END IF;
  SELECT s.user_id INTO owner FROM public.saved_venues s WHERE s.id = NEW.saved_venue_id;
  IF owner IS NULL THEN
    RAISE EXCEPTION 'Saved venue not found' USING errcode = '23503';
  END IF;
  NEW.user_id := owner;
  NEW.link := btrim(NEW.link);
  IF (SELECT count(*) FROM public.saved_venue_links l WHERE l.saved_venue_id = NEW.saved_venue_id) >= 20 THEN
    RAISE EXCEPTION 'A saved venue keeps at most 20 links' USING errcode = '54000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.saved_venue_links_guard() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER saved_venue_links_guard
BEFORE INSERT OR UPDATE ON public.saved_venue_links
FOR EACH ROW EXECUTE FUNCTION public.saved_venue_links_guard();

-- Adds a link to a save when it is a usable web link, is new, and there is room.
-- Runs with the caller's rights (row security applies), so signed-in people may call it:
-- it can only add links to their own saves, which they can already do directly.
CREATE FUNCTION public.record_saved_venue_link(p_saved uuid, p_link text)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  clean text := btrim(p_link);
BEGIN
  IF p_saved IS NULL OR clean IS NULL OR char_length(clean) > 2048 OR clean !~* '^https?://[^[:space:]]+$' THEN
    RETURN;
  END IF;
  IF (SELECT count(*) FROM public.saved_venue_links WHERE saved_venue_id = p_saved) >= 20 THEN
    RETURN;
  END IF;
  INSERT INTO public.saved_venue_links (saved_venue_id, link) VALUES (p_saved, clean)
    ON CONFLICT (saved_venue_id, link_key) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public.record_saved_venue_link(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_saved_venue_link(uuid, text) TO authenticated, service_role;

-- Every save's link is recorded, however it was saved.
CREATE FUNCTION public.record_saved_venue_main_link()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.link IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.link IS DISTINCT FROM OLD.link) THEN
    PERFORM public.record_saved_venue_link(NEW.id, NEW.link);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.record_saved_venue_main_link() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER saved_venues_record_link
AFTER INSERT OR UPDATE OF link ON public.saved_venues
FOR EACH ROW EXECUTE FUNCTION public.record_saved_venue_main_link();

-- Existing links become each save's first link (legacy duplicates included: they are still the person's rows).
INSERT INTO public.saved_venue_links (saved_venue_id, link, created_at)
SELECT id, btrim(link), created_at
FROM public.saved_venues
WHERE link IS NOT NULL
  AND char_length(btrim(link)) <= 2048
  AND btrim(link) ~* '^https?://[^[:space:]]+$'
ON CONFLICT (saved_venue_id, link_key) DO NOTHING;

-- Name and address rule: only for saves without a shared venue. The new index covers fewer
-- rows than the old one, so it cannot fail on existing data.
DROP INDEX public.saved_venues_one_per_venue;
CREATE UNIQUE INDEX saved_venues_one_per_venue
  ON public.saved_venues (user_id, lower(btrim(name)), lower(btrim(address)))
  WHERE NOT legacy_duplicate AND venue_id IS NULL;

-- A save without a shared venue may not repeat the name and address of a linked one either.
-- Runs after the other row triggers (named later), so it sees a link cleared by an address edit.
CREATE FUNCTION public.check_unlinked_saved_venue()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.venue_id IS NOT NULL OR NEW.legacy_duplicate THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.venue_id IS NULL
    AND lower(btrim(NEW.name)) = lower(btrim(OLD.name))
    AND lower(btrim(NEW.address)) = lower(btrim(OLD.address)) THEN
    RETURN NEW;
  END IF;
  -- Same key as save_shared_venue and save_verified_venue.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    NEW.user_id || ':' || lower(btrim(NEW.name)) || ':' || lower(btrim(NEW.address)), 0));
  IF EXISTS (SELECT 1 FROM public.saved_venues s
              WHERE s.user_id = NEW.user_id AND s.id <> NEW.id
                AND s.venue_id IS NOT NULL AND NOT s.legacy_duplicate
                AND lower(btrim(s.name)) = lower(btrim(NEW.name))
                AND lower(btrim(s.address)) = lower(btrim(NEW.address))) THEN
    -- The same code as the unique index, so the app treats both alike.
    RAISE EXCEPTION 'You already have a venue with that name and address.' USING errcode = '23505';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.check_unlinked_saved_venue() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER saved_venues_unlinked_name_rule
BEFORE INSERT OR UPDATE ON public.saved_venues
FOR EACH ROW EXECUTE FUNCTION public.check_unlinked_saved_venue();

-- Same as 20261124120000, except: a save already linked to this venue gains the new link,
-- and only an unlinked save is matched by name and address (a linked one is another branch).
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

  -- Same key as save_shared_venue: one save per person per name and address at a time.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    caller || ':' || lower(save_name) || ':' || lower(save_address), 0));

  SELECT * INTO result FROM public.saved_venues
    WHERE user_id = caller AND venue_id = venue
    ORDER BY legacy_duplicate, created_at, id LIMIT 1;
  IF found THEN
    PERFORM public.record_saved_venue_link(result.id, source_link);
    RETURN result;
  END IF;

  SELECT * INTO result FROM public.saved_venues
    WHERE user_id = caller
      AND venue_id IS NULL
      AND lower(btrim(name)) = lower(save_name)
      AND lower(btrim(address)) = lower(save_address)
    ORDER BY legacy_duplicate, created_at, id LIMIT 1;
  IF found THEN
    UPDATE public.saved_venues SET venue_id = venue WHERE id = result.id RETURNING * INTO result;
    PERFORM public.record_saved_venue_link(result.id, source_link);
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

-- Same as 20261118130000, except an existing save gains the new link, unless two saved
-- branches share this name and address (then the link would be a guess).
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
  matches int;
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
  select count(*) into matches from public.saved_venues
    where user_id = caller
      and lower(btrim(name)) = lower(venue_name)
      and lower(btrim(address)) = lower(venue_address)
      and not legacy_duplicate;
  select * into result from public.saved_venues
    where user_id = caller
      and lower(btrim(name)) = lower(venue_name)
      and lower(btrim(address)) = lower(venue_address)
    order by legacy_duplicate, created_at, id limit 1;
  if found then
    if matches <= 1 then perform public.record_saved_venue_link(result.id, source); end if;
    return result;
  end if;
  insert into public.saved_venues (user_id, name, address, type, link, lat, lon)
    values (caller, venue_name, venue_address, p_venue->>'type',
      source, (p_venue->>'lat')::double precision, (p_venue->>'lon')::double precision)
    returning * into result;
  return result;
end;
$$;
