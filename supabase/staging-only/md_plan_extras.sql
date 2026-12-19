-- MD's Settings, trackers 21 and 36: a checklist, and when you leave each stop, one row per plan.
-- Only the michael-apk app uses it; nothing in the main app reads or changes it. Applied by hand, not a migration.
-- Applied to LIVE on 19 Dec 2026 with the founder's OK (Michael's app runs on live).
-- Safe to re-run.
-- Undo: DROP TABLE IF EXISTS public.md_plan_extras; DROP FUNCTION IF EXISTS public.md_can_view_plan(uuid);

CREATE TABLE IF NOT EXISTS public.md_plan_extras (
  plan_id uuid PRIMARY KEY REFERENCES public.plans (id) ON DELETE CASCADE,
  -- Tracker 36: { "<stop id>": { "endDate": "2026-12-20", "endTime": "10:00" } }
  stop_days jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(stop_days) = 'object' AND pg_column_size(stop_days) < 16384),
  -- [{ "id": "...", "text": "...", "done": false }], or null when the event has no checklist
  checklist jsonb CHECK (checklist IS NULL OR (jsonb_typeof(checklist) = 'array' AND pg_column_size(checklist) < 32768)),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- SECURITY DEFINER only to reuse the app's own rule (host, co-host, invited, or answered): it returns yes or no, never data.
CREATE OR REPLACE FUNCTION public.md_can_view_plan(p_plan uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT auth.uid() IS NOT NULL AND public.app_can_view_private_plan(p_plan);
$$;
REVOKE ALL ON FUNCTION public.md_can_view_plan(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.md_can_view_plan(uuid) TO authenticated;

ALTER TABLE public.md_plan_extras ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS md_plan_extras_select ON public.md_plan_extras;
DROP POLICY IF EXISTS md_plan_extras_insert ON public.md_plan_extras;
DROP POLICY IF EXISTS md_plan_extras_update ON public.md_plan_extras;
CREATE POLICY md_plan_extras_select ON public.md_plan_extras FOR SELECT TO authenticated USING (public.md_can_view_plan(plan_id));
CREATE POLICY md_plan_extras_insert ON public.md_plan_extras FOR INSERT TO authenticated
  WITH CHECK (public.app_is_plan_host(plan_id) OR public.app_is_cohost(plan_id));
CREATE POLICY md_plan_extras_update ON public.md_plan_extras FOR UPDATE TO authenticated
  USING (public.app_is_plan_host(plan_id) OR public.app_is_cohost(plan_id))
  WITH CHECK (public.app_is_plan_host(plan_id) OR public.app_is_cohost(plan_id));

REVOKE ALL ON public.md_plan_extras FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.md_plan_extras TO authenticated;
