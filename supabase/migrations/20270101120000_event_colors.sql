/*
  # Each person's own event colours (founder, 23 Dec 2026)

  The Calendar colours events by what they are (hosting, invited, trip). A person can pick another colour for any event,
  and only they see it.

  ## New table
  - `event_colors`
    - `user_id` (uuid, references auth.users, cascade) — whose colour this is
    - `plan_id` (uuid, references plans, cascade) — the event
    - `color` (text, one of the app's eight) — no row means the automatic colour
    - Primary key (user_id, plan_id), so changing a colour is an upsert

  ## Security
  - RLS on, user-scoped: a person reads and writes only their own rows, the same as plan_saves.
  - No service role, no new functions.

  ## Rollback
  DROP TABLE IF EXISTS public.event_colors;
*/

CREATE TABLE IF NOT EXISTS public.event_colors (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id uuid NOT NULL REFERENCES public.plans(id) ON DELETE CASCADE,
  color text NOT NULL CHECK (color IN ('pink', 'red', 'yellow', 'green', 'navy', 'sky', 'brown', 'grey')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, plan_id)
);

-- The primary key covers lookups by user; this one covers the cascade from plans.
CREATE INDEX IF NOT EXISTS event_colors_plan_id_idx ON public.event_colors (plan_id);

ALTER TABLE public.event_colors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_colors FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_colors TO authenticated;

DROP POLICY IF EXISTS event_colors_select_own ON public.event_colors;
CREATE POLICY event_colors_select_own ON public.event_colors FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS event_colors_insert_own ON public.event_colors;
CREATE POLICY event_colors_insert_own ON public.event_colors FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS event_colors_update_own ON public.event_colors;
CREATE POLICY event_colors_update_own ON public.event_colors FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
DROP POLICY IF EXISTS event_colors_delete_own ON public.event_colors;
CREATE POLICY event_colors_delete_own ON public.event_colors FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
