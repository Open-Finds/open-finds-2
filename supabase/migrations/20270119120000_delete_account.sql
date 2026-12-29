/*
# Delete my account (founder, 28 Dec 2026)

## New
- account_file_removals: photos still to be removed from storage after an account is gone. Closed to everyone but the server.
- account_deletion_check(user): what would happen, and whether something has to be settled first. Changes nothing.
- delete_account(user): deletes one account and everything that is only theirs, all or nothing.

Both functions are for the delete-account edge function only (service_role), which finds out who is asking from their sign-in.
SECURITY DEFINER because they reach closed tables and auth.users; nobody else may call them.

## What stays, on purpose
- An album other people added photos or places to goes to the one of them who joined first. The leaver's own photos, places,
  words and comments in it go. It is no longer shown to all friends, because those were the leaver's friends.
- Places Google confirmed (venues) are shared by everyone and hold nothing about who saved them.
- Counts of visits a venue pays for, without who made them.

Rollback: supabase/rollback/20270119120000_delete_account.rollback.sql
*/

CREATE TABLE IF NOT EXISTS public.account_file_removals (
  bucket text NOT NULL,
  /* A file, or a folder with everything in it when it ends in a slash. */
  path text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (bucket, path)
);
ALTER TABLE public.account_file_removals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_file_removals FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.account_file_removals TO service_role;

CREATE OR REPLACE FUNCTION public.account_deletion_check(p_user uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT jsonb_build_object(
    'blocked', CASE
      WHEN EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user AND p.role <> 'user') THEN 'team'
      -- A subscription that would still take money. One already set to end ("canceling") does not.
      WHEN EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_user AND p.stripe_subscription_id IS NOT NULL
                     AND p.subscription_status IN ('active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused')) THEN 'subscription'
      WHEN EXISTS (SELECT 1 FROM public.venue_partners v WHERE v.owner_id = p_user) THEN 'venue' END,
    'plans', (SELECT count(*) FROM public.plans p WHERE p.owner_id = p_user AND NOT p.canceled
                AND COALESCE(p.end_date, p.date) >= (now() AT TIME ZONE 'Australia/Sydney')::date),
    'albums_passed_on', (SELECT count(*) FROM public.friend_posts p WHERE p.user_id = p_user AND EXISTS (
        SELECT 1 FROM public.memory_members m WHERE m.post_id = p.id AND m.user_id <> p_user
          AND (EXISTS (SELECT 1 FROM public.memory_photos x WHERE x.post_id = p.id AND x.user_id = m.user_id)
            OR EXISTS (SELECT 1 FROM public.memory_places x WHERE x.post_id = p.id AND x.user_id = m.user_id)))));
$$;

CREATE OR REPLACE FUNCTION public.delete_account(p_user uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  v_blocked text;
  v_today date := (now() AT TIME ZONE 'Australia/Sydney')::date;
  v_table text;
BEGIN
  PERFORM 1 FROM auth.users u WHERE u.id = p_user FOR UPDATE;
  IF p_user IS NULL OR NOT FOUND THEN RAISE EXCEPTION 'No such account' USING ERRCODE = 'P0002'; END IF;
  v_blocked := public.account_deletion_check(p_user) ->> 'blocked';
  IF v_blocked IS NOT NULL THEN RAISE EXCEPTION 'blocked:%', v_blocked USING ERRCODE = '55000'; END IF;

  -- Their photos, by the folders the app puts them in. Removed by the edge function once this has worked.
  INSERT INTO public.account_file_removals (bucket, path)
  SELECT b, p_user::text || '/' FROM unnest(ARRAY['profile-photos', 'post-photos', 'review-photos']) b
  UNION SELECT 'event-photos', p.id::text || '/' FROM public.plans p WHERE p.owner_id = p_user
  UNION SELECT 'place-photos', c.file FROM public.place_covers c JOIN public.place_reviews r ON r.id = c.review_id WHERE r.user_id = p_user
  ON CONFLICT DO NOTHING;

  -- An album others added to is theirs too.
  WITH heir AS (
    SELECT DISTINCT ON (p.id) p.id AS post_id, m.user_id
      FROM public.friend_posts p JOIN public.memory_members m ON m.post_id = p.id AND m.user_id <> p_user
     WHERE p.user_id = p_user
       AND (EXISTS (SELECT 1 FROM public.memory_photos x WHERE x.post_id = p.id AND x.user_id = m.user_id)
         OR EXISTS (SELECT 1 FROM public.memory_places x WHERE x.post_id = p.id AND x.user_id = m.user_id))
     ORDER BY p.id, m.created_at, m.user_id
  ), moved AS (
    UPDATE public.friend_posts p SET user_id = h.user_id, shared = false, body = '', plan_id = NULL
      FROM heir h WHERE p.id = h.post_id RETURNING p.id, p.user_id
  )
  DELETE FROM public.memory_members m USING moved WHERE m.post_id = moved.id AND m.user_id = moved.user_id;

  -- Everyone who was coming to something still ahead is told.
  INSERT INTO public.notifications (user_id, type, title, body, data)
  SELECT DISTINCT who.u, 'plan_deleted', 'Event called off',
         '"' || p.title || '"' || CASE WHEN p.date = DATE '2099-12-31' THEN '' ELSE ' on ' || to_char(p.date, 'FMDD Mon') END || ' was deleted by the host.',
         jsonb_build_object('type', 'plan_deleted', 'plan_id', p.id)
    FROM public.plans p
    CROSS JOIN LATERAL (
      SELECT r.auth_uid AS u FROM public.rsvps r WHERE r.plan_id = p.id AND NOT r.is_host AND r.status <> 'declined'
      UNION SELECT c.user_id FROM public.plan_cohosts c WHERE c.plan_id = p.id
      UNION SELECT i.invited_user_id FROM public.plan_invites i WHERE i.plan_id = p.id
    ) who
   WHERE p.owner_id = p_user AND NOT p.canceled AND COALESCE(p.end_date, p.date) >= v_today AND who.u IS NOT NULL AND who.u <> p_user
     AND NOT EXISTS (SELECT 1 FROM public.rsvps d WHERE d.plan_id = p.id AND d.auth_uid = who.u AND d.status = 'declined');

  -- What is theirs but not tied to the account by the database.
  DELETE FROM public.saved_venues s WHERE s.user_id = p_user::text;
  DELETE FROM public.saved_venue_links l WHERE l.user_id = p_user::text;
  DELETE FROM public.rsvps r WHERE r.auth_uid = p_user;
  DELETE FROM public.stop_rsvps r WHERE r.auth_uid = p_user;
  DELETE FROM public.notifications n WHERE n.data ->> 'from_user_id' = p_user::text;
  DELETE FROM public.edge_rate_limits e WHERE e.key LIKE '%' || p_user::text || '%';
  UPDATE public.venue_events e SET auth_uid = NULL, user_id = NULL WHERE e.auth_uid = p_user;
  -- A table from before the updates were written down: no update makes it, so it may not be there.
  IF to_regclass('public.deleted_plans') IS NOT NULL THEN EXECUTE 'DELETE FROM public.deleted_plans WHERE owner_id = $1' USING p_user; END IF;
  -- Staging counts paid lookups in tables the live database does not have.
  FOREACH v_table IN ARRAY ARRAY['staging_provider_requests', 'staging_provider_daily'] LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN EXECUTE format('DELETE FROM public.%I WHERE user_id = $1', v_table) USING p_user; END IF;
  END LOOP;

  -- The account, and with it everything that belongs to it: profile, plans, albums, reviews, comments, friends, sign-ins.
  DELETE FROM auth.users u WHERE u.id = p_user;
END $$;

REVOKE ALL ON FUNCTION public.account_deletion_check(uuid), public.delete_account(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_deletion_check(uuid), public.delete_account(uuid) TO service_role;
