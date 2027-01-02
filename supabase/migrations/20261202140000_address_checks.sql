/*
# "Is this address correct?" on venue pages

A venue whose address was never matched on Google Maps (no coordinates) shows a warning. People who
open its page can answer "Is this address correct?" Yes or No. When Yes answers outnumber No answers
by 5 or more, the address counts as confirmed by people and the warning goes (founder decision,
2 Dec 2026). A No pulls it back, so one wrong confirmation cannot stick.

## One count per place, not per save
Answers are stored against the place's name and address (`address_check_key`), so answers given on
any person's saved copy of the same place add up together. Changing a venue's name or address gives
it a new key, and its count starts again.

## Who can do what
- `address_checks` has row security on and no policies: nobody reads or writes it directly.
- `get_address_check(venue)`: anyone with the venue's link (the id is a random uuid). Returns only the
  Yes and No totals, whether it is confirmed, and the caller's own answer. Never who answered.
- `answer_address_check(venue, correct)`: signed-in people only. One answer per person per place
  (answering again changes it). Refused for the venue's own saver, for accounts less than a day old,
  and for a venue Google already confirmed.

Both functions are SECURITY DEFINER because the table has no policies; each reads only the one venue
asked for and writes only the caller's own answer.

Rollback: supabase/rollback/20261202140000_address_checks.rollback.sql
*/

CREATE FUNCTION public.address_check_key(p_name text, p_address text)
RETURNS text
LANGUAGE sql IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT lower(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'))
    || '|' || lower(regexp_replace(btrim(coalesce(p_address, '')), '\s+', ' ', 'g'));
$$;

CREATE TABLE public.address_checks (
  place_key text NOT NULL CHECK (char_length(place_key) BETWEEN 3 AND 1000),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  correct boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (place_key, user_id)
);

ALTER TABLE public.address_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.address_checks FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.address_checks IS
  'Yes/No answers to "Is this address correct?" for venues Google has not confirmed. One per person per place.';

/** Totals for one place. Confirmed when Yes leads No by 5 or more. */
CREATE FUNCTION public.address_check_totals(p_key text, p_user uuid)
RETURNS TABLE (yes_count integer, no_count integer, my_answer boolean, confirmed boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT y, n,
         (SELECT c.correct FROM address_checks c WHERE c.place_key = p_key AND c.user_id = p_user),
         y - n >= 5
  FROM (SELECT count(*) FILTER (WHERE correct)::integer AS y,
               count(*) FILTER (WHERE NOT correct)::integer AS n
        FROM address_checks WHERE place_key = p_key) t;
$$;
REVOKE ALL ON FUNCTION public.address_check_totals(text, uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.get_address_check(p_venue uuid)
RETURNS TABLE (yes_count integer, no_count integer, my_answer boolean, confirmed boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT t.*
  FROM saved_venues v,
       LATERAL address_check_totals(address_check_key(v.name, v.address), auth.uid()) t
  WHERE v.id = p_venue;
$$;
REVOKE ALL ON FUNCTION public.get_address_check(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_address_check(uuid) TO anon, authenticated;

CREATE FUNCTION public.answer_address_check(p_venue uuid, p_correct boolean)
RETURNS TABLE (yes_count integer, no_count integer, my_answer boolean, confirmed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  me uuid := auth.uid();
  v saved_venues;
  joined timestamptz;
  k text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'sign_in_required' USING ERRCODE = '42501';
  END IF;
  IF p_correct IS NULL THEN
    RAISE EXCEPTION 'answer_required' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v FROM saved_venues WHERE id = p_venue;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'venue_not_found' USING ERRCODE = 'P0002';
  END IF;
  IF v.lat IS NOT NULL AND v.lon IS NOT NULL THEN
    RAISE EXCEPTION 'already_confirmed' USING ERRCODE = '22023';
  END IF;
  IF v.user_id = me::text THEN
    RAISE EXCEPTION 'own_venue' USING ERRCODE = '42501';
  END IF;
  SELECT created_at INTO joined FROM auth.users WHERE id = me;
  IF joined IS NULL OR joined > now() - interval '1 day' THEN
    RAISE EXCEPTION 'account_too_new' USING ERRCODE = '42501';
  END IF;

  k := address_check_key(v.name, v.address);
  INSERT INTO address_checks (place_key, user_id, correct)
    VALUES (k, me, p_correct)
  ON CONFLICT (place_key, user_id) DO UPDATE
    SET correct = excluded.correct, updated_at = now();

  RETURN QUERY SELECT * FROM address_check_totals(k, me);
END;
$$;
REVOKE ALL ON FUNCTION public.answer_address_check(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.answer_address_check(uuid, boolean) TO authenticated;
