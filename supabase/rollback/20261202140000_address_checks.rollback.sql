-- Undo 20261202140000_address_checks.sql. Loses every "Is this address correct?" answer.
-- Deploy app code that no longer calls get_address_check / answer_address_check first,
-- or venue pages fall back to showing the warning (the app treats a failed check as unconfirmed).
DROP FUNCTION IF EXISTS public.answer_address_check(uuid, boolean);
DROP FUNCTION IF EXISTS public.get_address_check(uuid);
DROP FUNCTION IF EXISTS public.address_check_totals(text, uuid);
DROP TABLE IF EXISTS public.address_checks;
DROP FUNCTION IF EXISTS public.address_check_key(text, text);
