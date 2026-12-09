-- Itinerary stops show the venue's photo (founder, 8 Dec), for guests too.
-- The photo is copied from the matching saved venue (plan owner's, or the
-- person adding the stop) by a trigger, so clients never choose the URL.

ALTER TABLE public.stops ADD COLUMN IF NOT EXISTS photo_url text;

-- Backfill existing stops (before the trigger exists, so it keeps these) from the plan owner's saves.
UPDATE public.stops s
SET photo_url = (
  SELECT v.photo_url FROM saved_venues v JOIN plans p ON p.id = s.plan_id
  WHERE v.photo_url IS NOT NULL AND v.user_id::text = p.owner_id::text
    AND lower(btrim(v.name)) = lower(btrim(s.name))
  ORDER BY (lower(btrim(v.address)) = lower(btrim(s.address))) DESC
  LIMIT 1)
WHERE s.photo_url IS NULL;

CREATE OR REPLACE FUNCTION public.fill_stop_photo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Definer: reads only the plan owner's (or caller's) own saved venue photo
  -- for this stop's name; nothing else is exposed.
  IF TG_OP = 'UPDATE' AND NEW.name IS NOT DISTINCT FROM OLD.name
     AND NEW.address IS NOT DISTINCT FROM OLD.address THEN
    NEW.photo_url := OLD.photo_url;
    RETURN NEW;
  END IF;
  SELECT v.photo_url INTO NEW.photo_url
  FROM saved_venues v
  JOIN plans p ON p.id = NEW.plan_id
  WHERE v.photo_url IS NOT NULL
    AND v.user_id::text IN (p.owner_id::text, COALESCE(auth.uid()::text, ''))
    AND lower(btrim(v.name)) = lower(btrim(NEW.name))
  ORDER BY (lower(btrim(v.address)) = lower(btrim(NEW.address))) DESC,
           (v.user_id::text = p.owner_id::text) DESC
  LIMIT 1;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fill_stop_photo() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS fill_stop_photo ON public.stops;
CREATE TRIGGER fill_stop_photo
BEFORE INSERT OR UPDATE ON public.stops
FOR EACH ROW EXECUTE FUNCTION public.fill_stop_photo();
