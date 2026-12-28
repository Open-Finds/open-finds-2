/*
# Faster access rules, and indexes for the links between tables (founder's speed request, 28 Dec 2026)

## Rules
A rule that says auth.uid() works it out again for every row. (SELECT auth.uid()) works it out once for the whole question.
Same for is_admin(), is_manager(), is_staff() and app_request_device_id(), which also depend only on who is asking.
The meaning is exactly the same: each rule is rewritten word for word from what the database has now, and the block stops
with an error, changing nothing, if a rewritten rule differs by anything but the wrapping.

## Indexes
One for each foreign key without one. Deleting a person, plan or place, and looking things up through them, no longer reads whole
tables. Tables that exist only on staging are left out. Nothing is dropped.

Rollback: supabase/rollback/20270121120000_faster_rules_and_indexes.rollback.sql
*/
DO $$
DECLARE
  r record; v_name text; v_using text; v_check text;
  -- The functions of who is asking, as Postgres writes them.
  c_calls constant text[] := ARRAY['auth.uid()', 'is_admin()', 'is_manager()', 'is_staff()', 'app_request_device_id()'];
BEGIN
  FOR r IN SELECT schemaname, tablename, policyname, qual, with_check FROM pg_policies WHERE schemaname = 'public' LOOP
    v_using := r.qual; v_check := r.with_check;
    FOREACH v_name IN ARRAY c_calls LOOP
      -- Already wrapped ones are unwrapped first, so nothing is ever wrapped twice.
      v_using := replace(replace(v_using, format('( SELECT %s AS %s)', v_name, regexp_replace(v_name, '^auth\.|\(\)$', '', 'g')), v_name), v_name, format('(SELECT %s)', v_name));
      v_check := replace(replace(v_check, format('( SELECT %s AS %s)', v_name, regexp_replace(v_name, '^auth\.|\(\)$', '', 'g')), v_name), v_name, format('(SELECT %s)', v_name));
    END LOOP;
    IF v_using IS DISTINCT FROM r.qual OR v_check IS DISTINCT FROM r.with_check THEN
      EXECUTE format('ALTER POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename)
        || CASE WHEN v_using IS NOT NULL THEN format(' USING (%s)', v_using) ELSE '' END
        || CASE WHEN v_check IS NOT NULL THEN format(' WITH CHECK (%s)', v_check) ELSE '' END;
      -- Read back and compared without any wrapping.
      PERFORM 1 FROM pg_policies p WHERE p.schemaname = r.schemaname AND p.tablename = r.tablename AND p.policyname = r.policyname
        AND regexp_replace(COALESCE(p.qual, '-'), '\( SELECT ((auth\.)?\w+\(\)) AS \w+\)', '\1', 'g') = regexp_replace(COALESCE(r.qual, '-'), '\( SELECT ((auth\.)?\w+\(\)) AS \w+\)', '\1', 'g')
        AND regexp_replace(COALESCE(p.with_check, '-'), '\( SELECT ((auth\.)?\w+\(\)) AS \w+\)', '\1', 'g') = regexp_replace(COALESCE(r.with_check, '-'), '\( SELECT ((auth\.)?\w+\(\)) AS \w+\)', '\1', 'g');
      IF NOT FOUND THEN RAISE EXCEPTION 'The rule % on % would change its meaning', r.policyname, r.tablename; END IF;
    END IF;
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS address_checks_user_id_idx ON public.address_checks (user_id);
CREATE INDEX IF NOT EXISTS ai_save_results_saved_venue_id_idx ON public.ai_save_results (saved_venue_id);
CREATE INDEX IF NOT EXISTS ai_usage_user_id_idx ON public.ai_usage (user_id);
CREATE INDEX IF NOT EXISTS collection_members_added_by_idx ON public.collection_members (added_by);
CREATE INDEX IF NOT EXISTS collection_venues_added_by_idx ON public.collection_venues (added_by);
CREATE INDEX IF NOT EXISTS collections_user_id_idx ON public.collections (user_id);
CREATE INDEX IF NOT EXISTS commission_payouts_recorded_by_idx ON public.commission_payouts (recorded_by);
CREATE INDEX IF NOT EXISTS friend_group_members_user_id_idx ON public.friend_group_members (user_id);
CREATE INDEX IF NOT EXISTS friend_groups_owner_id_idx ON public.friend_groups (owner_id);
CREATE INDEX IF NOT EXISTS friendships_addressee_id_idx ON public.friendships (addressee_id);
CREATE INDEX IF NOT EXISTS friendships_requester_id_idx ON public.friendships (requester_id);
CREATE INDEX IF NOT EXISTS plan_cohosts_added_by_idx ON public.plan_cohosts (added_by);
CREATE INDEX IF NOT EXISTS plan_guest_passes_removed_user_id_idx ON public.plan_guest_passes (removed_user_id);
CREATE INDEX IF NOT EXISTS plan_invites_invited_by_idx ON public.plan_invites (invited_by);
CREATE INDEX IF NOT EXISTS plan_invites_plan_id_idx ON public.plan_invites (plan_id);
CREATE INDEX IF NOT EXISTS plan_removed_users_removed_by_idx ON public.plan_removed_users (removed_by);
CREATE INDEX IF NOT EXISTS plan_removed_users_user_id_idx ON public.plan_removed_users (user_id);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_id_idx ON public.push_subscriptions (user_id);
CREATE INDEX IF NOT EXISTS review_reminders_user_id_idx ON public.review_reminders (user_id);
CREATE INDEX IF NOT EXISTS shared_collection_members_user_id_idx ON public.shared_collection_members (user_id);
CREATE INDEX IF NOT EXISTS shared_collection_venues_added_by_idx ON public.shared_collection_venues (added_by);
CREATE INDEX IF NOT EXISTS shared_collection_venues_collection_id_idx ON public.shared_collection_venues (collection_id);
CREATE INDEX IF NOT EXISTS shared_collections_owner_id_idx ON public.shared_collections (owner_id);
CREATE INDEX IF NOT EXISTS venue_handles_venue_id_idx ON public.venue_handles (venue_id);
CREATE INDEX IF NOT EXISTS venue_ratings_user_id_idx ON public.venue_ratings (user_id);
