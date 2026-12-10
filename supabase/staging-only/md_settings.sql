-- MD's Settings: Michael's feature toggles and Quick Share layouts, one row per account.
-- Only the michael-apk app uses it. Applied by hand to staging (3 Dec 2026) and, at the founder's request, live (11 Dec 2026).
-- Safe to re-run.
-- Undo: DROP TABLE IF EXISTS public.md_settings;

CREATE TABLE IF NOT EXISTS public.md_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  settings jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(settings) = 'object' AND pg_column_size(settings) < 65536),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.md_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS md_settings_select_own ON public.md_settings;
DROP POLICY IF EXISTS md_settings_insert_own ON public.md_settings;
DROP POLICY IF EXISTS md_settings_update_own ON public.md_settings;
CREATE POLICY md_settings_select_own ON public.md_settings FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY md_settings_insert_own ON public.md_settings FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY md_settings_update_own ON public.md_settings FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

REVOKE ALL ON public.md_settings FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.md_settings TO authenticated;
