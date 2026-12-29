-- Undoes 20270120120000_close_unused_access.sql: opens again what it closed. No data changes.
GRANT TRUNCATE, TRIGGER, REFERENCES ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON public.app_secrets, public.edge_rate_limits TO anon, authenticated;
GRANT ALL ON public.commission_payouts, public.credit_ledger, public.review_reminders TO anon;
GRANT EXECUTE ON FUNCTION public.admin_ai_usage_summary(integer), public.search_profiles(text), public.get_public_profiles(uuid[]),
  public.sponsored_venues(), public.my_credits() TO anon;
