/*
# Close access nobody uses (security check, 29 Dec 2026)

Tightens only. Nothing in the app uses any of this:
- TRUNCATE, TRIGGER and REFERENCES on tables, for signed-in and signed-out people. Row security does not cover TRUNCATE.
- Reading secrets, limits and money tables that have no rule for anyone. Row security already returns nothing; now the door is shut too.
- Functions that answer only signed-in people, for signed-out ones.
  find_profile_by_username stays open: the sign-up screen calls it.

Rollback: supabase/rollback/20270120120000_close_unused_access.rollback.sql
*/
REVOKE TRUNCATE, TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON public.app_secrets, public.edge_rate_limits FROM anon, authenticated;
REVOKE ALL ON public.commission_payouts, public.credit_ledger, public.review_reminders FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_ai_usage_summary(integer), public.search_profiles(text), public.get_public_profiles(uuid[]),
  public.sponsored_venues(), public.my_credits() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ai_usage_summary(integer), public.search_profiles(text), public.get_public_profiles(uuid[]),
  public.sponsored_venues(), public.my_credits() TO authenticated, service_role;
