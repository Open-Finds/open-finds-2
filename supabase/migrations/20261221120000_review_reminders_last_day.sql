/*
# Review reminders wait for a plan's last day (ROB-42)

Plans can now run over several days. "How was it?" used to be sent after the first day, about places
people had not been to yet. It now goes by the last day with a stop. One-day plans are unchanged.
Service role only, as before.

Rollback: supabase/rollback/20261221120000_review_reminders_last_day.rollback.sql
*/

CREATE OR REPLACE FUNCTION due_review_reminders(p_ignore_quiet_hours boolean DEFAULT false)
RETURNS TABLE (plan_id uuid, user_id uuid, plan_title text, venue_names text[])
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH sydney_hour AS (
    SELECT extract(hour FROM now() AT TIME ZONE 'Australia/Sydney')::int AS h
  ),
  ended AS (
    SELECT p.id, p.title, p.owner_id,
      ((p.date + last_day.n - 1)::timestamp + CASE
         WHEN max(s.time::time) > min(s.time::time) THEN max(s.time::time) + interval '1 hour'
         ELSE min(s.time::time) + interval '4 hours'
       END) AT TIME ZONE 'Australia/Sydney' AS ends_at
    FROM plans p
    CROSS JOIN LATERAL (SELECT max(x.day)::int AS n FROM stops x WHERE x.plan_id = p.id) last_day
    JOIN stops s ON s.plan_id = p.id AND s.day = last_day.n
    WHERE NOT p.canceled
      AND p.date BETWEEN (now() AT TIME ZONE 'Australia/Sydney')::date - 31 AND (now() AT TIME ZONE 'Australia/Sydney')::date
      AND p.date + last_day.n - 1 BETWEEN (now() AT TIME ZONE 'Australia/Sydney')::date - 4 AND (now() AT TIME ZONE 'Australia/Sydney')::date
      AND s.time ~ '^\d{1,2}:\d{2}'
    GROUP BY p.id, last_day.n
  ),
  sponsored AS (
    SELECT DISTINCT e.id AS plan_id, vp.id AS venue_id, vp.business_name, vp.owner_id, vp.account_manager
    FROM ended e
    JOIN stops s ON s.plan_id = e.id
    JOIN venue_partners vp
      ON vp.approved AND vp.active
     AND (s.venue_partner_id = vp.id OR (s.venue_partner_id IS NULL AND lower(btrim(s.name)) = lower(btrim(vp.business_name))))
    WHERE e.ends_at + interval '1 hour' <= now()
      AND e.ends_at >= now() - interval '3 days'
  ),
  people AS (
    SELECT e.id AS plan_id, e.owner_id AS user_id FROM ended e WHERE e.owner_id IS NOT NULL
    UNION
    SELECT r.plan_id, r.auth_uid FROM rsvps r JOIN ended e ON e.id = r.plan_id WHERE r.status = 'in' AND r.auth_uid IS NOT NULL
  )
  SELECT pe.plan_id, pe.user_id, e.title, array_agg(DISTINCT sp.business_name ORDER BY sp.business_name)
  FROM people pe
  JOIN ended e ON e.id = pe.plan_id
  JOIN sponsored sp ON sp.plan_id = pe.plan_id
  WHERE (p_ignore_quiet_hours OR (SELECT h FROM sydney_hour) BETWEEN 9 AND 20)
    -- Not their own venue, and not one they've already reviewed.
    AND sp.owner_id IS DISTINCT FROM pe.user_id
    AND sp.account_manager IS DISTINCT FROM pe.user_id
    AND NOT EXISTS (SELECT 1 FROM venue_reviews vr WHERE vr.venue_id = sp.venue_id AND vr.user_id = pe.user_id)
    AND NOT EXISTS (SELECT 1 FROM review_reminders rr WHERE rr.plan_id = pe.plan_id AND rr.user_id = pe.user_id)
  GROUP BY pe.plan_id, pe.user_id, e.title;
$$;
REVOKE ALL ON FUNCTION due_review_reminders(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION due_review_reminders(boolean) TO service_role;
