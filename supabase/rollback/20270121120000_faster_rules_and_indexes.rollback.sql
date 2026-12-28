-- Undoes 20270121120000_faster_rules_and_indexes.sql. The rules mean the same either way, so this is only ever needed to go back to the
-- exact earlier wording. No data changes.
DO $$
DECLARE r record; v_using text; v_check text;
BEGIN
  FOR r IN SELECT schemaname, tablename, policyname, qual, with_check FROM pg_policies WHERE schemaname = 'public' LOOP
    v_using := regexp_replace(r.qual, '\( SELECT ((auth\.)?\w+\(\)) AS \w+\)', '\1', 'g');
    v_check := regexp_replace(r.with_check, '\( SELECT ((auth\.)?\w+\(\)) AS \w+\)', '\1', 'g');
    IF v_using IS DISTINCT FROM r.qual OR v_check IS DISTINCT FROM r.with_check THEN
      EXECUTE format('ALTER POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename)
        || CASE WHEN v_using IS NOT NULL THEN format(' USING (%s)', v_using) ELSE '' END
        || CASE WHEN v_check IS NOT NULL THEN format(' WITH CHECK (%s)', v_check) ELSE '' END;
    END IF;
  END LOOP;
END $$;
DROP INDEX IF EXISTS public.address_checks_user_id_idx;
DROP INDEX IF EXISTS public.ai_save_results_saved_venue_id_idx;
DROP INDEX IF EXISTS public.ai_usage_user_id_idx;
DROP INDEX IF EXISTS public.collection_members_added_by_idx;
DROP INDEX IF EXISTS public.collection_venues_added_by_idx;
DROP INDEX IF EXISTS public.collections_user_id_idx;
DROP INDEX IF EXISTS public.commission_payouts_recorded_by_idx;
DROP INDEX IF EXISTS public.friend_group_members_user_id_idx;
DROP INDEX IF EXISTS public.friend_groups_owner_id_idx;
DROP INDEX IF EXISTS public.friendships_addressee_id_idx;
DROP INDEX IF EXISTS public.friendships_requester_id_idx;
DROP INDEX IF EXISTS public.plan_cohosts_added_by_idx;
DROP INDEX IF EXISTS public.plan_guest_passes_removed_user_id_idx;
DROP INDEX IF EXISTS public.plan_invites_invited_by_idx;
DROP INDEX IF EXISTS public.plan_invites_plan_id_idx;
DROP INDEX IF EXISTS public.plan_removed_users_removed_by_idx;
DROP INDEX IF EXISTS public.plan_removed_users_user_id_idx;
DROP INDEX IF EXISTS public.push_subscriptions_user_id_idx;
DROP INDEX IF EXISTS public.review_reminders_user_id_idx;
DROP INDEX IF EXISTS public.shared_collection_members_user_id_idx;
DROP INDEX IF EXISTS public.shared_collection_venues_added_by_idx;
DROP INDEX IF EXISTS public.shared_collection_venues_collection_id_idx;
DROP INDEX IF EXISTS public.shared_collections_owner_id_idx;
DROP INDEX IF EXISTS public.venue_handles_venue_id_idx;
DROP INDEX IF EXISTS public.venue_ratings_user_id_idx;
