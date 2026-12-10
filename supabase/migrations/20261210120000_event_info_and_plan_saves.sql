-- No venues needed (founder, 10 Dec).
-- 1. Event info: what the host wants guests to know ("Bring a plate").
--    get_shared_plan returns the whole plan row, so guests read it with no change there.
-- 2. Saved plans: someone with an event's link keeps it in their own Calendar.
--    Only the plan's id is stored; opening it still goes through the event's own
--    public/private checks, so saving never grants access.

ALTER TABLE public.plans ADD COLUMN IF NOT EXISTS event_info text;
ALTER TABLE public.plans DROP CONSTRAINT IF EXISTS plans_event_info_length;
ALTER TABLE public.plans ADD CONSTRAINT plans_event_info_length CHECK (event_info IS NULL OR char_length(event_info) <= 2000);

CREATE TABLE IF NOT EXISTS public.plan_saves (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, plan_id)
);
CREATE INDEX IF NOT EXISTS plan_saves_plan_id_idx ON public.plan_saves (plan_id);
ALTER TABLE public.plan_saves ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_saves FROM anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.plan_saves TO authenticated;

DROP POLICY IF EXISTS plan_saves_select_own ON public.plan_saves;
CREATE POLICY plan_saves_select_own ON public.plan_saves FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS plan_saves_insert_own ON public.plan_saves;
CREATE POLICY plan_saves_insert_own ON public.plan_saves FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS plan_saves_delete_own ON public.plan_saves;
CREATE POLICY plan_saves_delete_own ON public.plan_saves FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
