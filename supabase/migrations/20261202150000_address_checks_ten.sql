/*
# "Is this address correct?": ten, the saver counts, no totals shown

Founder decisions, 2 Dec 2026, after 20261202140000_address_checks:
- Yes must lead No by 10 (was 5), so a few accidental taps cannot confirm an address.
- The person who saved the venue may confirm it too: checking it on Maps is real work. Still one
  answer per person per place, so they are only ever one of the ten.
- The page no longer shows how many people answered (people copy a visible count), so the functions
  return only whether the place is confirmed and the caller's own answer.

Unchanged: one answer per person per place, accounts under a day old refused, Google-confirmed venues
refused, nobody reads or writes the table directly, answers counted per name and address.

Rollback: supabase/rollback/20261202150000_address_checks_ten.rollback.sql
*/

DROP FUNCTION public.answer_address_check(uuid, boolean);
DROP FUNCTION public.get_address_check(uuid);
DROP FUNCTION public.address_check_totals(text, uuid);

CREATE FUNCTION public.address_check_totals(p_key text, p_user uuid)
RETURNS TABLE (my_answer boolean, confirmed boolean)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT (SELECT c.correct FROM address_checks c WHERE c.place_key = p_key AND c.user_id = p_user),
         count(*) FILTER (WHERE correct) - count(*) FILTER (WHERE NOT correct) >= 10
  FROM address_checks WHERE place_key = p_key;
$$;
REVOKE ALL ON FUNCTION public.address_check_totals(text, uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.get_address_check(p_venue uuid)
RETURNS TABLE (my_answer boolean, confirmed boolean)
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
RETURNS TABLE (my_answer boolean, confirmed boolean)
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
