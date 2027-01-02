-- Undo 20261202150000_address_checks_ten.sql: back to five, saver refused, totals returned.
-- Answers already stored are kept. Deploy app code that expects yes_count/no_count first.
-- Steps: run 20261202140000_address_checks.rollback.sql, then re-apply
-- supabase/migrations/20261202140000_address_checks.sql (answers are lost by that rollback;
-- copy public.address_checks aside first if they must be kept).
DROP FUNCTION IF EXISTS public.answer_address_check(uuid, boolean);
DROP FUNCTION IF EXISTS public.get_address_check(uuid);
DROP FUNCTION IF EXISTS public.address_check_totals(text, uuid);
